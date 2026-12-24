import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

const sample='Prueba-sintética-64';
const digest=createHash('sha1').update(sample).digest('hex').toUpperCase();

// No real range requests, even when a test fails.
export async function mockPasswordScreen(page){
 await page.addInitScript(suffix=>{
  const previous=window.fetch;
  const filler=Array.from({length:800},(_,i)=>i.toString(16).toUpperCase().padStart(35,'0')+':1').join('\r\n');
  const probe=window.rangeProbe={mode:'clean',requests:[]};
  window.fetch=async function(url,opts){
   if(!String(url).startsWith('https://api.pwnedpasswords.com/'))return previous.apply(this,arguments);
   probe.requests.push([url,opts.credentials,opts.cache,opts.redirect,opts.referrerPolicy,
     opts.headers,opts.body,opts.method||'GET']);
   if(probe.mode==='pending')await new Promise(resolve=>{probe.release=resolve;});
   if(probe.mode==='offline')throw Error('offline');
   if(probe.mode==='invalid')return new Response('<html>error</html>');
   if(probe.mode==='limited')return new Response('',{status:429});
   return new Response(filler+'\r\n'+suffix+(probe.mode==='match'?':4':':0'));
  };
 },digest.slice(5));
}

export async function checkPasswordScreen(page,recovery=false){
 const password=page.locator(recovery?'#newPassword':'#authPassword');
 const status=page.locator(recovery?'#recoveryStatus':'#accountStatus');
 const submit=page.locator(recovery?'#recoveryForm button[type=submit]':'#authForm button[value=signup]');
 await page.evaluate(recovery=>{
  const auth=authClient.auth,method=recovery?'updateUser':'signUp',original=auth[method];
  const probe=window.rangeProbe;
  probe.writes=0;
  probe.restore=()=>{auth[method]=original;probe.mode='clean';};
  auth[method]=async()=>{probe.writes++;return {error:{code:'weak_password'}};};
 },recovery);
 try{
  for(const mode of ['match','offline','limited','invalid','pending','clean']){
   await page.evaluate(mode=>window.rangeProbe.mode=mode,mode);
   await password.fill(sample);
   await submit.click();
   if(mode==='pending'){
    await page.waitForFunction(()=>!!window.rangeProbe.release);
    if(recovery)await page.locator('#recoveryDialog').evaluate(d=>d.close());
    else await page.fill('#authEmail','second@example.com');
    await page.evaluate(()=>window.rangeProbe.release());
    if(recovery){
     await page.waitForFunction(()=>!recoveryRequest);
     break;
    }
    await status.filter({hasText:'Los datos cambiaron'}).waitFor();
    await page.fill('#authEmail','new@example.com');
   }else{
    const expected=mode==='match'?'filtraciones conocidas':mode==='clean'?'Elige otra contraseña':'No se pudo comprobar';
    await status.filter({hasText:expected}).waitFor();
   }
   assert.equal(await password.inputValue(),'');
   assert.equal(await page.evaluate(()=>window.rangeProbe.writes),mode==='clean'?1:0);
   assert.deepEqual(await page.evaluate(()=>window.rangeProbe.requests.at(-1)),[
    'https://api.pwnedpasswords.com/range/'+digest.slice(0,5),'omit','no-store','error','no-referrer',
    {'Add-Padding':'true'},undefined,'GET']);
  }
  if(recovery)assert.equal(await page.evaluate(()=>window.rangeProbe.writes),0);
 }finally{await page.evaluate(()=>window.rangeProbe.restore());}
}
