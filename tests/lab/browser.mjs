import {totp} from './totp.mjs';
import {chromium,webkit} from 'playwright';
import {checkAccountSwitch} from './push/account-switch.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const origin='https://filo.example';
const read=file=>readFileSync(new URL('../../'+file,import.meta.url));
const app=read('app.js').toString().replace(/createClient\("[^"]+","[^"]+"\)/,
  'createClient("'+origin+'","lab")');
assert.ok(app.includes('createClient("'+origin+'","lab")'));
const files=new Set(['index.html','app.js','styles.css','fonts/manrope-latin.woff2','fonts/dm-sans-latin.woff2']);
const sdkUrl=read('index.html').toString().match(/src="(https:\/\/cdn\.jsdelivr\.net[^"]+supabase\.js)"/)[1];

export async function checkBrowser({sdk,relay,recover,withLabAdmin,password,storage,checkPush,routes}){
  const engine=process.env.FILO_BROWSER||'chromium';
  const browser=await ({chromium,webkit}[engine]).launch();
  const errors=[];
  const changes=[];
  let bookingWrites=0,bookingChecks=0,releaseBooking;
  let dropCancellation=false,cancelWrites=0,cancelChecks=0;
  let cancelledId,customerId,recoveryFragment;
  try{
    // No network pass-through, including production and the CDN.
    async function intercept(route){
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
      if(file==='auth/v1/recover'){
        assert.equal(req.method(),'POST');
        assert.ok(req.postDataJSON().email==='owner2@filo.example');
        assert.equal(url.searchParams.get('redirect_to'),'https://demon-codi.github.io/Filo-app/');
        // The isolated mail adapter only uses the local Auth service and fixed lab recipient.
        recoveryFragment=recover();
        return route.fulfill({status:200,contentType:'application/json',body:'{}'});
      }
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
        if(req.method()==='POST'){
          bookingWrites++;
          assert.equal(response.status,201);
          if(bookingWrites===1)return route.abort('connectionreset');
          // For the next reservation, withhold the committed response until the
          // real client deadline has elapsed and its read has confirmed the row.
          if(bookingWrites===2)await new Promise(resolve=>{releaseBooking=resolve;});
        }
        if(dropCancellation&&req.method()==='PATCH'){
          cancelWrites++;
          const rows=JSON.parse(response.body);
          assert.equal(response.status,200);
          assert.equal(rows.length,1);
          assert.equal(rows[0].status,'cancelled');
          cancelledId='eq.'+rows[0].id;
          customerId=url.searchParams.get('customer_id');
          assert.ok(customerId?.startsWith('eq.'));
          return route.abort('connectionreset');
        }
        if(dropCancellation&&req.method()==='GET'){
          cancelChecks++;
          assert.equal(url.searchParams.get('id'),cancelledId);
          assert.equal(url.searchParams.get('customer_id'),customerId);
          assert.equal(url.searchParams.get('select'),'id,status');
        }
        if(req.method()==='GET'&&bookingWrites&&url.searchParams.get('status')==='eq.confirmed')
          bookingChecks++;
      }
      if(match[1]==='storage'&&response.status===200){
        const result=JSON.parse(response.body);
        if(req.method()==='POST'&&result.Key?.endsWith('/logo.jpg'))changes.push('uploaded');
        if(req.method()==='DELETE'&&result.length===1&&result[0].name.endsWith('/logo.jpg'))changes.push('removed');
      }
      return route.fulfill(response);
    }
    async function openPhone(){
      const page=await browser.newPage({
        viewport:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block'
      });
      page.setDefaultTimeout(15000);
      page.on('pageerror',error=>errors.push(error.name));
      await page.route('**/*',intercept);
      await page.addInitScript({content:read('tests/fixtures/device-push.js').toString()});
      await page.goto(origin);
      await page.locator('#shopList .shop-card').nth(1).waitFor();
      return page;
    }
    const recovery=await openPhone();
    await recovery.click('[data-view="account"]');
    await recovery.fill('#authEmail','owner2@filo.example');
    await recovery.click('#forgotPassword');
    await recovery.getByText(/Si existe una cuenta con ese correo/).waitFor();
    assert.ok(recoveryFragment,'Expected local recovery mail');
    // Reopen the app with the exact fragment returned by local Auth. Never navigate
    // to the deployed site or print a link, credentials or the session.
    await recovery.evaluate(hash=>history.replaceState(null,'',location.pathname+hash),recoveryFragment);
    recoveryFragment=null;
    await recovery.reload({waitUntil:'domcontentloaded'});
    await recovery.locator('#recoveryDialog[open]').waitFor();
    assert.ok(await recovery.evaluate(()=>!location.hash));
    const replacement='reset'+password;
    await recovery.fill('#newPassword',replacement);
    await recovery.click('#recoveryForm button');
    await recovery.getByText('Contraseña actualizada correctamente.').waitFor();
    assert.ok(await recovery.inputValue('#newPassword')==='');
    await recovery.click('#logoutBtn');
    await recovery.locator('#authForm').waitFor();
    await recovery.fill('#authEmail','owner2@filo.example');
    await recovery.fill('#authPassword',replacement);
    await recovery.click('#authForm button[value="login"]');
    await recovery.locator('#logoutBtn').waitFor();
    assert.ok(await recovery.evaluate(async()=>(await authClient.auth.getUser()).data.user?.email==='owner2@filo.example'));
    await recovery.click('#logoutBtn');
    await recovery.locator('#authForm').waitFor();
    await recovery.close();
    console.log(engine,'local SMTP recovery, SDK event, password change and new login passed');

    const page=await openPhone();
    const click=selector=>page.locator(selector).click();
    const account='[data-view="account"]';
    async function login(name,screen=page){
      await screen.click(account);
      await screen.fill('#authEmail',name+'@filo.example');
      await screen.fill('#authPassword',(name==='alice'?'renewed':name)+password);
      await screen.click('#authForm button[value="login"]');
      await screen.locator('#logoutBtn').waitFor();
    }
    async function logout(screen=page){
      await screen.click(account);
      await screen.click('#logoutBtn');
      await screen.locator('#authForm').waitFor();
      assert.equal(await screen.inputValue('#authEmail'),'');
      await screen.click('#accountClose');
    }
    async function enablePush(screen=page){
      await screen.click('#notificationsBtn');
      await screen.click('#pushEnable');
      await screen.getByText('Avisos activados en este dispositivo.').waitFor();
      await screen.click('#notificationsClose');
      return screen.evaluate(async()=>{
        const reg=await navigator.serviceWorker.ready;
        return (await reg.pushManager.getSubscription()).endpoint;
      });
    }
    const day=new Date(Date.now()+2*86400000).toISOString().slice(0,10);
    async function book(screen,delayed=false){
      await screen.locator('.shop-card').filter({hasText:'FILO Laboratorio'}).locator('.primary-button').click();
      await screen.locator('#dialogDescription').filter({hasText:/Última tasa registrada/}).waitFor();
      assert.match(await screen.locator('#serviceSelect option').first().textContent(),/aprox\. Bs\. 140[,.]00/);
      await screen.fill('#dateInput',day);
      await screen.dispatchEvent('#dateInput','change');
      await screen.locator('#timeSelect option').nth(1).waitFor({state:'attached'});
      await screen.selectOption('#timeSelect',{index:1});
      await screen.click('#bookingForm button[type="submit"]');
      try{
        await screen.getByText('¡Reserva confirmada!').waitFor({timeout:delayed?35000:15000});
        if(delayed){
          assert.equal(typeof releaseBooking,'function');
          assert.equal(bookingWrites,2);
          assert.equal(bookingChecks,2);
        }
      }finally{if(delayed)releaseBooking?.();}
      await screen.click('#messageClose');
    }
    await login('alice');
    await click('#accountClose');
    await page.evaluate(()=>window.testPush.permission='granted');
    const customerDevice=await enablePush();
    await book(page);
    assert.equal(bookingWrites,1);
    assert.equal(bookingChecks,1);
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
    // The client declines OS notifications after signing in on a shared phone.
    const pushCounts=()=>page.evaluate(()=>{
      const {requests,subscriptions}=window.testPush;
      return {requests,subscriptions};
    });
    const beforeDenial=await pushCounts();
    const titles=page.locator('#notificationsList article strong');
    const priorNotices=await titles.count();
    await page.evaluate(()=>window.testPush.permission='denied');
    await click('#pushEnable');
    await page.getByText('Permiso no concedido.',{exact:true}).waitFor();
    const afterDenial={...beforeDenial,requests:beforeDenial.requests+1};
    assert.deepEqual(await pushCounts(),afterDenial);
    checkPush('empty');
    async function checkInboxAfterDenial(title,added){
      await click('#notificationsBtn');
      await page.getByText('Últimos avisos',{exact:true}).waitFor();
      assert.equal(await titles.count(),priorNotices+added);
      assert.equal(await titles.first().textContent(),title);
      await click('#notificationsClose');
      assert.deepEqual(await pushCounts(),afterDenial);
      checkPush('empty');
    }
    await click('#notificationsClose');
    console.log(engine,'owner cancellation, customer receipt and read state passed');

    // Drop the customer's cancellation response after the real update commits.
    await book(page,true);
    await checkInboxAfterDenial('Reserva confirmada',1);
    console.log(engine,'stalled booking after commit reconciled by a single read without replay');
    await click('[data-view="bookings"]');
    const cancelCustomer=page.getByRole('button',{name:'Cancelar cita',exact:true});
    await cancelCustomer.waitFor();
    dropCancellation=true;
    page.once('dialog',d=>d.accept());
    await cancelCustomer.click();
    await page.getByText('Cancelación confirmada.',{exact:true}).waitFor();
    assert.equal(await cancelCustomer.count(),0);
    assert.equal(cancelWrites,1);
    assert.equal(cancelChecks,1);
    dropCancellation=false;
    await click('#messageClose');
    await click('[data-view="bookings"]');
    await page.locator('#messageDialog[open] #messageTitle').filter({hasText:'Mis citas'}).waitFor();
    await page.locator('#messageBody').getByText('Cancelada',{exact:true}).first().waitFor();
    assert.equal(await cancelCustomer.count(),0);
    await click('#messageClose');
    console.log(engine,'lost customer cancellation response reconciled with one scoped read and no replay');

    await checkInboxAfterDenial('Reserva cancelada',2);
    console.log(engine,'denied push, confirmed booking, cancellation and internal notices passed');
    await page.evaluate(()=>window.testPush.permission='granted');
    const control=await openPhone();
    await checkAccountSwitch({shared:page,control,login,logout,enablePush,book,routes});
    await control.close();
    checkPush('empty');
    console.log(engine,'new confirmations isolated across two customers after shared-device sign-out');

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
    await withLabAdmin(async()=>{
      const admin=await openPhone();
      await login('bob',admin);
      await admin.click('#adminBtn');
      await admin.getByText(/Configura la verificación en dos pasos/).waitFor();
      assert.equal(await admin.locator('#adminDialog').isVisible(),false);
      // Consume the ephemeral setup prompt in memory. Never log its text or the code.
      const dialogs=[];
      admin.on('dialog',async d=>{
        dialogs.push(d.type());
        if(d.type()==='confirm')return d.accept();
        const key=d.type()==='prompt'&&d.message().match(/clave: ([A-Z2-7]+) /)?.[1];
        if(!key)return d.dismiss();
        return d.accept(totp(key));
      });
      await admin.click('#adminMfaSetup');
      await admin.getByText('Autenticador vinculado correctamente.').waitFor();
      assert.deepEqual(dialogs,['confirm','prompt']);
      await admin.click('#adminBtn');
      await admin.locator('#adminDialog[open] #adminShop option').first().waitFor({state:'attached'});
      await admin.getByText('Suscripción consultada',{exact:true}).waitFor();
      assert.ok(await admin.evaluate(async()=>
        (await authClient.auth.mfa.getAuthenticatorAssuranceLevel()).data.currentLevel==='aal2'));
      // Changing stores discards both drafts before any operation is confirmed.
      assert.ok(await admin.locator('#adminShop option').count()>=2);
      await admin.fill('#adminReason','Borrador de prueba');
      await admin.fill('#renewReference','Referencia de prueba');
      await admin.selectOption('#adminShop',{index:1});
      assert.equal(await admin.inputValue('#adminReason'),'');
      assert.equal(await admin.inputValue('#renewReference'),'');
      await admin.getByText('Suscripción consultada',{exact:true}).waitFor();
      // Mutations stay inside the synthetic lab. Restore the second shop to active.
      const selected=await admin.locator('#adminShop option:checked').innerText();
      const confirmations=[];
      admin.removeAllListeners('dialog');
      admin.on('dialog',async d=>{
        if(d.type()!=='confirm'||!d.message().includes(selected))return d.dismiss();
        confirmations.push(true);
        await d.accept();
      });
      for(const [action,next] of [['suspend','reactivate'],['reactivate','suspend']]){
        assert.equal(await admin.inputValue('#adminAction'),action);
        await admin.fill('#adminReason','Cambio en laboratorio');
        await admin.click('#adminActionForm button');
        // Both actions have the same success text. Require the new state first.
        await admin.waitForFunction(value=>document.querySelector('#adminAction').value===value,next);
        await admin.getByText('Operación registrada.',{exact:true}).waitFor();
        assert.equal(await admin.inputValue('#adminAction'),next);
        assert.equal(await admin.inputValue('#adminReason'),'');
      }
      assert.equal(confirmations.length,2);
      const events=admin.locator('#adminEvents p');
      assert.match(await events.nth(0).innerText(),/^Reactivación .*Cambio en laboratorio/);
      assert.match(await events.nth(1).innerText(),/^Suspensión .*Cambio en laboratorio/);
      await admin.close();
      assert.deepEqual(errors,[]);
      console.log(engine,'isolated enrollment, AAL2 and authenticated admin panel passed');
    });
  }finally{await browser.close();}
}
