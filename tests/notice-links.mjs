import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

export async function checkNoticeLinks(page){
 const id='70c7a53d-7287-4236-9578-5db97a2045ea';
 const tag='filo-'+createHash('sha256').update(id).digest('hex');
 const base=new URL('/',page.url()).href;
 await page.addInitScript(({id,tag})=>{
  const owner=location.search==='?owner';
  const uid=owner?'owner-test':'customer-test';
  const b={id:'b',barbershop_id:'s',customer_id:'customer-test',appointment_at:new Date().toISOString(),
   status:'confirmed',barbershops:{id:'s',owner_id:'owner-test',name:'Local privado'},services:{name:'Corte'},barbers:{name:'Barbero'}};
  const n={id,recipient_id:uid,booking_id:b.id,bookings:b,kind:owner?'new_booking':'confirmed'};
  window.noticeLab={email:owner?'owner@example.com':'test@example.com',b,n,reads:0,click(click){
   const sw=navigator.serviceWorker;
   sw.controller=new MessageChannel().port1;
   sw.dispatchEvent(new MessageEvent('message',{origin:location.origin,source:sw.controller,data:{type:'filo:open-notice',tag,click}}));
  },query(){
   const where={};
   return {select(){return this;},eq(k,v){where[k]=v;return this;},order(){return this;},is(){return {count:1};},
    range(){noticeLab.reads++;return {data:where.recipient_id===uid?[{id}]:[]};},
    async single(){
     if(window.noticeLab.delay)await new Promise(resolve=>window.noticeLab.release=resolve);
     return {data:where.id===id&&where.recipient_id===uid?n:null};
    }};
  }};
 },{id,tag});
 await page.goto(base+'?early');
 const click='71111111-2222-4333-8444-555555555555';
 await page.evaluate(click=>noticeLab.click(click),click);
 assert.equal(await page.evaluate(()=>noticeLab.reads),0);
 await page.evaluate(()=>noticeLab.restore());
 const body=page.locator('#messageDialog[open] #messageBody');
 await body.filter({hasText:'Local privado'}).waitFor({timeout:4500});
 await page.evaluate(({click,tag})=>{
  noticeLab.click(click);
  location.hash='aviso='+tag+'&click='+click;
 },{click,tag});
 await page.waitForFunction(()=>!location.hash);
 assert.equal(await page.evaluate(()=>noticeLab.reads),1);
 await page.evaluate(tag=>{
  noticeLab.n.kind='cancelled';noticeLab.b.status='cancelled';
  location.hash='aviso='+tag;
 },tag);
 await body.filter({hasText:'Cancelada'}).waitFor({timeout:4500});
 for(const query of ['?owner','?client']){
  await page.goto(base+query+'#aviso='+tag);
  const detail=page.locator('#messageDialog[open] #messageBody');
  await detail.filter({hasText:'Local privado'}).waitFor({timeout:4500});
  assert.equal(page.url(),base+query);
  if(query==='?client'){
   await page.evaluate(()=>{noticeLab.n.kind='appointment_reminder';noticeLab.click();});
   await detail.filter({hasText:'Confirmada'}).waitFor();
  }
  await page.evaluate(()=>{noticeLab.n.kind='cancelled';noticeLab.b.status='cancelled';noticeLab.click();});
  await detail.filter({hasText:'Cancelada'}).waitFor();
  await page.evaluate(()=>{noticeLab.n.recipient_id='another';noticeLab.click();});
  await detail.filter({hasText:'No se pudo'}).waitFor();
  await page.evaluate(()=>{
   const {n,b}=noticeLab;
   n.recipient_id=location.search==='?owner'?'owner-test':'customer-test';
   b.customer_id='other';b.barbershops.owner_id='other';noticeLab.click();
  });
  await detail.filter({hasText:'No se pudo'}).waitFor();
  assert.doesNotMatch(await detail.innerText(),/Local privado/);
  await page.evaluate(()=>{
   noticeLab.b.customer_id='customer-test';noticeLab.b.barbershops.owner_id='owner-test';
   noticeLab.delay=true;noticeLab.click();
  });
  await page.waitForFunction(()=>!!noticeLab.release);
  await page.evaluate(()=>{testExternalSignOut();noticeLab.release();});
  assert.equal(await page.locator('#messageBody').textContent(),'');
  await page.evaluate(()=>noticeLab.click());
  await detail.filter({hasText:'Inicia sesión'}).waitFor();
 }
 console.log('Notice links: cold start, clicks, recipient, ownership, sign-out and stale response passed');
}
