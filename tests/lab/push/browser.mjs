// No provider, endpoint or subscription from outside the process. Only encrypt locally.
import assert from 'node:assert/strict';
import {createECDH,randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {chromium} from 'playwright';
import {encrypt} from 'web-push';
import ece from 'http_ece';
import {deviceServer} from '../devices.mjs';
import {scope} from '../device-assets.mjs';
import {labNotification} from './delivery.mjs';
import {captureEvents} from './replay.mjs';

function receiver(){
  const privateKey=createECDH('prime256v1');
  const p256dh=privateKey.generateKeys('base64url');
  const authSecret=randomBytes(16).toString('base64url');
  const version='aes128gcm';
  return {
    seal:payload=>encrypt(p256dh,authSecret,JSON.stringify(payload),version).cipherText,
    open:bytes=>ece.decrypt(bytes,{privateKey,authSecret,version}).toString()
  };
}

async function register(context,origin){
  await context.grantPermissions(['notifications'],{origin});
  const page=await context.newPage();
  const session=await context.newCDPSession(page);
  const url=origin+scope;
  let registrationId;
  const errors=[];
  session.on('ServiceWorker.workerRegistrationUpdated',({registrations})=>{
    const reg=registrations.find(r=>r.scopeURL===url&&!r.isDeleted);
    if(reg)registrationId=reg.registrationId;
  });
  session.on('ServiceWorker.workerErrorReported',()=>errors.push('worker error'));
  await session.send('ServiceWorker.enable');
  await page.goto(url);
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller,null,{timeout:10000});
  assert.equal(await page.evaluate(()=>Notification.permission),'granted','Use full Chromium');
  assert.ok(registrationId);
  await page.goto('about:blank');
  const expected=[];
  return {
    ...receiver(),
    async receive(data,payload){
      await session.send('ServiceWorker.deliverPushMessage',{origin,registrationId,data});
      expected.push({...payload,url});
    },
    async verify(){
      await page.goto(url);
      const actual=await page.evaluate(async count=>{
        const reg=await navigator.serviceWorker.ready;
        for(let i=0;i<100;i++){
          const items=await reg.getNotifications();
          if(items.length>=count)return items.map(n=>{
            const item={title:n.title,body:n.body,tag:n.tag,url:n.data.url};
            return item;
          });
          await new Promise(resolve=>setTimeout(resolve,50));
        }
        return [];
      },expected.length);
      assert.deepEqual(errors,[]);
      const byTag=(a,b)=>a.tag.localeCompare(b.tag);
      assert.deepEqual(actual.sort(byTag),expected.sort(byTag));
      // Exercise the application's dismissal against a real worker registration.
      await page.evaluate(()=>dismissDeviceNotices());
      await page.waitForFunction(async()=>{
        const reg=await navigator.serviceWorker.ready;
        return (await reg.getNotifications()).length===0;
      },null,{timeout:5000});
    }
  };
}

export async function checkPushBrowser({sdk,compose}){
  const events=captureEvents(compose);
  const servers=[];
  let context;
  try{
    // Separate origins keep notification permissions, storage and worker scope independent.
    const origins=[];
    for(const port of [3448,3449]){
      const origin='http://127.0.0.1:'+port;
      const server=deviceServer({sdk,origin,relay:()=>({status:200,headers:{},body:'[]'})});
      servers.push(server);
      server.listen(port,'127.0.0.1');
      await once(server,'listening');
      origins.push(origin);
    }
    context=await chromium.launchPersistentContext('',{
      headless:true,executablePath:process.env.FILO_CHROMIUM||'/usr/bin/chromium'
    });
    await context.route('**/*',route=>origins.includes(new URL(route.request().url()).origin)
      ?route.continue():route.abort());
    const customer=await register(context,origins[0]);
    const owner=await register(context,origins[1]);
    for(const [role,kind] of events){
      const target=role==='customer'?customer:owner;
      const other=target===customer?owner:customer;
      // The notification shown on a locked device contains no role, service, date or ID.
      const payload={title:'FILO Lab',body:'Tienes una actualización. Abre FILO Lab para verla.',
        tag:randomBytes(12).toString('hex')};
      const bytes=target.seal(payload);
      assert.throws(()=>other.open(bytes),'Wrong recipient decrypted '+kind);
      const data=target.open(bytes);
      assert.deepEqual(JSON.parse(data),payload);
      await target.receive(data,payload);
    }
    // Two deliberate sends must coexist even when the first is still on the lock screen.
    for(let i=0;i<2;i++){
      const payload=labNotification();
      await customer.receive(customer.open(customer.seal(payload)),payload);
    }
    const testTag=randomBytes(12).toString('hex');
    const unexpected={title:'Private test name',body:'Test service, 10:15',tag:testTag};
    await customer.receive(customer.open(customer.seal(unexpected)),{
      title:'FILO Lab',body:'Tienes una nueva notificación.',tag:testTag
    });
    // Dismissing customer notices must leave all owner notices intact.
    await customer.verify();
    await owner.verify();
    console.log('Six local events, two lab alerts, private preview fallback and scoped dismissal passed in Chromium');
  }finally{
    for(const server of servers){server.close();server.closeAllConnections();}
    await context?.close();
  }
}
