import assert from 'node:assert/strict';
import {createECDH,randomBytes,randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {deviceServer} from '../devices.mjs';
import {pushQueue} from './queue.mjs';

const origin='https://devices.example';
const point=()=>createECDH('prime256v1').generateKeys('base64url');
const subscription={endpoint:'https://web.push.apple.com/fixture',
  keys:{p256dh:point(),auth:randomBytes(16).toString('base64url')}};
const appointment=randomUUID();
const jobs=new Set();
const sent=[],reads=[];
let now=0,allowed=true,conflict=false;
const clock={
  now:()=>now,
  setTimeout(fn,ms){const task={fn,due:now+ms};jobs.add(task);return task;},
  clearTimeout(task){jobs.delete(task);}
};
async function advance(ms){
  now+=ms;
  for(const task of jobs)if(task.due<=now){jobs.delete(task);await task.fn();}
}
const push=pushQueue({publicKey:point(),send:async sub=>sent.push(sub)},clock);
const server=deviceServer({origin,push,sdk:'/* fixture */',relay:({path,headers})=>{
  if(path==='user')return {status:200,body:JSON.stringify({email:'alice@filo.example'})};
  if(path==='logout?scope=local')return {status:204,headers:{}};
  if(path.startsWith('bookings'))return {status:conflict?409:200,body:JSON.stringify([{id:appointment}]),headers:{}};
  if(path.startsWith('notifications?')){
    reads.push([path,headers.authorization]);
    if(!allowed)throw Error('simulated lookup failure');
    return {status:200,body:JSON.stringify([{id:randomUUID()}])};
  }
  throw Error('Unexpected route');
}});
server.listen(0,'127.0.0.1');
try{
  await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port+'/filo-lab/';
  const call=(path,token='a',method='POST',body={})=>fetch(base+path,{method,
    headers:{origin,'x-filo-lab':'device','x-filo-user':'Bearer '+token},body:JSON.stringify(body)});
  const arm=()=>call('remote/watch','a','POST',subscription);
  const state=async()=> (await (await call('remote/state')).json()).state;
  const book=(token='a')=>call('rest/v1/bookings',token);
  assert.equal((await arm()).status,202);
  assert.equal(await state(),'watching');
  const busy=await arm();
  assert.equal(busy.status,429);
  assert.deepEqual(await busy.json(),{state:'busy'});
  await book('b');
  conflict=true;
  assert.equal((await book()).status,409);
  conflict=false;
  assert.equal(await state(),'watching');
  assert.deepEqual(reads,[]);
  await book();
  await book();
  assert.equal(await state(),'pending');
  await advance(29999);
  assert.deepEqual(sent,[]);
  await advance(1);
  assert.deepEqual(sent,[subscription]);
  assert.equal(await state(),'accepted');
  await arm();
  await call('rest/v1/bookings?id=eq.'+appointment,'a','PATCH',{status:'cancelled'});
  await advance(30000);
  assert.deepEqual(sent,[subscription,subscription]);
  assert.deepEqual(reads,['confirmed','cancelled'].map(kind=>[
    'notifications?select=id&booking_id=eq.'+appointment+'&kind=eq.'+kind+'&limit=1','Bearer a']));
  await arm();
  allowed=false;
  const response=await book();
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),[{id:appointment}]);
  assert.equal(await state(),'unverified');
  allowed=true;
  await arm();
  await advance(180000);
  assert.equal(await state(),'elapsed');
  await book();
  await arm();
  await call('remote/cancel');
  await book();
  assert.equal(await state(),'cancelled');
  await arm();
  await call('auth/v1/logout?scope=local');
  await book();
  await advance(180000);
  assert.equal(await state(),'cancelled');
  const exhausted=await arm();
  assert.equal(exhausted.status,429);
  assert.deepEqual(await exhausted.json(),{state:'exhausted'});
  assert.deepEqual(await (await call('remote/state')).json(),{state:'cancelled',exhausted:true});
  assert.deepEqual(await (await call('remote/state','b')).json(),{state:'idle',exhausted:true});
  assert.equal((await book('b')).status,200);
  assert.equal(sent.length,2);
  assert.equal(jobs.size,0);
  console.log('One-shot booking consent, privacy, conflict, expiry and logout checks passed');
}finally{
  server.close();server.closeAllConnections();
}
