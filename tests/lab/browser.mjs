import {chromium,webkit} from 'playwright';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const origin='https://filo.example';
const read=file=>readFileSync(new URL('../../'+file,import.meta.url));
const app=read('app.js').toString().replace(/createClient\("[^"]+","[^"]+"\)/,
  'createClient("'+origin+'","lab")');
assert.ok(app.includes('createClient("'+origin+'","lab")'));
const files=new Set(['index.html','app.js','styles.css','fonts/manrope-latin.woff2','fonts/dm-sans-latin.woff2']);
const sdkUrl=read('index.html').toString().match(/src="(https:\/\/cdn\.jsdelivr\.net[^"]+supabase\.js)"/)[1];

export async function checkBrowser({sdk,relay,password,storage,checkPush}){
  const engine=process.env.FILO_BROWSER||'chromium';
  const browser=await ({chromium,webkit}[engine]).launch();
  const errors=[];
  const changes=[];
  let bookingWrites=0,bookingChecks=0;
  try{
    const page=await browser.newPage({
      viewport:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block'
    });
    page.setDefaultTimeout(15000);
    page.on('pageerror',error=>errors.push(error.name));
    // No network pass-through, including production and the CDN.
    await page.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url());
      if(url.href===sdkUrl)return route.fulfill({
        contentType:'application/javascript',headers:{'access-control-allow-origin':origin},body:sdk
      });
      if(url.protocol==='blob:'&&url.origin===origin)return route.continue();
      if(url.origin!==origin)return route.abort();
      const file=url.pathname.slice(1)||'index.html';
      if(files.has(file)){
        const ext=file.split('.').at(-1);
        const contentType={js:'text/javascript',css:'text/css',html:'text/html; charset=utf-8',woff2:'font/woff2'}[ext];
        return route.fulfill({contentType,body:file==='app.js'?app:read(file)});
      }
      const match=file.match(/^(auth|rest|storage)\/v1\/(.+)$/);
      if(!match||(!storage&&match[1]==='storage'))return route.abort();
      const headers={};
      for(const [key,value] of Object.entries(req.headers())){
        if(['accept','prefer','content-type','authorization','x-supabase-api-version'].includes(key))
          headers[key]=value;
      }
      if(headers.authorization==='Bearer lab')delete headers.authorization;
      const response=relay({service:match[1],path:match[2]+url.search,
        headers,body:req.postDataBuffer()?.toString("base64"),method:req.method()});
      if(response.status>=400)errors.push(match[1]+' '+response.status);
      if(file==='rest/v1/bookings'){
        // Drop the response only after PostgREST commits. Reconnection must never replay the write.
        if(req.method()==='POST'&&++bookingWrites===1&&response.status===201)
          return route.abort('connectionreset');
        if(req.method()==='GET'&&bookingWrites&&url.searchParams.get('status')==='eq.confirmed')
          bookingChecks++;
      }
      if(match[1]==='storage'&&response.status===200){
        const result=JSON.parse(response.body);
        if(req.method()==='POST'&&result.Key?.endsWith('/logo.jpg'))changes.push('uploaded');
        if(req.method()==='DELETE'&&result.length===1&&result[0].name.endsWith('/logo.jpg'))changes.push('removed');
      }
      return route.fulfill(response);
    });
    const click=selector=>page.locator(selector).click();
    const account='[data-view="account"]';
    async function login(name){
      await click(account);
      await page.fill('#authEmail',name+'@filo.example');
      await page.fill('#authPassword',(name==='alice'?'renewed':name)+password);
      await click('#authForm button[value="login"]');
      await page.locator('#logoutBtn').waitFor();
    }
    async function logout(){
      await click(account);
      await click('#logoutBtn');
      await page.locator('#authForm').waitFor();
      assert.equal(await page.inputValue('#authEmail'),'');
      await click('#accountClose');
    }
    async function enablePush(){
      await click('#notificationsBtn');
      await click('#pushEnable');
      await page.getByText('Avisos activados en este dispositivo.').waitFor();
      await click('#notificationsClose');
      return page.evaluate(async()=>{
        const reg=await navigator.serviceWorker.ready;
        return (await reg.pushManager.getSubscription()).endpoint;
      });
    }
    const day=new Date(Date.now()+2*86400000).toISOString().slice(0,10);
    await page.addInitScript({content:read('tests/fixtures/device-push.js').toString()});
    await page.goto(origin);
    await page.locator('#shopList .shop-card').nth(1).waitFor();
    await login('alice');
    await click('#accountClose');
    await page.evaluate(()=>window.testPush.permission='granted');
    const customerDevice=await enablePush();
    await page.locator('.shop-card').filter({hasText:'FILO Laboratorio'}).locator('.primary-button').click();
    await page.locator('#dialogDescription').filter({hasText:/Última tasa registrada/}).waitFor();
    assert.match(await page.locator('#serviceSelect option').first().textContent(),/aprox\. Bs\. 140[,.]00/);
    await page.fill('#dateInput',day);
    await page.dispatchEvent('#dateInput','change');
    await page.locator('#timeSelect option').nth(1).waitFor({state:'attached'});
    await page.selectOption('#timeSelect',{index:1});
    await click('#bookingForm button[type="submit"]');
    await page.getByText('¡Reserva confirmada!').waitFor();
    assert.equal(bookingWrites,1);
    assert.equal(bookingChecks,1);
    await click('#messageClose');
    checkPush('customer');
    await logout();
    checkPush('empty');
    assert.equal(await page.evaluate(()=>window.testPush.revocations),1);
    console.log(engine,'simulated push device, real local queue, recipient and logout cleanup passed');
    console.log(engine,'lost booking response reconciled with one write and one read via real local SDK');

    // The same browser now belongs to a different account. Its permission
    // persists, but it must not inherit a device or a pending customer alert.
    await login('owner');
    await click('#accountClose');
    assert.equal(await page.evaluate(async()=>{
      const reg=await navigator.serviceWorker.ready;
      return await reg.pushManager.getSubscription()===null;
    }),true);
    checkPush('empty');
    const ownerDevice=await enablePush();
    assert.notEqual(ownerDevice,customerDevice);
    await click(account);
    await click('#businessBtn');
    if(storage){
      await page.getByText('Imágenes del negocio',{exact:true}).click();
      await page.setInputFiles('#shopImageFile',{
        name:'logo.jpg',mimeType:'image/jpeg',buffer:read('tests/lab/filo.jpg')
      });
      await click('#shopImageUpload');
      await page.getByText('Imagen publicada.',{exact:true}).waitFor();
      page.once('dialog',d=>d.accept());
      await click('#shopImageDelete');
      await page.getByText('Solicitud de eliminación completada.',{exact:true}).waitFor();
      assert.deepEqual(changes,['uploaded','removed']);
      console.log(engine,'owner gallery upload and removal through the browser passed');
    }
    await page.fill('#agendaDay',day);
    await page.dispatchEvent('#agendaDay','change');
    await page.selectOption('#agendaStatus','confirmed');
    const cancel=page.locator('#businessList').getByRole('button',{name:'Cancelar',exact:true});
    await cancel.waitFor();
    page.once('dialog',d=>d.accept());
    await cancel.click();
    await page.locator('#businessStatus').getByText(/^0 citas/).waitFor();
    await click('#businessClose');
    checkPush('owner');
    await logout();
    checkPush('empty');
    assert.equal(await page.evaluate(()=>window.testPush.revocations),2);
    console.log(engine,'shared browser switched push recipient and removed both pending queues on logout');

    await login('alice');
    await click('#accountClose');
    await click('#notificationsBtn');
    const notice=page.locator('#notificationsList article').first();
    await notice.getByText('Reserva cancelada').waitFor();
    await notice.getByRole('button',{name:'Marcar como leído'}).click();
    await notice.getByText(/^Leído/).waitFor();
    await click('#notificationsClose');
    await logout();
    console.log(engine,'owner cancellation, customer receipt and read state passed');

    await login('admin');
    const prompt=page.waitForEvent('dialog');
    const open=click('#adminBtn');
    const dialog=await prompt;
    assert.equal(dialog.type(),'prompt');
    await dialog.dismiss();
    await open;
    assert.equal(await page.locator('#adminDialog').isVisible(),false);
    assert.deepEqual(errors,[]);
    console.log(engine,'admin MFA cancellation keeps private panel closed');
  }finally{await browser.close();}
}
