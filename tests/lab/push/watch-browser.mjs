import {chromium,webkit} from 'playwright';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createECDH,randomBytes} from 'node:crypto';
import {pushQueue} from './queue.mjs';
import {deviceServer} from '../devices.mjs';
import {checkDeviceLogin} from '../device-login.mjs';

// Real Auth, PostgREST and booking triggers in Docker. No browser subscription or remote sender.
export async function checkWatchBrowser({sdk,relay,password}){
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
      const page=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:390,height:844}});
      page.setDefaultTimeout(15000);
      const errors=[];
      page.on('pageerror',error=>errors.push(error.name));
      await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
      await page.addInitScript(keys=>{
        let sub;
        const pushManager={getSubscription:async()=>sub,subscribe:async options=>{
          sub={options,toJSON:()=>({endpoint:'https://web.push.apple.com/fixture',keys}),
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
      await page.locator('.shop-card').filter({hasText:'FILO Laboratorio'}).locator('.primary-button').click();
      await page.fill('#dateInput',new Date(Date.now()+2*86400000).toISOString().slice(0,10));
      await page.dispatchEvent('#dateInput','change');
      await page.locator('#timeSelect option').nth(1).waitFor({state:'attached'});
      await page.selectOption('#timeSelect',{index:1});
      await page.locator('#bookingForm [type=submit]').click();
      await page.getByText('¡Reserva confirmada!').waitFor();
      await page.locator('#messageClose').click();
      await verify();
      await arm();
      await page.locator('[data-view=bookings]').click();
      page.once('dialog',dialog=>dialog.accept());
      await page.getByRole('button',{name:'Cancelar cita'}).click();
      await page.locator('#messageBody').getByText('Cancelada',{exact:true}).first().waitFor();
      await page.getByRole('button',{name:'Cancelar cita'}).waitFor({state:'detached'});
      await page.locator('#messageClose').click();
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
    }finally{
      server.close();server.closeAllConnections();
      await browser?.close();
    }
  }
}
