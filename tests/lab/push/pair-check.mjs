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
let now=0;
const clock={now:()=>now,setTimeout(fn){timers.add(fn);return fn;},clearTimeout(fn){timers.delete(fn);}};
const pair=pairRoutes({
  relay:request=>{
    if(request.method==='GET'){
      assert.equal(request.path,'push_subscriptions?select=id&limit=2');
      const token=request.headers.authorization;
      if(token==='failed')return {status:503,body:''};
      const rows=['renewed','again'].includes(token)?[{id:device}]:token==='ambiguous'?[{id:device},{id:randomUUID()}]:[];
      return {status:200,body:JSON.stringify(rows)};
    }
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
assert.equal(queue.request('watch','renewed',a)[0],429);
assert.equal(queue.watching('one'),true);
queue.booking('one',notice);
queue.booking('two',notice);
assert.equal(queue.request('state','two')[1].state,'limited');
assert.equal(timers.size,1);
for(const send of timers){timers.delete(send);await send();}
assert.deepEqual(sent,[JSON.parse(a)]);
// A fresh login after a completed delivery must not get stuck behind A's old session.
assert.equal(queue.request('watch','renewed',a)[1].state,'busy');
now=30000;
for(const token of ['other','ambiguous']){
  assert.deepEqual(queue.request('watch',token,a),[429,{state:'occupied'}]);
}
assert.deepEqual(queue.request('watch','failed',a),[503,{state:'unverified'}]);
assert.deepEqual(queue.request('watch','renewed',b),[429,{state:'occupied'}]);
const renewed=makeSub();
assert.equal(queue.request('watch','renewed',renewed)[0],202);
assert.equal(queue.request('state','one')[1].state,'idle');
queue.cancel('one');
assert.equal(writes.length,2);
assert.equal(queue.watching('renewed'),true);
assert.equal(queue.request('state','two')[1].state,'limited');
queue.booking('renewed',notice);
assert.equal(queue.request('state','renewed')[1].state,'pending');
now+=30000;
assert.deepEqual(queue.request('watch','again',renewed),[429,{state:'occupied'}]);
for(const send of timers){timers.delete(send);await send();}
assert.deepEqual(sent,[JSON.parse(a),JSON.parse(renewed)]);
assert.equal(queue.request('watch','again',renewed)[0],202);
assert.equal(queue.request('watch','two',b)[0],202);
assert.equal(queue.request('state','again')[1].exhausted,true);
assert.deepEqual(queue.request('watch','other',a),[429,{state:'exhausted'}]);
queue.close();
console.log('Paired device isolation, synthetic registration, route rejection and shared send limit passed');
