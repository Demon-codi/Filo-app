import { chromium, webkit } from 'playwright';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
const server=spawn('python3',['-m','http.server','8765','--bind','127.0.0.1'],{stdio:'ignore'});
let browser;
try {
 for(let i=0;i<50;i++){try{if((await fetch('http://127.0.0.1:8765/')).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await (process.env.FILO_BROWSER==='webkit'?webkit:chromium).launch();
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
 const url=new URL(route.request().url());
 if(url.hostname==='127.0.0.1')return route.continue();
 if(url.hostname==='cdn.jsdelivr.net')return route.fulfill({contentType:'application/javascript',body:`let user=null,booking=null,rejectNextBooking=true,role='customer',subscriptionState='trial',assurance='aal2';window.testAssurance=value=>assurance=value;window.testSubscriptionState=value=>subscriptionState=value;const slot=new Date(Date.now()+86400000).toISOString();const shop={id:'test',name:'Barbería Ávila',address:'Centro',city:'Maturín',description:'Prueba',services:[{name:'Degradado',active:true}]};window.supabase={createClient:()=>({auth:{mfa:{getAuthenticatorAssuranceLevel:async()=>({data:{currentLevel:assurance,nextLevel:'aal2'},error:null}),listFactors:async()=>({data:{totp:[{id:'test-factor',status:'verified'}]},error:null}),challengeAndVerify:async()=>({error:{message:'Invalid code'}})},getUser:async()=>({data:{user}}),onAuthStateChange:()=>({}),signInWithPassword:async(credentials)=>({data:{session:{user:user={id:(role=credentials.email.startsWith('admin')?'admin':credentials.email.startsWith('owner')?'owner':'customer')+'-test',email:credentials.email}}},error:null}),signOut:async()=>{user=null;return {error:null}}},rpc:async(name,args)=>{if(name==='filo_shop_action'){if(role!=='admin'||assurance!=='aal2'||args.p_shop!=='test'||!args.p_reason)throw Error('Invalid admin action');subscriptionState=args.p_action==='suspend'?'suspended':'trial';}if(name==='filo_record_renewal'){if(role!=='admin'||assurance!=='aal2'||args.p_currency!=='VES'||Number(args.p_amount)!==100||args.p_reference!=='test-renewal')throw Error('Invalid renewal');subscriptionState='paid';}return {data:name==='filo_available_slots'?[{slot}]:[],error:null}},from:(table)=>{let updating=false;const q={select(){return this},eq(){return this},order(){return this},limit(){return this},gte(){return this},gt(){return this},lt(){return this},range(){return this},maybeSingle(){return Promise.resolve({data:table==='shop_subscriptions'?{trial_started_at:new Date().toISOString(),trial_ends_at:new Date(Date.now()+(subscriptionState==='expired'?-1:30)*86400000).toISOString(),paid_until:subscriptionState==='paid'?new Date(Date.now()+60*86400000).toISOString():null,suspended:subscriptionState==='suspended'}:null,error:null})},in(){return this},insert(value){if(table==='bookings'){if(value.payment_method!=='at_shop')throw Error('Wrong payment method');if(rejectNextBooking){rejectNextBooking=false;return Promise.resolve({error:{code:'23P01'}});}booking={id:'booking-test',appointment_at:value.appointment_at,status:'confirmed',price:7,barbershops:{name:shop.name},services:{name:'Degradado'},barbers:{name:'Barbero prueba'}};}return Promise.resolve({error:null})},update(value){updating=true;booking.status=value.status;return this},is(){return this},single(){return Promise.resolve({data:table==='barbershops'?{...shop,active:true}:{role},error:null})},then(resolve){return Promise.resolve({data:table==='barbershops'?[shop]:table==='services'?[{id:'service-test',name:'Degradado',price:7,duration_minutes:40}]:table==='barbers'?[{id:'barber-test',name:'Barbero prueba',active:true}]:table==='bookings'&&booking?[booking]:[],count:0,error:null}).then(resolve)}};return q}})};`});
 return route.abort();
 });
 await page.goto('http://127.0.0.1:8765/');
 await page.locator('.shop-card').waitFor();
 assert.equal(await page.locator('.shop-card').count(),1);
 await page.getByRole('button',{name:'Ver perfil'}).click();
 await page.locator('#shopProfileContent').getByText('Degradado · $7.00 · 40 min').waitFor();
 await page.locator('#shopProfileContent').getByText('Barbero prueba').waitFor();
 await page.locator('#shopProfileBook').click();
 await page.locator('#accountDialog[open]').waitFor();
 assert.equal(await page.locator('#bookingDialog[open]').count(),0);
 await page.locator('#accountClose').click();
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
 await page.locator('#authEmail').fill('test@example.com');
 await page.locator('#authPassword').fill('short-pass1');
 await page.locator('#authForm button[value="signup"]').click();
 await page.getByText('Crea una contraseña de al menos 12 caracteres.').waitFor();
 assert.equal(await page.locator('#authPassword').inputValue(),'');
 assert.equal(await page.locator('#logoutBtn').isVisible(),false);
 await page.locator('#authPassword').fill('test-password-123');
 await page.locator('#authForm button[value="login"]').click();
 await page.locator('#logoutBtn').waitFor();
 await page.locator('#applyShopBtn').waitFor();
 assert.equal(await page.locator('#businessBtn').isVisible(),false);
 assert.equal(await page.locator('#adminBtn').isVisible(),false);
 await page.locator('#accountClose').click();
 await page.locator('[data-view="bookings"]').click();
 await page.getByText('Todavía no tienes citas.').waitFor();
 await page.locator('#messageClose').click();
 await page.locator('[data-view="favorites"]').click();
 await page.getByText('Todavía no tienes favoritas.').waitFor();
 await page.locator('#messageClose').click();
 await page.locator('#serviceSearch').fill('');
 await page.locator('.shop-card .primary-button').click();
 await page.locator('#bookingDialog[open]').waitFor();
 const bookingDate=page.locator('#dateInput');
 assert.match(await bookingDate.inputValue(),/^\d{4}-\d{2}-\d{2}$/);
 assert.equal(await bookingDate.getAttribute('min'),await bookingDate.inputValue());
 await page.locator('#timeSelect option').nth(1).waitFor({state:'attached'});
 await page.locator('#timeSelect').selectOption({index:1});
 await page.locator('#bookingForm button[type="submit"]').click();
 await page.getByText('Ese turno acaba de ocuparse. Elige otro.').waitFor();
 await page.locator('#timeSelect option').nth(1).waitFor({state:'attached'});
 await page.locator('#timeSelect').selectOption({index:1});
 await page.locator('#bookingForm button[type="submit"]').click();
 await page.getByText('Tu cita está confirmada. Pagarás en la barbería.').waitFor();
 await page.locator('#messageClose').click();
 await page.locator('[data-view="bookings"]').click();
 await page.getByRole('button',{name:'Cancelar cita'}).waitFor();
 page.once('dialog',d=>d.accept());
 await page.getByRole('button',{name:'Cancelar cita'}).click();
 await page.getByText('Cancelada',{exact:true}).waitFor();
 await page.locator('#messageClose').click();
 await page.locator('[data-view="account"]').click();
 await page.locator('#logoutBtn').click();
 await page.locator('#authForm').waitFor();
 assert.equal(await page.locator('#messageBody').textContent(),'');
 await page.locator('#accountClose').click();
 await page.locator('[data-view="bookings"]').click();
 await page.locator('#accountDialog[open]').waitFor();
 assert.equal(await page.locator('#messageDialog[open]').count(),0);
 await page.locator('#accountClose').click();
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
 await page.locator('#businessDialog summary').filter({hasText:'Barberos y servicios'}).click();
 await page.locator('#ownerBarbers').getByText('Barbero prueba · Activo').waitFor();
 await page.locator('#ownerServices').getByText(/Degradado/).waitFor();
 await page.locator('#businessDialog summary').filter({hasText:'Estadísticas del negocio'}).click();
 await page.locator('#statsResults').getByText('Total de citas:',{exact:true}).waitFor();
 await page.locator('#businessDialog summary').filter({hasText:'Mi suscripción'}).click();
 await page.locator('#subscriptionStatus').getByText('Prueba gratuita',{exact:true}).waitFor();
 await page.locator('#subscriptionDetails').getByText('Días restantes:',{exact:true}).waitFor();
 await page.locator('#subscriptionDetails').getByText('Sin renovación registrada',{exact:false}).waitFor();
 for(const [state,label] of [['paid','Suscripción vigente'],['expired','Vencida'],['suspended','Suspendida']]){
 await page.evaluate(value=>window.testSubscriptionState(value),state);
 await page.locator('#subscriptionRefresh').click();
 await page.locator('#subscriptionStatus').getByText(label,{exact:true}).waitFor();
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
 await page.evaluate(()=>window.testAssurance('aal1'));
 page.once('dialog',d=>d.dismiss());
 await page.locator('#adminBtn').click();
 await page.waitForFunction(()=>!document.querySelector('#adminDialog').open);
 assert.equal(await page.locator('#accountDialog[open]').count(),1);
 const prompts=[];
 const rejectCode=async d=>{prompts.push(d.type());if(d.type()==='prompt')await d.accept('123456');else await d.accept();};
 page.on('dialog',rejectCode);
 await page.locator('#adminBtn').click();
 await page.waitForFunction(()=>document.querySelector('#accountDialog').open);
 await page.waitForFunction(()=>!document.querySelector('#adminDialog').open);
 for(let i=0;i<50&&prompts.length<2;i++)await page.waitForTimeout(100);
 page.off('dialog',rejectCode);
 assert.deepEqual(prompts,['prompt','alert']);
 assert.equal(await page.locator('#adminDialog[open]').count(),0);
 await page.evaluate(()=>window.testAssurance('aal2'));
 await page.locator('#adminBtn').click();
 await page.locator('#adminDialog[open]').waitFor();
 await page.locator('#adminStatus').getByText('Suscripción consultada',{exact:true}).waitFor();
 await page.locator('#adminPayments').getByText('Sin pagos registrados.',{exact:true}).waitFor();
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
 for(const [action,status,nextAction] of [
  ['suspend',/^Suspendida\b/,'reactivate'],
  ['reactivate',/^Vigente\b/,'suspend']
 ]){
  await adminAction.selectOption(action);
  await page.locator('#adminReason').fill('Prueba automatizada');
  page.once('dialog',d=>d.accept());
  await page.locator('#adminActionForm button').click();
  await checkAdminSubscription(status,nextAction);
  await page.locator('#adminStatus').getByText('Operación registrada.',{exact:true}).waitFor();
 }
 await page.locator('#renewAmount').fill('100');
 await page.locator('#renewReference').fill('test-renewal');
 page.once('dialog',d=>d.accept());
 await page.locator('#renewalForm button').click();
 await page.locator('#adminStatus').getByText('Renovación registrada.',{exact:true}).waitFor();
 await checkAdminSubscription(/^Vigente\b.*Pagado hasta: \d/,'suspend');
 await page.locator('#adminClose').click();
 assert.equal(await page.locator('#adminPayments').textContent(),'');
 assert.equal(await page.locator('#adminDetails').textContent(),'');
 assert.deepEqual(errors,[]);
 console.log('Browser smoke checks passed: guest profile, signup validation, roles, bookings, logout privacy, owner panel, admin MFA, cancellation, suspension, reactivation and renewal.');
} finally {await browser?.close();server.kill();}
