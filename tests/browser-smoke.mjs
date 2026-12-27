import {checkNoticeLinks} from './notice-links.mjs';
import {mockPasswordScreen,checkPasswordScreen} from './password-screen.mjs';
import {checkAccessSession} from './access-session.mjs';
import {checkBookingOpening} from './booking-opening.mjs';
import {checkLoadReport} from './load-report.mjs';
import {checkCatalogFirst} from './catalog-first.mjs';
import {checkCustomerTabs} from './customer-tabs.mjs';
import {checkEmailLinkErrors,checkRecoveryEmail,checkInterruptedRecovery} from './recovery-email.mjs';
import {checkSearchRotation} from './search-rotation.mjs';
import {checkRenewalMessage} from './renewal-message.mjs';
import {checkAccountPrivacy,checkAccountLoading} from './account-privacy.mjs';
import {checkAdminOperations} from './admin-operations.mjs';
import {checkBusinessSelection} from './business-selection.mjs';
import {checkApplicationSession} from './application-session.mjs';
import {checkReadRetries,checkInterruptedLookup,checkSlowBooking,checkInterruptedVerification,checkBookingConflict,checkSlowCancellation} from './booking-network.mjs';
import {checkPwaUpgrade} from './pwa-upgrade.mjs';
import {checkNotificationPrivacy} from './notification-privacy.mjs';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import { chromium, webkit } from 'playwright';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
// Only the simulated SDK is allowed in this test document.
const fixtureHash=createHash('sha384').update(readFileSync('tests/fixtures/supabase.js')).digest('base64');
const testHTML=readFileSync('index.html','utf8').replace(/integrity="sha384-[^"]+"/,'integrity="sha384-'+fixtureHash+'"');
const server=spawn('python3',['-m','http.server','8765','--bind','127.0.0.1'],{stdio:'ignore'});
let browser;
try {
 for(let i=0;i<50;i++){try{if((await fetch('http://127.0.0.1:8765/')).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await (process.env.FILO_BROWSER==='webkit'?webkit:chromium).launch(process.env.FILO_CHROMIUM?{executablePath:process.env.FILO_CHROMIUM}:{});
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 let sdkAvailable=false;
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
 const url=new URL(route.request().url());
 if(url.origin==='http://127.0.0.1:8765'&&url.pathname==='/'){
  return route.fulfill({body:testHTML,contentType:'text/html; charset=utf-8'});
 }
 if(url.origin==='http://127.0.0.1:8765')return route.continue();
 if(url.origin==='https://cdn.jsdelivr.net'&&url.pathname.endsWith('/supabase.js')){
  if(!sdkAvailable)return route.abort();
  return route.fulfill({path:'tests/fixtures/supabase.js',contentType:'application/javascript'});
 }
 return route.abort();
 });
 await page.addInitScript({path:'tests/fixtures/device-push.js'});
 await mockPasswordScreen(page);
 await checkEmailLinkErrors(page,enabled=>{sdkAvailable=enabled;});
 await checkLoadReport(page,enabled=>{sdkAvailable=enabled;});
 await page.goto('http://127.0.0.1:8765/');
 assert.equal(await page.locator('#loadReport').count(),0);
 const unnamed=await page.locator('dialog').evaluateAll(dialogs=>dialogs.filter(dialog=>{
  const title=dialog.querySelector('h2');
  return !title?.textContent.trim()||!title.id||dialog.getAttribute('aria-labelledby')!==title.id||
    document.getElementById(title.id)!==title;
 }).map(dialog=>dialog.id));
 assert.deepEqual(unnamed,[],'Every dialog must reference its own heading');
 // If the external SDK is missing, do not offer an unusable credential form.
 await page.locator('[data-view="account"]').click();
 assert.equal(await page.locator('#authForm').isVisible(),false);
 sdkAvailable=true;
 await page.getByRole('button',{name:'Volver a cargar'}).click();
 await page.locator('.shop-card').waitFor();
 assert.equal(await page.locator('.shop-card').count(),1);
 for(const width of [320,390]){
  await page.setViewportSize({width,height:844});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.click('[data-view="search"]');
  const controls=page.locator('.catalog-filters input,.shop-card button,#notificationsBtn,.nav-item');
  assert.ok(await controls.count()>=10);
  assert.deepEqual(await controls.evaluateAll(items=>items.filter(el=>el.offsetHeight<44||el.offsetWidth<44)
   .map(el=>el.id||el.textContent)),[]);
 }
 await checkSearchRotation(page);
 await page.click('[data-view="home"]');
 assert.deepEqual(await page.locator('.nav-item').allTextContents(),['Inicio','Buscar','Mis citas','Cuenta']);
 assert.equal(await page.locator('#searchPanel').isVisible(),false);
 await page.locator('#homePanel .searchbox').click();
 await page.click('#savedOnly');
 await page.getByText('Inicia sesión para ver tus favoritas.').waitFor();
 await page.click('#allShops');
 await page.locator('#notificationsBtn').click();
 await page.getByText('Inicia sesión para consultar tus avisos.').waitFor();
 assert.ok(await page.isDisabled('#pushEnable'));
 assert.equal(await page.evaluate(()=>window.testPush.requests),0);
 await page.locator('#notificationsClose').click();
 const profileOpener=page.getByRole('button',{name:'Ver perfil'});
 await profileOpener.press('Enter');
 // A pending filter can replace the original button while the profile is open.
 await page.evaluate(()=>loadCatalog(true));
 const profileName=await page.locator('#shopProfileTitle').innerText();
 assert.ok(profileName.trim());
 const profile=page.getByRole('dialog',{name:profileName,exact:true});
 const closeProfile=profile.getByRole('button',{name:'Cerrar',exact:true});
 assert.ok(await closeProfile.evaluate(button=>button===document.activeElement));
 await page.locator('#shopProfileContent').getByText('Degradado · $7.00 · 40 min').waitFor();
 await page.getByRole('button',{name:'Profesionales'}).click();
 await page.locator('#shopProfileContent').getByText('Barbero prueba').waitFor();
 await profile.getByRole('button',{name:'Reseñas'}).click();
 await profile.getByText('Opiniones verificadas').waitFor();
 await profile.getByRole('button',{name:'Información'}).click();
 await profile.getByText('Ver fotografías').waitFor();
 const previousViewport=page.viewportSize();
 for(const [width,height,size,name] of [
   [390,844,26,'Black Barber Studio (DEMO)'],
   [320,568,52,'BarberíaDeNombreMuyLargoSinEspacios'],
   [844,390,52,'Barbería del centro de Maturín']
 ]){
   await page.setViewportSize({width,height});
   const fits=await page.locator('#shopProfileDialog').evaluate((dialog,{size,name})=>{
     const title=dialog.querySelector('#shopProfileTitle');
     const original=title.textContent, font=title.style.fontSize;
     title.textContent=name;
     title.style.fontSize=size+'px';
     const close=dialog.querySelector('#shopProfileClose').getBoundingClientRect();
     const range=document.createRange();
     range.selectNodeContents(title);
     const clear=[...range.getClientRects()].every(rect=>
       rect.top>=close.bottom || rect.bottom<=close.top || rect.right+8<=close.left);
     const fits=clear && close.width>=44 && close.height>=44 && dialog.scrollWidth<=dialog.clientWidth;
     title.textContent=original;
     title.style.fontSize=font;
     return fits;
   },{size,name});
   assert.ok(fits,`El nombre debe dejar libre el cierre del perfil a ${width}px`);
 }
 await closeProfile.click();
 await page.locator('#shopProfileDialog').waitFor({state:'hidden'});
 await page.locator('#shopList [data-profile-id]:focus').waitFor({timeout:3000});
 await page.evaluate(()=>loadCatalog(true));
 await page.setViewportSize(previousViewport);
 assert.ok(await profileOpener.evaluate(button=>button===document.activeElement));
 await profileOpener.click();
 await page.locator('#shopProfileBook').click();
 await page.locator('#accountDialog[open]').waitFor();
 assert.equal(await page.locator('#bookingDialog[open]').count(),0);
 await page.locator('#accountClose').click();
 // With a slow catalog, filter changes must use the pending load and the latest input.
 const reads=await page.evaluate(async()=>{
   const from=authClient.from;
   let requests=0,release;
   const pending=new Promise(resolve=>{release=resolve;});
   authClient.from=function(table){
     const query=from.call(this,table);
     if(table==='barbershops'){
       requests++;
       query.order=async()=>{await pending;return query;};
     }
     return query;
   };
   try{
     const loads=[loadCatalog()];
     for(const term of ['a','av','sin coincidencias']){
       document.querySelector('#shopSearch').value=term;
       loads.push(loadCatalog(true));
     }
     release();
     await Promise.all(loads);
     return requests;
   }finally{authClient.from=from;}
 });
 assert.equal(reads,1);
 await page.getByText('No encontramos barberías con esos filtros.').waitFor();
 await page.locator('#shopSearch').fill('avila');
 await page.waitForTimeout(250);
 assert.equal(await page.locator('.shop-card').count(),1);
 await page.locator('#serviceSearch').fill('inexistente');
 await page.getByText('No encontramos barberías con esos filtros.').waitFor();
 await page.locator('[data-view="bookings"]').click();
 await page.locator('#accountDialog[open]').waitFor();
 await page.locator('#accountClose').click();
 assert.equal(await page.locator('#accountDialog[open]').count(),0);
 await page.locator('[data-view="account"]').click();
 // Abandoning a form on a shared phone must clear what the guest typed.
 for(const close of ['button','Escape']){
   await page.locator('#authEmail').fill('abandoned@example.com');
   await page.locator('#authPassword').fill('unsent-test-value');
   if(close==='button')await page.locator('#accountClose').click();
   else await page.keyboard.press('Escape');
   await page.locator('#accountDialog[open]').waitFor({state:'hidden'});
   await page.locator('[data-view="account"]').click();
   assert.equal(await page.inputValue('#authPassword'),'',close);
   assert.equal(await page.inputValue('#authEmail'),'',close);
 }
 await checkAccessSession(page);
 await checkRecoveryEmail(page);
 await page.locator('#authEmail').fill('new@example.com');
 await page.locator('#authPassword').fill('abcdefg');
 await page.locator('#authForm button[value="signup"]').click();
 assert.ok(await page.locator('#authPassword').evaluate(el=>el.validity.tooShort));
 await page.locator('#authPassword').fill('abcdef😀');
 await page.locator('#authForm button[value="signup"]').click();
 await page.getByText('Crea una contraseña de al menos 8 caracteres.').waitFor();
 assert.equal(await page.locator('#authPassword').inputValue(),'');
 assert.equal(await page.locator('#logoutBtn').isVisible(),false);
 await page.locator('#authPassword').fill('á'.repeat(37));
 await page.locator('#authForm button[value="signup"]').click();
 await page.locator('#accountStatus').getByText(/límite de 72 bytes/).waitFor();
 assert.equal(await page.locator('#authPassword').inputValue(),'');
 assert.equal(await page.evaluate(()=>window.rangeProbe.requests.length),0);
 await checkPasswordScreen(page);
 await page.locator('#authPassword').fill('zqvmptxa');
 await page.locator('#authForm button[value="signup"]').click();
 await page.getByText('Revisa tu correo para confirmar tu cuenta.').waitFor();
 assert.equal(await page.locator('#authPassword').inputValue(),'');
 assert.equal(await page.locator('#logoutBtn').isVisible(),false);

 // A deferred recovery event cannot open a form after sign-out or a different login.
 for(const change of ['logout','switch']){
   const stale=await page.evaluate(async change=>{
     const auth=authClient.auth;
     await auth.resetPasswordForEmail('test@example.com',{redirectTo:'https://demon-codi.github.io/Filo-app/'});
     window.testOpenRecoveryLink();
     if(change==='logout')window.testExternalSignOut();
     else await auth.signInWithPassword({email:'owner@example.com',password:'test-password-123'});
     await new Promise(resolve=>setTimeout(resolve,0));
     const opened=document.querySelector('#recoveryDialog').open;
     await auth.signOut();
     return opened;
   },change);
   assert.equal(stale,false,'Stale recovery dialog after '+change);
 }
 // Never send a password on a mismatched identity or after logout during verification.
 const recoveryChecks=await page.evaluate(async()=>{
   const auth=authClient.auth,get=auth.getUser,update=auth.updateUser;
   const dialog=document.querySelector('#recoveryDialog');
   const field=document.querySelector('#newPassword');
   const form=document.querySelector('#recoveryForm');
   const submit=()=>{
     field.value='unsent-test-password';
     return form.onsubmit({target:form,preventDefault(){}});
   };
   let writes=0;
   try{
     await auth.resetPasswordForEmail('test@example.com',{redirectTo:'https://demon-codi.github.io/Filo-app/'});
     window.testOpenRecoveryLink();
     await new Promise(resolve=>setTimeout(resolve,0));
     auth.updateUser=async()=>{writes++;return {error:{code:'weak_password'}};};
     auth.getUser=async()=>({data:{user:{id:'different'}}});
     await submit();
     const mismatch=document.querySelector('#recoveryStatus').textContent;
     let release;
     auth.getUser=()=>{
       auth.getUser=get;
       return new Promise(resolve=>{release=resolve;});
     };
     const pending=submit();
     window.testExternalSignOut();
     release({data:{user:{id:'customer-test'}}});
     await pending;
     return {writes,empty:field.value==='',closed:!dialog.open,mismatch};
   }finally{auth.getUser=get;auth.updateUser=update;}
 });
 assert.equal(recoveryChecks.writes,0);
 assert.ok(recoveryChecks.empty&&recoveryChecks.closed);
 assert.match(recoveryChecks.mismatch,/No se pudo verificar la cuenta/);
 await checkInterruptedRecovery(page);
 await page.locator('[data-view="account"]').click();
 // A mobile user must be able to leave recovery without Escape or a submission.
 await page.fill('#authEmail','test@example.com');
 await page.locator('#forgotPassword').click();
 await page.getByText('Si existe una cuenta con ese correo, recibirás un enlace de recuperación.').waitFor();
 await page.evaluate(()=>window.testOpenRecoveryLink());
 const recoveryPanel=page.getByRole('dialog',{name:'Nueva contraseña',exact:true});
 await recoveryPanel.waitFor();
 const priorViewport=page.viewportSize();
 await page.fill('#newPassword','draft-never-submitted');
 for(const [width,height] of [[320,568],[568,320]]){
  await page.setViewportSize({width,height});
  const layout=await recoveryPanel.evaluate(panel=>{
   for(const el of panel.querySelectorAll('h2,p,label,input,span,button')){
    if(!el.style.fontSize)el.style.fontSize=parseFloat(getComputedStyle(el).fontSize)*2+'px';
   }
   return {fits:panel.scrollWidth<=panel.clientWidth,
    controls:[...panel.querySelectorAll('input,button')].every(el=>el.offsetHeight>=44&&el.offsetWidth>=44)};
  });
  assert.deepEqual(layout,{fits:true,controls:true});
 }
 await recoveryPanel.getByRole('button',{name:'Volver a Mi cuenta'}).tap();
 await page.locator('#accountDialog[open] #logoutBtn').waitFor();
 await page.waitForFunction(()=>!document.querySelector('#newPassword').value);
 await page.locator('#recoveryDialog').evaluate(panel=>{
  for(const el of panel.querySelectorAll('[style]'))el.style.removeProperty('font-size');
 });
 await page.setViewportSize(priorViewport);
 await page.locator('#logoutBtn').click();
 // Deliver the simulated recovery event only after the form requested the link.
 await page.locator('#authEmail').fill('test@example.com');
 await page.locator('#authPassword').fill('abandoned-test-value');
 await page.locator('#forgotPassword').click();
 assert.equal(await page.inputValue('#authPassword'),'');
 await page.getByText('Si existe una cuenta con ese correo, recibirás un enlace de recuperación.').waitFor();
 await page.evaluate(()=>window.testOpenRecoveryLink());
 await page.locator('#recoveryDialog[open]').waitFor();
 assert.equal(await page.locator('#accountDialog[open]').count(),0);
 await page.locator('#newPassword').fill('abcdefg');
 await page.locator('#recoveryForm button').click();
 assert.ok(await page.locator('#newPassword').evaluate(el=>el.validity.tooShort));
 await page.locator('#newPassword').fill('á'.repeat(37));
 await page.locator('#recoveryForm button').click();
 await page.locator('#recoveryStatus').getByText(/límite de 72 bytes/).waitFor();
 assert.equal(await page.inputValue('#newPassword'),'');
 await page.locator('#newPassword').fill('á'.repeat(36));
 await page.locator('#recoveryForm button').click();
 await page.locator('#recoveryStatus').getByText(/Elige otra contraseña/).waitFor();
 assert.equal(await page.inputValue('#newPassword'),'');
 await page.locator('#newPassword').fill('abandoned-test-value');
 await page.keyboard.press('Escape');
 await page.locator('#recoveryDialog[open]').waitFor({state:'hidden'});
 await page.waitForFunction(()=>!document.querySelector('#newPassword').value);
 await page.evaluate(async()=>{
   await authClient.auth.resetPasswordForEmail('test@example.com',{redirectTo:'https://demon-codi.github.io/Filo-app/'});
   window.testOpenRecoveryLink();
 });
 await page.locator('#recoveryDialog[open]').waitFor();
 await checkPasswordScreen(page,true);
 // A recovery link is single-use. Start over as a guest with a fresh one.
 await page.locator('[data-view="account"]').click();
 await page.locator('#logoutBtn').click();
 await page.locator('#authEmail').fill('test@example.com');
 await page.locator('#forgotPassword').click();
 await page.getByText('Si existe una cuenta con ese correo, recibirás un enlace de recuperación.').waitFor();
 await page.evaluate(()=>window.testOpenRecoveryLink());
 await page.locator('#recoveryDialog[open]').waitFor();
 assert.equal(await page.inputValue('#newPassword'),'');
 await page.locator('#newPassword').fill('mkxvpqaz');
 await page.locator('#recoveryForm button').click();
 await page.getByText('Contraseña actualizada correctamente.').waitFor();
 assert.equal(await page.locator('#newPassword').inputValue(),'');
 await page.locator('#logoutBtn').click();
 await page.locator('#authEmail').fill('test@example.com');
 await page.locator('#authPassword').fill('original-test-password');
 await page.locator('#authForm button[value="login"]').click();
 await page.getByText('Correo o contraseña incorrectos.').waitFor();
 assert.equal(await page.locator('#authPassword').inputValue(),'');
 await page.locator('#authPassword').fill('mkxvpqaz');
 await page.locator('#authForm button[value="login"]').click();
 await page.locator('#logoutBtn').waitFor();
 await page.locator('#applyShopBtn').waitFor();
 const planText='Después de la prueba, la suscripción cuesta US$5 al mes por barbería. Usa Pago Móvil en bolívares a la tasa oficial del BCV vigente el día del pago. FILO verifica la referencia manualmente.';
 const checkPlan=async panel=>{
  const note=page.locator(panel+' [data-shop-plan]');
  await note.waitFor();
  assert.equal(await note.innerText(),planText);
 };
 assert.equal(await page.locator('[data-shop-plan]').count(),3);
 assert.equal(await page.locator('#bookingDialog [data-shop-plan]').count(),0);
 assert.doesNotMatch(await page.textContent('#bookingDialog'),/Pago Móvil/);
 assert.equal(await page.locator('#businessBtn').isVisible(),false);
 assert.equal(await page.locator('#adminBtn').isVisible(),false);
 await page.locator('#applyShopBtn').click();
 await checkPlan('#applyShopDialog');
 assert.match(await page.innerText('#applyShopDialog'),/30 días desde la aprobación/);
 await page.locator('#applyShopClose').click();
 await page.locator('[data-view="bookings"]').click();
 await page.getByText('Todavía no tienes citas.').waitFor();
 await page.locator('#messageClose').click();
 await page.locator('#notificationsBtn').click();
 const activate=page.locator('#pushEnable');
 await activate.click();
 await page.getByText('Permiso no concedido.').waitFor();
 assert.equal(await page.evaluate(()=>window.testPush.subscriptions),0);
 // Keep permission denied through booking and cancellation, including retries.
 const assertNoPush=async()=>assert.deepEqual(await page.evaluate(()=>{
   const {permission,requests,subscriptions,writes=0}=window.testPush;
   return {permission,requests,subscriptions,writes};
 }),{permission:'denied',requests:1,subscriptions:0,writes:0});
 await assertNoPush();
 await page.locator('#notificationsClose').click();
 await page.click('[data-view="home"]');
 await page.locator('[data-view="favorites"]').click();
 await page.getByText('Todavía no tienes favoritas.').waitFor();
 await page.locator('#messageClose').click();
 // Finish the debounced filter before simulating a catalog timeout.
 const serviceFilter=page.locator('#serviceSearch');
 if(await serviceFilter.inputValue()){
   const beforeClear=await page.evaluate(()=>catalogSearchRevision);
   await serviceFilter.fill('');
   await page.waitForFunction(rev=>catalogSearchRevision>rev&&!catalogLoading,beforeClear);
 }
 await checkCatalogFirst(page);
 await checkCustomerTabs(page);
 await checkAccountLoading(page);
 await checkBookingOpening(page);
 await checkReadRetries(page);
 // A reservation must not request currency conversion, even in the background.
 await page.evaluate(()=>{
  const original=authClient.rpc;
  window.rateReads=0;
  authClient.rpc=function(name,...args){
   if(name==='filo_current_rate')window.rateReads++;
   return original.call(this,name,...args);
  };
  window.restoreRateProbe=()=>{authClient.rpc=original;};
 });
 await page.locator('.shop-card .primary-button').click();
 await page.locator('#bookingDialog[open]').waitFor();
 const shopName=await page.locator('#dialogShopName').innerText();
 assert.ok(shopName.trim());
 assert.ok(await page.getByRole('dialog',{name:shopName,exact:true}).isVisible());
 const booking=page.getByRole('dialog',{name:shopName,exact:true});
 for(const [name,id] of [['Servicio','serviceSelect'],
   ['Otra fecha','dateInput']]){
   assert.equal(await booking.getByLabel(name,{exact:true}).getAttribute('id'),id);
 }
 assert.ok(await booking.getByRole('button',{name:'Confirmar reserva',exact:true}).isVisible());
 assert.equal(await booking.locator('#slotStatus[role="status"]').count(),1);
 const barbers=booking.getByRole('group',{name:'Barbero',exact:true});
 assert.equal(await barbers.getByRole('button').count(),1);
 assert.equal(await barbers.locator('[aria-pressed=true]').count(),1);
 assert.ok(await booking.locator('#barberSelect').isHidden());
 const days=booking.getByRole('group',{name:'Fecha',exact:true});
 assert.equal(await days.locator('#dateInput').count(),1);
 assert.equal(await days.locator('#moreDates span').innerText(),'Otra fecha');
 const bookingDate=page.locator('#dateInput');
 assert.equal(await page.locator("#dateInputChoices button").count(),7);
 assert.match(await bookingDate.inputValue(),/^\d{4}-\d{2}-\d{2}$/);
 assert.equal(await bookingDate.getAttribute('min'),await bookingDate.inputValue());
 // A reset to today's default must not pass the date preservation check.
 const nextDay=new Date(Date.parse(await bookingDate.inputValue())+86400000).toISOString().slice(0,10);
 const later=new Date(Date.parse(nextDay)+10*86400000).toISOString().slice(0,10);
 await bookingDate.fill(later);
 await bookingDate.dispatchEvent('change');
 assert.equal(await days.locator('#moreDates span').innerText(),later.split('-').reverse().join('/'));
 await days.getByRole('button').nth(1).click();
 assert.equal(await days.locator('[aria-pressed=true]').count(),1);
 assert.equal(await days.locator('#moreDates span').innerText(),'Otra fecha');
 await booking.locator('#slotStatus').filter({hasText:/Horarios actualizados/}).waitFor();
 assert.equal(await bookingDate.inputValue(),nextDay);
 await page.locator('#timeSelect option').nth(1).waitFor({state:'attached'});
 assert.ok(await booking.locator('#timeSelect').isHidden());
 assert.ok(await booking.getByRole('group',{name:'Hora disponible (Venezuela)',exact:true}).isVisible());
 // A gap at 10:30 must stay unavailable in both controls.
 for(const selector of ['#timeSelectChoices button','#timeSelect option:not([value=""])'])
  assert.deepEqual(await page.locator(selector).allTextContents(),['09:00','09:30','10:00','11:00']);
 // Force four rows and verify that the dialog handles vertical scrolling.
 const timeGrid=booking.locator('#timeSelectChoices');
 assert.ok(await timeGrid.evaluate(grid=>{
  const width=grid.style.width;
  grid.style.width='90px';
  const fits=grid.scrollHeight<=grid.clientHeight;
  grid.style.width=width;
  return fits;
 }));
 await timeGrid.getByRole('button').last().click();
 assert.match(await page.innerText('#bookingSummary'),/11:00/);
 await page.locator('#timeSelectChoices button').first().click();
 // A modal makes the page-wide connection banner inaccessible to screen readers.
 assert.equal(await page.locator("#timeSelectChoices [aria-pressed=true]").count(),1);
 assert.ok(await page.isVisible("#bookingSummary"));
 assert.equal(await page.locator('#serviceSelect option:checked').textContent(),'Degradado · $7.00 · 40 min');
 assert.match(await page.innerText('#bookingSummary'),/Degradado · \$7\.00 · 40 min/);
 assert.doesNotMatch(await booking.innerText(),/Bs\.|tasa|aprox\./i);
 assert.equal(await page.evaluate(()=>{window.restoreRateProbe();return window.rateReads;}),0);
 const slotNotice=booking.locator('#slotStatus[role="status"]');
 const submitSlot=booking.getByRole('button',{name:'Confirmar reserva',exact:true});
 const selection=()=>booking.locator('#serviceSelect,#barberSelect,#dateInput').evaluateAll(fields=>fields.map(f=>f.value));
 const beforeDisconnect=await selection();
 await page.context().setOffline(true);
 await page.waitForFunction(()=>document.querySelector('#timeSelect').disabled);
 assert.equal(await page.inputValue('#timeSelect'),'');
 assert.ok(await submitSlot.isDisabled());
 assert.match(await slotNotice.innerText(),/sin conexión/i);
 assert.equal(await page.getAttribute('#timeSelectChoices','aria-describedby'),'slotStatus');
 await page.context().setOffline(false);
 await page.locator('#timeSelect option').nth(1).waitFor({state:'attached'});
 assert.deepEqual(await selection(),beforeDisconnect);
 assert.equal(await page.inputValue('#timeSelect'),'');
 assert.ok(await submitSlot.isDisabled());
 assert.match(await slotNotice.innerText(),/horarios actualizados/i);
 await page.locator('#timeSelectChoices button').first().click();
 assert.equal(await slotNotice.textContent(),'');
 assert.ok(await submitSlot.isEnabled());
 assert.equal(await page.evaluate(()=>window.testBookingInserts),0,'Reselecting a time must not submit a booking');
 await checkInterruptedLookup(page);
 await page.locator('#bookingForm button[type="submit"]').click();
 await page.getByText('Ese turno acaba de ocuparse. Elige otro.').waitFor();
 assert.equal(await page.evaluate(()=>window.testBookingInserts),1,'One explicit submit reached the simulated API');
 await page.locator('#timeSelect option').nth(1).waitFor({state:'attached'});
 await page.locator('#timeSelectChoices button').first().click();
 // Simulate a lost response without a saved booking. Only reads are safe now.
 await page.evaluate(()=>{
   const from=authClient.from;
   window.bookingAttempts=0;
   window.bookingReads=[];
   window.restoreBookings=()=>{authClient.from=from;};
   authClient.from=function(table){
     const query=from.call(this,table);
     if(table!=='bookings')return query;
     const filters={};
     query.eq=(key,value)=>{filters[key]=value;return query;};
     query.maybeSingle=async()=>{window.bookingReads.push(filters);return {data:null};};
     query.insert=async()=>{
       window.bookingAttempts++;
       await new Promise(resolve=>{window.loseResponse=resolve;});
       throw Error('Disconnected');
     };
     return query;
   };
 });
 await page.locator('#bookingForm button[type="submit"]').click();
 await page.waitForFunction(()=>!!window.loseResponse);
 for(const field of ['#dateInput','#barberSelect','#serviceSelect','#timeSelect'])
   assert.equal(await page.locator(field).isDisabled(),true,field+' locked during write');
 const originalTime=await page.inputValue('#timeSelect');
 // Returning to a shop while its INSERT is unresolved must not offer another submit.
 await page.click('#bookingClose');
 await page.locator('.shop-card .primary-button').click();
 await page.locator('#bookingDialog[open]').waitFor();
 assert.equal(await page.inputValue('#timeSelect'),originalTime);
 assert.ok(await page.locator('#bookingForm button[type=submit]').isDisabled());
 await page.evaluate(()=>document.querySelector('#bookingForm').requestSubmit());
 assert.equal(await page.evaluate(()=>window.bookingAttempts),1);
 await page.context().setOffline(true);
 await page.waitForFunction(()=>!navigator.onLine);
 await page.evaluate(()=>window.loseResponse());
 const verify=page.getByRole('button',{name:'Verificar mi cita'});
 await verify.waitFor();
 assert.ok(await verify.isDisabled());
 await page.context().setOffline(false);
 await page.getByText(/No pudimos verificar tu cita/).waitFor();
 // An obsolete disconnect or repeated online event must not trigger another read.
 await page.evaluate(()=>{
   window.dispatchEvent(new Event('offline'));
   window.dispatchEvent(new Event('online'));
 });
 assert.equal(await page.evaluate(()=>window.bookingReads.length),1);
 await verify.click();
 await page.waitForFunction(()=>!document.querySelector('#verifyBooking').disabled);
 assert.equal(await page.inputValue('#timeSelect'),originalTime);
 assert.equal(await page.locator('#bookingForm button[type="submit"]').isDisabled(),true);
 assert.equal(await page.evaluate(()=>window.bookingAttempts),1);
 const expected={customer_id:'customer-test',barbershop_id:'test',service_id:'service-test',
   barber_id:'barber-test',appointment_at:originalTime,status:'confirmed'};
 assert.deepEqual(await page.evaluate(()=>window.bookingReads),[expected,expected]);
 await page.evaluate(()=>window.restoreBookings());
 await page.locator('#bookingClose').click();
 for(const check of [checkBookingConflict,checkSlowBooking,
   page=>checkInterruptedVerification(page,false),page=>checkInterruptedVerification(page,true)]){
   await page.locator('.shop-card .primary-button').click();
   await page.locator('#timeSelect option').nth(1).waitFor({state:'attached'});
   await page.locator('#timeSelectChoices button').first().click();
   await check(page);
 }
 await page.locator('.shop-card .primary-button').click();
 await page.locator('#timeSelect option').nth(1).waitFor({state:'attached'});
 await page.locator('#timeSelectChoices button').first().click();
 await page.locator('#bookingForm button[type="submit"]').click();
 await page.getByText('Tu cita está confirmada. Pagarás en la barbería.').waitFor();
 await assertNoPush();
 await page.locator('#messageClose').click();
 await page.locator('[data-view="bookings"]').click();
 assert.doesNotMatch(await page.locator('main').innerText(),/Próxima cita|No tienes citas próximas|Reservar ahora/i);
 await page.getByText('Ver detalles',{exact:true}).click();
 await page.locator('.booking-card').getByText(/Pago en barbería/).waitFor();
 await page.getByRole('button',{name:'Historial'}).click();
 await page.getByText('Todavía no tienes historial.').waitFor();
 await page.getByRole('button',{name:'Próximas'}).click();
 const cancelAppointment=page.getByRole('button',{name:'Cancelar cita'});
 await cancelAppointment.waitFor();
 await checkSlowCancellation(page,cancelAppointment);
 // An interrupted PATCH must never be replayed by a verification click.
 await page.evaluate(()=>{
   const from=authClient.from;
   window.cancelWrites=0;
   window.cancelChecks=[];
   window.restoreCancel=()=>{authClient.from=from;};
   authClient.from=function(table){
     const q=from.call(this,table);
     if(table!=='bookings')return q;
     const filters={};
     q.eq=(column,value)=>{filters[column]=value;return q;};
     q.update=()=>{window.cancelWrites++;throw Error('Lost response');};
     q.maybeSingle=async()=>{
       window.cancelChecks.push(filters);
       if(window.cancelChecks.length===1)throw Error('Network down');
       if(window.cancelChecks.length===2)return {data:{id:'other',status:'cancelled'}};
       if(window.cancelChecks.length===3)return {data:{id:'booking-test',status:'confirmed'}};
       await new Promise(resolve=>{window.releaseCancellation=resolve;});
       return {data:{id:'booking-test',status:'cancelled'}};
     };
     return q;
   };
 });
 await page.context().setOffline(true);
 await page.waitForFunction(()=>!navigator.onLine);
 await cancelAppointment.click();
 await page.getByText('Sin conexión. No se envió la cancelación.').waitFor();
 assert.equal(await page.evaluate(()=>window.cancelWrites),0);
 await page.context().setOffline(false);
 await page.waitForFunction(()=>navigator.onLine);
 page.once('dialog',d=>d.accept());
 await cancelAppointment.click();
 const checkCancellation=page.getByRole('button',{name:'Verificar cancelación'});
 await checkCancellation.waitFor();
 await checkCancellation.click();
 await page.waitForFunction(()=>window.cancelChecks.length===2);
 await page.getByText(/No se pudo comprobar la cancelación/).waitFor();
 assert.equal(await page.getByText('Cancelada',{exact:true}).count(),0);
 await checkCancellation.click();
 await page.getByText(/La cita sigue confirmada/).waitFor();
 await checkCancellation.click();
 await page.waitForFunction(()=>!!window.releaseCancellation);
 assert.ok(await checkCancellation.isDisabled());
 const scoped={id:'booking-test',customer_id:'customer-test'};
 assert.deepEqual(await page.evaluate(()=>window.cancelChecks),Array(4).fill(scoped));
 assert.equal(await page.evaluate(()=>window.cancelWrites),1);
 await page.evaluate(()=>window.restoreCancel());
 await page.locator('#messageClose').click();
 await page.locator('[data-view="bookings"]').click();
 await cancelAppointment.waitFor();
 await page.evaluate(()=>window.releaseCancellation());
 assert.equal(await page.getByText('Cancelación confirmada.').count(),0);
 await cancelAppointment.waitFor();
 page.once('dialog',d=>d.accept());
 await page.getByRole('button',{name:'Cancelar cita'}).click();
 await page.getByText('Cancelada',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Historial'}).click();
 await page.getByText('Cancelada',{exact:true}).waitFor();
 await page.locator('#messageClose').click();
 await assertNoPush();
 // Only a new opt-in after the user changes permissions may subscribe.
 await page.locator('#notificationsBtn').click();
 await page.evaluate(()=>Object.assign(window.testPush,{permission:'granted',rejectRegistration:true}));
 await activate.click();
 await page.getByText(/No se pudo confirmar la activación/).waitFor();
 assert.equal(await page.evaluate(()=>window.testPush.revocations),1);
 await page.evaluate(()=>window.testPush.rejectRegistration=false);
 await activate.click();
 await page.getByText('Avisos activados en este dispositivo.').waitFor();
 await activate.click();
 await page.waitForFunction(()=>window.testPush.writes===2);
 assert.equal(await page.evaluate(()=>window.testPush.subscriptions),2);
 // An existing subscription must also be revoked when registration cannot be confirmed.
 await page.evaluate(()=>window.testPush.rejectRegistration=true);
 await activate.click();
 await page.getByText(/No se pudo confirmar la activación/).waitFor();
 assert.equal(await page.evaluate(()=>window.testPush.revocations),2);
 await page.evaluate(()=>window.testPush.rejectRegistration=false);
 await activate.click();
 await page.getByText('Avisos activados en este dispositivo.').waitFor();
 await page.evaluate(async()=>{
   window.testPush.rejectRemoval=true;
   const reg=await navigator.serviceWorker.ready;
   window.dismissed=0;
   reg.getNotifications=async()=>[{close(){window.dismissed++;}}];
 });
 await page.locator('#pushDisable').click();
 await page.getByText(/No se pudo confirmar la baja en el servidor/).waitFor();
 assert.equal(await page.evaluate(()=>window.testPush.revocations),3);
 assert.equal(await page.evaluate(()=>window.dismissed),1);
 await page.evaluate(async()=>{
   window.testPush.rejectRemoval=false;
   const reg=await navigator.serviceWorker.ready;
   reg.getNotifications=async()=>{throw Error('Notification list unavailable');};
 });
 await activate.click();
 await page.getByText('Avisos activados en este dispositivo.').waitFor();
 await page.locator('#notificationsClose').click();
 // A pending account lookup must not request a profile after logout starts.
 await page.evaluate(()=>{
   const auth=authClient.auth, get=auth.getUser, signOut=auth.signOut, from=authClient.from;
   let release;
   const pending=new Promise(resolve=>{release=resolve;});
   window.profileReadsOnExit=0;
   window.profileReadsBeforeExit=0;
   let exiting=false;
   document.querySelector('#logoutBtn').addEventListener('click',()=>{exiting=true;},{capture:true,once:true});
   auth.getUser=async function(){
     auth.getUser=get;
     const result=await get.call(this);
     await pending;
     return result;
   };
   authClient.from=function(table){
     if(table==='profiles'){
       if(exiting)window.profileReadsOnExit++;
       else window.profileReadsBeforeExit++;
     }
     return from.call(this,table);
   };
   auth.signOut=async function(...args){
     release();
     await new Promise(resolve=>setTimeout(resolve,0));
     auth.signOut=signOut;
     authClient.from=from;
     return signOut.apply(this,args);
   };
 });
 await page.locator('[data-view="account"]').click();
 await page.locator('#logoutBtn').click();
 await page.locator('#authForm').waitFor();
 assert.equal(await page.locator('#messageBody').textContent(),'');
 assert.equal(await page.evaluate(()=>window.profileReadsBeforeExit),1);
 assert.equal(await page.evaluate(()=>window.profileReadsOnExit),0);
 assert.equal(await page.locator('#accountDialog :is(#adminBtn,#businessBtn,#applyShopBtn):visible').count(),0);
 assert.equal(await page.evaluate(()=>window.testPush.revocations),4);
 assert.equal(await page.evaluate(()=>window.testPush.saved),null);
 assert.equal(await page.locator('#pushStatus').textContent(),'');
 await page.locator('#accountClose').click();
 await page.locator('[data-view="bookings"]').click();
 await page.locator('#accountDialog[open]').waitFor();
 assert.equal(await page.locator('#messageDialog[open]').count(),0);
 await page.locator('#accountClose').click();
 await page.click('[data-view="home"]');
 await page.locator('[data-view="favorites"]').click();
 await page.locator('#accountDialog[open]').waitFor();
 assert.equal(await page.locator('#messageDialog[open]').count(),0);
 await page.locator('#accountClose').click();
 await page.locator('[data-view="account"]').click();
 await page.locator('#authEmail').fill('owner@example.com');
 await page.locator('#authPassword').fill('test-password-123');
 await page.locator('#authForm button[value="login"]').click();
 await page.locator('#businessBtn').waitFor();
 assert.equal(await page.locator('#adminBtn').isVisible(),false);
 await page.locator('#businessBtn').click();
 await page.locator('#businessDialog[open]').waitFor();
 // Sign-outs must not destroy the owner's static filter options.
 const agendaFilter=page.locator('#agendaStatus');
 assert.equal(await agendaFilter.locator('option').count(),5);
 await agendaFilter.selectOption('confirmed');
 await page.locator('#businessClose').click();
 await page.waitForFunction(()=>!document.querySelector('#businessShop').children.length);
 await page.locator('[data-view="account"]').click();
 await page.locator('#businessBtn').click();
 await page.locator('#businessDialog[open]').waitFor();
 await agendaFilter.selectOption('all');
 await page.locator('#businessDialog summary').filter({hasText:'Barberos y servicios'}).click();
 await page.locator('#ownerBarbers').getByText('Barbero prueba · Activo').waitFor();
 await page.locator('#ownerServices').getByText(/Degradado/).waitFor();
 await checkBusinessSelection(page);
 await page.locator('#businessDialog summary').filter({hasText:'Estadísticas del negocio'}).click();
 await page.locator('#statsResults').getByText('Total de citas: 4',{exact:true}).waitFor();
 const totals=await page.locator('#statsResults').textContent();
 assert.match(totals,/Completadas: 2/);
 assert.match(totals,/Degradado \(2\)/);
 assert.match(totals,/Barbero prueba · 4 citas · 2 completadas · 1 canceladas · \$14\.50/);
 await page.locator('#businessDialog summary').filter({hasText:'Mi suscripción'}).click();
 await checkPlan('#businessDialog');
 await page.locator('#subscriptionStatus').getByText('Prueba gratuita',{exact:true}).waitFor();
 await page.locator('#subscriptionDetails').getByText('Días restantes:',{exact:true}).waitFor();
 await page.locator('#subscriptionDetails').getByText('Sin renovación registrada',{exact:false}).waitFor();
 await checkRenewalMessage(page);
 for(const [state,label] of [['paid','Suscripción vigente'],['expired','Vencida'],['suspended','Suspendida']]){
 await page.evaluate(value=>window.testSubscriptionState(value),state);
 await page.locator('#subscriptionRefresh').click();
 await page.locator('#subscriptionStatus').getByText(label,{exact:true}).waitFor();
 if(state==='suspended')assert.equal(await page.locator('#subscriptionDetails textarea').count(),0);
 }
 await page.locator('#businessClose').click();
 await page.waitForFunction(()=>document.querySelector('#ownerBarbers').children.length===0);
 assert.equal(await page.locator('#ownerServices').textContent(),'');
 assert.equal(await page.locator('#statsResults').textContent(),'');
 await page.locator('[data-view="account"]').click();
 await page.locator('#logoutBtn').click();
 // The owner scenario ends suspended. Start the admin scenario with an active trial.
 await page.evaluate(()=>window.testSubscriptionState('trial'));
 await page.locator('#authEmail').fill('admin@example.com');
 await page.locator('#authPassword').fill('test-password-123');
 await page.locator('#authForm button[value="login"]').click();
 await page.locator('#adminBtn').waitFor();
 assert.equal(await page.locator('#businessBtn').isVisible(),false);
 // Role alone cannot open the panel, even if no second factor exists.
 const noFactor=await page.evaluate(async()=>{
   const m=authClient.auth.mfa,level=m.getAuthenticatorAssuranceLevel,from=authClient.from;
   const reads=[];
   try{
     m.getAuthenticatorAssuranceLevel=async()=>({data:{currentLevel:'aal1',nextLevel:'aal1'}});
     authClient.from=function(table){
       if(['barbershops','shop_subscriptions','subscription_payments','admin_shop_events','shop_applications'].includes(table))
         reads.push(table);
       return from.call(this,table);
     };
     await document.querySelector('#adminBtn').onclick();
     return {open:document.querySelector('#adminDialog').open,reads};
   }finally{m.getAuthenticatorAssuranceLevel=level;authClient.from=from;}
 });
 assert.deepEqual(noFactor,{open:false,reads:[]});
 await page.locator('#accountDialog[open] #adminMfaSetup').waitFor();
 async function openAdminWithCode(code){
  const [prompt]=await Promise.all([
   page.waitForEvent('dialog').then(async dialog=>{
    if(code===null)await dialog.dismiss();
    else await dialog.accept(code);
    return dialog.type();
   }),
   page.locator('#adminBtn').click()
  ]);
  assert.equal(prompt,'prompt');
 }
 await openAdminWithCode(null);
 assert.equal(await page.locator('#adminDialog[open]').count(),0);
 assert.equal(await page.locator('#accountDialog[open]').count(),1);
 const [warning]=await Promise.all([
  page.waitForEvent('dialog',dialog=>dialog.type()==='alert').then(async dialog=>{
   await dialog.accept();
   return dialog.message();
  }),
  openAdminWithCode('123456')
 ]);
 assert.equal(warning,'No se pudo verificar el código.');
 assert.equal(await page.locator('#accountDialog[open]').count(),1);
 assert.equal(await page.locator('#adminDialog[open]').count(),0);
 // A completed challenge is insufficient until the SDK reports an elevated session.
 await page.evaluate(()=>{
   const m=authClient.auth.mfa,verify=m.challengeAndVerify;
   m.challengeAndVerify=async()=>({error:null});
   window.restoreChallenge=()=>{m.challengeAndVerify=verify;};
 });
 await openAdminWithCode('654321');
 await page.getByText('No se pudo acceder a FILO ADMIN.').waitFor();
 assert.equal(await page.locator('#adminDialog[open]').count(),0);
 await page.evaluate(()=>window.restoreChallenge());
 await openAdminWithCode('654321');
 await page.locator('#adminDialog[open]').waitFor();
 await page.locator('#adminStatus').getByText('Suscripción consultada',{exact:true}).waitFor();
 await page.locator('#adminPayments').getByText('Sin pagos registrados.',{exact:true}).waitFor();
 await checkPlan('#renewalForm');
 assert.equal(await page.inputValue('#renewCurrency'),'VES');
 assert.equal(await page.inputValue('#renewAmount'),'');
 const adminAction=page.locator('#adminAction');
 async function checkAdminSubscription(status,action){
  await page.locator('#adminDetails').filter({hasText:status}).waitFor();
  assert.deepEqual(await adminAction.locator('option').evaluateAll(options=>options.map(o=>o.value)),[action]);
 }
 await checkAdminSubscription(/^Vigente\b/,'suspend');
 // A dismissed confirmation must leave the subscription and the form intact.
 await page.locator('#adminReason').fill('Operación cancelada');
 const [confirmation]=await Promise.all([
  page.waitForEvent('dialog').then(async dialog=>{
   await dialog.dismiss();
   return dialog.type();
  }),
  page.locator('#adminActionForm button').click()
 ]);
 assert.equal(confirmation,'confirm');
 assert.equal(await page.locator('#adminReason').inputValue(),'Operación cancelada');
 await page.locator('#adminRefresh').click();
 await checkAdminSubscription(/^Vigente\b/,'suspend');
 await page.locator('#adminEvents').getByText('Sin operaciones registradas.').waitFor();
 // A refresh of the same shop preserves a draft. Another shop must start blank.
 assert.equal(await page.inputValue('#adminReason'),'Operación cancelada');
 await page.fill('#renewReference','referencia sin enviar');
 await page.locator('#adminShop').evaluate(el=>el.add(new Option('Otra barbería','other-shop')));
 await page.selectOption('#adminShop','other-shop');
 assert.equal(await page.inputValue('#adminReason'),'');
 assert.equal(await page.inputValue('#renewReference'),'');
 await page.selectOption('#adminShop','test');
 await checkAdminSubscription(/^Vigente\b/,'suspend');
 for(const [action,status,nextAction] of [
  ['suspend',/^Suspendida\b/,'reactivate'],
  ['reactivate',/^Vigente\b/,'suspend']
 ]){
  // Hold each response to ensure the prior success is not shown during the next write.
  await page.evaluate(()=>{
    const rpc=authClient.rpc;
    window.finishShopAction=null;
    authClient.rpc=async function(name,...args){
      if(name==='filo_shop_action'){
        authClient.rpc=rpc;
        await new Promise(resolve=>{window.finishShopAction=resolve;});
      }
      return rpc.call(this,name,...args);
    };
  });
  await adminAction.selectOption(action);
  await page.locator('#adminReason').fill('Prueba automatizada');
  page.once('dialog',d=>d.accept());
  await page.locator('#adminActionForm button').click();
  await page.waitForFunction(()=>!!window.finishShopAction);
  assert.equal(await page.locator('#adminStatus').textContent(),'Registrando la operación…');
  for(const id of ['#adminShop','#renewalForm button','#adminActionForm button','#adminRefresh'])
    assert.equal(await page.locator(id).isDisabled(),true,id);
  await page.evaluate(()=>window.finishShopAction());
  await checkAdminSubscription(status,nextAction);
  await page.locator('#adminStatus').getByText('Operación registrada.',{exact:true}).waitFor();
 }
 const history=page.locator('#adminEvents p');
 assert.equal(await history.count(),2);
 assert.match(await history.nth(0).textContent(),/^Reactivación .*Prueba automatizada/);
 assert.match(await history.nth(1).textContent(),/^Suspensión .*Prueba automatizada/);
 // The receipt may predate registration. The recorded amount stays in VES.
 await page.locator('#renewAmount').fill('100');
 await page.locator('#renewReference').fill('0000123456');
 const renewalButton=page.locator('#renewalForm button');
 const [question]=await Promise.all([
  page.waitForEvent('dialog').then(async dialog=>{
   const message=dialog.message();
   await dialog.dismiss();
   return message;
  }),
  renewalButton.click()
 ]);
 assert.ok(question.includes('Pago Móvil')&&question.includes('referencia 0000123456')&&
   question.includes('VES 100')&&question.includes('US$5')&&
   question.includes('tasa oficial del BCV vigente el día del pago'));
 assert.equal(await page.inputValue('#renewAmount'),'100');
 assert.equal(await page.inputValue('#renewReference'),'0000123456');
 assert.equal(await page.locator('#adminPayments p').count(),0);
 for(const status of ['Renovación registrada.','Referencia ya registrada.']){
  await page.locator('#renewAmount').fill('100');
  await page.locator('#renewReference').fill('0000123456');
  page.once('dialog',d=>d.accept());
  await renewalButton.click();
  await page.locator('#adminStatus').getByText(status,{exact:true}).waitFor();
  await checkAdminSubscription(/^Vigente\b.*Pagado hasta: \d/,'suspend');
  await page.locator('#adminPayments').getByText(/VES 100 · 0000123456/).waitFor();
 }
 await checkAdminOperations(page);
 await page.fill('#adminReason','Borrador al cerrar');
 await page.locator('#adminClose').click();
 assert.equal(await page.locator('#adminPayments').textContent(),'');
 assert.equal(await page.locator('#adminDetails').textContent(),'');
 // Reopen with the verified session. External sign-out must clear the private history.
 await page.locator('[data-view="account"]').click();
 await page.locator('#adminBtn').click();
 await page.locator('#adminPayments').getByText(/0000123456/).waitFor();
 assert.equal(await page.locator('#adminPayments p').count(),1);
 assert.equal(await page.inputValue('#adminReason'),'');
 assert.equal(await page.inputValue('#renewReference'),'');
 await page.evaluate(async()=>{
  const reg=await navigator.serviceWorker.ready;
  await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:new Uint8Array(65)});
 });
 await page.locator('#adminReason').fill('Motivo sin enviar');
 await page.locator('#renewReference').fill('pendiente');
 // Sign-out during the last MFA check must invalidate the pending operation.
 await page.evaluate(()=>{
   const m=authClient.auth.mfa;
   const original=m.getAuthenticatorAssuranceLevel,rpc=authClient.rpc;
   window.adminWrites=0;
   authClient.rpc=function(name,...args){
     if(name==='filo_shop_action'){window.adminWrites++;return Promise.resolve({});}
     return rpc.call(this,name,...args);
   };
   m.getAuthenticatorAssuranceLevel=async()=>{
     const result=await original.call(m);
     await new Promise(resolve=>{window.releaseAdminCheck=resolve;});
     return result;
   };
   window.restoreAdminCheck=()=>{m.getAuthenticatorAssuranceLevel=original;authClient.rpc=rpc;};
 });
 page.once('dialog',d=>d.accept());
 await page.locator('#adminActionForm button').click();
 await page.waitForFunction(()=>!!window.releaseAdminCheck);
 await page.evaluate(()=>{window.testExternalSignOut();window.releaseAdminCheck();});
 await page.waitForFunction(()=>!document.querySelector('#adminActionForm button').disabled);
 assert.equal(await page.evaluate(()=>window.adminWrites),0);
 await page.evaluate(()=>window.restoreAdminCheck());
 await page.waitForFunction(()=>window.testPush.revocations===5);
 for(const id of ['authEmail','adminReason','renewReference']){
  assert.equal(await page.locator('#'+id).inputValue(),'',id);
 }
 assert.equal(await page.locator('#adminDialog[open]').count(),0);
 for(const id of ['adminShop','adminDetails','adminEvents','adminPayments']){
  assert.equal(await page.locator('#'+id).textContent(),'',id);
 }
 await page.locator('[data-view="account"]').click();
 await page.locator('#authForm').waitFor();
 assert.equal(await page.locator('#adminBtn').isVisible(),false);
 assert.equal(await page.locator('#adminMfaSetup').isVisible(),false);
 await checkNotificationPrivacy(page);
 await checkApplicationSession(page);
 await checkAccountPrivacy(page);
 assert.deepEqual(errors,[]);
 await checkNoticeLinks(page);
 assert.deepEqual(errors,[]);
 await checkPwaUpgrade(browser);
 console.log('Browser smoke checks passed: guest profile, signup, recovery, roles, bookings, push permissions and revocation, logout privacy, owner panel, admin MFA, cancellation, suspension, reactivation and duplicate renewal.');
} finally {await browser?.close();server.kill();}
