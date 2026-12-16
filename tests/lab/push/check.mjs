import assert from 'node:assert/strict';
import {createECDH,randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {deviceServer} from '../devices.mjs';
import {pushQueue} from './queue.mjs';

// Entirely local. Deterministic time and a fake provider. Never issue a network push.
const point=()=>createECDH('prime256v1').generateKeys('base64url');
const publicKey=point(),keys={p256dh:point(),auth:randomBytes(16).toString('base64url')};
const apple='https://web.push.apple.com/fixture';
const google='https://fcm.googleapis.com/fcm/send/fixture';
let now=0,fail=false;
const tasks=new Set(),sent=[];
const clock={
  now:()=>now,
  setTimeout(fn,delay){const task={fn,due:now+delay};tasks.add(task);return task;},
  clearTimeout(task){tasks.delete(task);}
};
async function tick(ms){
  now+=ms;
  for(const task of tasks)if(now>=task.due){tasks.delete(task);await task.fn();}
}
const push=pushQueue({publicKey,send:async sub=>{
  sent.push(sub);
  if(fail)throw Object.assign(Error('private provider detail'),{statusCode:410});
}},clock);
const origin='https://devices.example';
const server=deviceServer({sdk:'/* test */',origin,push,relay:req=>{
  if(req.path==='user'&&['Bearer a','Bearer b'].includes(req.headers.authorization)){
    return {status:200,body:JSON.stringify({email:'alice@filo.example'})};
  }
  if(req.path==='logout?scope=local')return {status:204,headers:{}};
  return {status:401};
}});
server.listen(0,'127.0.0.1');
try{
  await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port+'/filo-lab/';
  const post=(path,token,body)=>fetch(base+path,{method:'POST',redirect:'error',
    headers:{origin,'x-filo-lab':'device','x-filo-user':'Bearer '+token},body:JSON.stringify(body)});
  const schedule=(endpoint,token='a',k=keys)=>post('remote/schedule',token,{endpoint,keys:k});
  const state=async(token='a')=>(await (await post('remote/state',token)).json()).state;
  assert.ok((await (await fetch(base)).text()).includes('id="remoteStart"'));
  assert.equal((await schedule(apple,'unknown')).status,403);
  assert.equal((await schedule('https://outside.example/fixture')).status,400);
  assert.equal((await schedule(apple,'a',{...keys,p256dh:'x'})).status,400);
  assert.equal((await schedule(apple)).status,202);
  assert.equal(await state('b'),'idle');
  assert.equal((await schedule(apple)).status,429);
  await tick(29999);
  assert.equal(sent.length,0);
  await tick(1);
  assert.equal(await state(),'accepted');
  assert.deepEqual(sent,[{endpoint:apple,keys}]);
  assert.equal((await schedule(google)).status,202);
  await post('remote/cancel','a');
  await tick(30000);
  assert.equal(await state(),'cancelled');
  assert.equal((await schedule(google)).status,202);
  await post('auth/v1/logout?scope=local','a');
  await tick(30000);
  assert.equal(await state(),'cancelled');
  assert.equal(sent.length,1);
  fail=true;
  assert.equal((await schedule(google)).status,202);
  await tick(30000);
  assert.equal(await state(),'expired');
  await tick(30000);
  assert.equal(sent.length,2);
  assert.equal((await schedule(apple)).status,202);
  push.close();
  await tick(30000);
  assert.equal(sent.length,2);
  console.log('Private push scheduling, session isolation, cancellation, logout and expiration passed');
}finally{
  server.close();
  server.closeAllConnections();
}

// Expose only a bounded outcome, even when the transport puts secrets in the error.
for(const [details,expected] of [
  [{statusCode:400},'rejected'],[{statusCode:413},'tooLarge'],[{statusCode:403},'denied'],[{statusCode:410},'expired'],
  [{statusCode:429},'limited'],[{statusCode:503},'unavailable'],[{code:'ECONNRESET'},'transport'],
  [{message:'Socket timeout'},'timeout'],[{code:'UNABLE_TO_VERIFY_LEAF_SIGNATURE'},'tls'],
  [{uncertain:true},'uncertain'],[{code:'private detail'},'failed']
]){
  let calls=0;
  const events=[];
  const queue=pushQueue({publicKey,report:(...args)=>events.push(args),send:async()=>{
    calls++;
    throw {...details,body:'private detail',endpoint:apple,headers:keys};
  }},clock);
  queue.request('schedule','a',JSON.stringify({endpoint:apple,keys}));
  await tick(30000);
  await tick(60000);
  assert.equal(calls,1);
  assert.deepEqual(events,[['pending'],[expected]]);
  assert.deepEqual(queue.request('state','a'),[200,{state:expected}]);
  assert.deepEqual(queue.request('state','b'),[200,{state:'idle'}]);
  queue.close();
}

// Chrome subscriptions can use either Google route. No provider receives a request.
for(const route of ['fcm','wp']){
  const device={endpoint:'https://fcm.googleapis.com/'+route+'/send/synthetic:id_A-B',keys};
  const deliveries=[];
  const tag='filo-lab-'+randomBytes(16).toString('hex');
  const queue=pushQueue({publicKey,send:async sub=>{
    deliveries.push(sub);
    return {tag,statusCode:201};
  }},clock);
  const arm=()=>queue.request('watch','phone',JSON.stringify(device));
  try{
    assert.equal(arm()[0],202);
    queue.booking('other',true);
    assert.equal(queue.watching('phone'),true);
    queue.booking('phone',true);
    queue.booking('phone',true);
    await tick(30000);
    assert.deepEqual(deliveries,[device]);
    assert.deepEqual(queue.request('state','phone'),[200,{state:'accepted',tag}]);
    assert.deepEqual(queue.request('state','other'),[200,{state:'idle'}]);
    queue.request('cancel','phone');
    assert.deepEqual(queue.request('state','phone'),[200,{state:'accepted'}]);
    assert.equal(arm()[0],202);
    queue.booking('phone',true);
    queue.cancel('phone');
    await tick(30000);
    assert.deepEqual(deliveries,[device]);
    assert.deepEqual(queue.request('state','phone'),[200,{state:'cancelled'}]);
  }finally{queue.close();}
}
console.log('Both synthetic Google routes passed booking, session isolation and cancellation checks');
