import {chromium,webkit} from 'playwright';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createECDH,randomBytes} from 'node:crypto';
import {readDeviceRoutes} from './account-switch.mjs';
import {pairRoutes} from './pair.mjs';
import {pushQueue} from './queue.mjs';
import {deviceServer} from '../devices.mjs';
import {checkDeviceLogin} from '../device-login.mjs';

async function phone(browser,origin,keys,errors){
  const page=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:390,height:844}});
  page.setDefaultTimeout(15000);
  page.on('pageerror',error=>errors.push(error.name));
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await page.addInitScript(keys=>{
    let sub;
    const pushManager={getSubscription:async()=>sub,subscribe:async options=>{
      sub={options,toJSON:()=>({endpoint:'https://web.push.apple.com/'+keys.auth,keys}),
        unsubscribe:async()=>{sub=null;return true;}};
      return sub;
    }};
    const reg={scope:new URL('./',location.href).href,active:{},pushManager};
    Object.defineProperty(navigator,'serviceWorker',{configurable:true,value:{
      getRegistration:async()=>reg,register:async()=>reg,ready:Promise.resolve(reg)}});
    Object.defineProperty(window,'PushManager',{configurable:true,value:class {}});
    Object.defineProperty(window,'Notification',{configurable:true,value:{permission:'granted'}});
  },keys);
  await page.goto(origin);
  return page;
}

async function book(page){
  await page.locator('.shop-card').filter({hasText:'FILO Laboratorio'}).locator('.primary-button').click();
  await page.fill('#dateInput',new Date(Date.now()+2*86400000).toISOString().slice(0,10));
  await page.dispatchEvent('#dateInput','change');
  await page.locator('#timeSelect option').nth(1).waitFor({state:'attached'});
  await page.locator('#timeSelectChoices button').first().click();
  await page.locator('#bookingForm [type=submit]').click();
  await page.getByText('¡Reserva confirmada!').waitFor();
  await page.locator('#messageClose').click();
}

async function cancel(page){
  await page.locator('[data-view=bookings]').click();
  page.once('dialog',dialog=>dialog.accept());
  const cards=page.locator('#messageBody > span').filter({has:page.getByText('FILO Laboratorio',{exact:true})});
  const button=cards.getByRole('button',{name:'Cancelar cita'});
  await button.click();
  await cards.getByText('Cancelada',{exact:true}).first().waitFor();
  await button.waitFor({state:'detached'});
  await page.locator('#messageClose').click();
}

// Real Auth, PostgREST and booking triggers in Docker. No browser subscription or remote sender.
export async function checkWatchBrowser({sdk,relay,password,compose}){
  const point=()=>createECDH('prime256v1').generateKeys('base64url');
  const origin='http://127.0.0.1:3456';
  for(const engine of [chromium,webkit]){
    const events=[],jobs=new Set();
    let now=0;
    const clock={now:()=>now,setTimeout(fn,ms){
      const task={fn,due:now+ms};jobs.add(task);return task;
    },clearTimeout(task){jobs.delete(task);}};
    const keys={p256dh:point(),auth:randomBytes(16).toString('base64url')};
    const push=pushQueue({publicKey:point(),report:state=>events.push(state),
      send:async sub=>assert.deepEqual(sub.keys,keys)},clock);
    const server=deviceServer({origin,sdk,relay,password,push});
    let browser;
    try{
      server.listen(3456,'127.0.0.1');
      await once(server,'listening');
      browser=await engine.launch();
      const errors=[];
      const page=await phone(browser,origin,keys,errors);
      await checkDeviceLogin(page);
      const watch=page.locator('#remoteWatch'),status=page.locator('#remoteResult');
      await page.locator('.shop-card').nth(1).waitFor();
      assert.ok(await watch.isDisabled());
      await page.locator('[data-view=account]').click();
      await page.locator('[data-demo=customer]').click();
      await page.locator('#logoutBtn').waitFor();
      await page.locator('#accountClose').click();
      assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth));
      async function arm(){
        await watch.click();
        await status.filter({hasText:/Prueba activa/}).waitFor();
        assert.deepEqual(events,['watching']);
      }
      async function verify(){
        assert.deepEqual(events,['watching','pending']);
        now+=30000;
        for(const job of jobs)if(now>=job.due){jobs.delete(job);await job.fn();}
        assert.deepEqual(events.splice(0),['watching','pending','accepted']);
        await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
        await status.filter({hasText:/proveedor aceptó/}).waitFor();
      }
      await arm();
      await book(page);
      await verify();
      await arm();
      await cancel(page);
      await verify();
      await page.locator('#remoteStop').click();
      await status.filter({hasText:/Suscripción desactivada/}).waitFor();

      // Logging out must also stop a scheduled alert without pressing remoteStop.
      await page.locator('#remoteStart').click();
      await status.filter({hasText:/Aviso programado/}).waitFor();
      assert.deepEqual(events,['pending']);
      assert.equal(jobs.size,1);
      await page.locator('[data-view=account]').click();
      await page.locator('#logoutBtn').click();
      await page.locator('[data-demo=customer]').waitFor();
      assert.deepEqual(events,['pending','cancelled']);
      assert.equal(jobs.size,0);
      await page.locator('[data-demo=owner]').click();
      await page.locator('#logoutBtn').waitFor();
      await page.locator('#accountClose').click();
      await status.filter({hasText:/Puedes cancelar el aviso/}).waitFor();
      assert.equal(await page.evaluate(async()=>{
        const reg=await navigator.serviceWorker.ready;
        return await reg.pushManager.getSubscription()===null;
      }),true);
      now+=60000;
      for(const job of jobs)if(now>=job.due){jobs.delete(job);await job.fn();}
      assert.deepEqual(events,['pending','cancelled']);
      console.log(engine.name(),'logout cancelled scheduled alert before owner sign-in on shared device');
      assert.deepEqual(errors,[]);
      assert.equal(jobs.size,0);
      console.log(engine.name(),'consented booking and cancellation verified with real local notices and mock push');
      await page.close();
      await checkPair(browser,{sdk,relay,password,compose},point,clock,async()=>{
        now+=30000;
        for(const job of jobs)if(now>=job.due){jobs.delete(job);await job.fn();}
      });
      assert.equal(jobs.size,0);
      console.log(engine.name(),'two phones, logout and two distinct outbox routes verified with mock push');
    }finally{
      server.close();server.closeAllConnections();
      await browser?.close();
    }
  }
}

async function checkPair(browser,options,point,clock,advance){
  const origin='http://127.0.0.1:3457',errors=[],sent=[],events=[];
  const keys=()=>({p256dh:point(),auth:randomBytes(16).toString('base64url')});
  const a=keys(),b=keys();
  const push=pushQueue({publicKey:point(),pair:pairRoutes(options),report:event=>events.push(event),
    send:async sub=>sent.push(sub.keys)},clock);
  const server=deviceServer({...options,origin,push});
  const arm=async(page,role)=>{
    await page.locator('[data-view=account]').click();
    await page.locator('[data-demo='+role+']').click();
    await page.locator('#logoutBtn').waitFor();
    await page.locator('#accountClose').click();
    assert.ok(await page.locator('#remoteStart').isHidden());
    await page.locator('#remoteWatch').click();
    await page.locator('#remoteResult').filter({hasText:'Prueba activa'}).waitFor();
  };
  async function logout(page){
    await page.locator('[data-view=account]').click();
    await page.locator('#logoutBtn').click();
    await page.locator('[data-demo=second]').waitFor();
    await page.locator('#accountClose').click();
  }
  try{
    server.listen(3457,'127.0.0.1');
    await once(server,'listening');
    const control=await phone(browser,origin,a,errors);
    const shared=await phone(browser,origin,b,errors);
    await arm(control,'customer');
    await arm(shared,'customer');
    await logout(shared);
    await arm(shared,'second');
    assert.deepEqual(events.splice(0),['watching','watching','cancelled','watching']);
    await book(control);
    assert.deepEqual(events,['pending']);
    await advance();
    assert.deepEqual(sent,[a]);
    await book(shared);
    await advance();
    assert.deepEqual(sent,[a,b]);
    assert.deepEqual(events,['pending','accepted','pending','accepted']);
    await control.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
    await control.locator('#remoteResult').filter({hasText:/proveedor aceptó/}).waitFor();
    // A returns in a fresh browser session with a different subscription.
    const fresh=keys(),renewed=await phone(browser,origin,fresh,errors);
    await arm(renewed,'customer');
    await logout(control);
    await cancel(renewed);
    await cancel(shared);
    await advance();
    assert.deepEqual(sent,[a,b,fresh]);
    await logout(shared);
    await logout(renewed);
    assert.deepEqual(readDeviceRoutes(options.compose),{queued:0,devices:[]});
    assert.deepEqual(errors,[]);
  }finally{
    server.close();server.closeAllConnections();
  }
}
