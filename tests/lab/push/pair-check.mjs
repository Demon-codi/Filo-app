import assert from 'node:assert/strict';
import {createECDH,randomBytes,randomUUID} from 'node:crypto';
import {pairRoutes} from './pair.mjs';
import {pushQueue} from './queue.mjs';

const notice={booking:randomUUID(),kind:'confirmed',id:randomUUID()};
const device=randomUUID();
const row={booking:notice.booking,kind:notice.kind,notice:notice.id,device,valid:true};
for(const rows of [[],[row,row],[{...row,valid:false}],[{...row,device:randomUUID()}],
  [{...row,booking:randomUUID()}],[{...row,notice:randomUUID()}],[{...row,kind:'cancelled'}]]){
  assert.equal(pairRoutes({compose:()=>rows}).matches(device,notice),false);
}
const timers=new Set(),sent=[],writes=[];
const clock={now:()=>0,setTimeout(fn){timers.add(fn);return fn;},clearTimeout(fn){timers.delete(fn);}};
const pair=pairRoutes({
  relay:request=>{
    writes.push(request);
    return {status:201,body:JSON.stringify([{id:writes.length===1?device:randomUUID()}])};
  },
  compose:()=>[row]
});
const queue=pushQueue({pair,send:async sub=>sent.push(sub)},clock);
const makeSub=()=>JSON.stringify({
  endpoint:'https://web.push.apple.com/'+randomUUID(),
  keys:{p256dh:createECDH('prime256v1').generateKeys('base64url'),auth:randomBytes(16).toString('base64url')}
});
const a=makeSub(),b=makeSub();
assert.equal(queue.request('schedule','one',a)[0],403);
assert.equal(queue.request('watch','one',a)[0],202);
assert.equal(queue.request('watch','two',a)[0],429);
assert.equal(queue.request('watch','two',b)[0],202);
assert.equal(queue.request('watch','other',makeSub())[0],429);
assert.equal(writes.length,2);
for(const [index,request] of writes.entries()){
  const body=JSON.parse(Buffer.from(request.body,'base64'));
  assert.equal(request.headers.authorization,['one','two'][index]);
  assert.equal(request.path,'push_subscriptions?select=id');
  assert.match(body.endpoint,/^https:\/\/fcm\.googleapis\.com\/filo-lab\/[a-f0-9-]{36}$/);
  assert.deepEqual(body,{endpoint:body.endpoint,p256dh:'a'.repeat(87),auth_key:'b'.repeat(22)});
}
queue.booking('two',notice);
assert.equal(queue.request('state','two')[1].state,'unverified');
assert.equal(queue.request('watch','two',b)[0],202);
queue.booking('one',notice);
queue.booking('two',notice);
assert.equal(queue.request('state','two')[1].state,'limited');
assert.equal(timers.size,1);
for(const send of timers)await send();
assert.deepEqual(sent,[JSON.parse(a)]);
queue.close();
console.log('Paired device isolation, synthetic registration, route rejection and shared send limit passed');
