// Optional local cryptographic check. Replace HTTPS before loading the sender.
import https from 'node:https';
import {EventEmitter} from 'node:events';
import {createECDH,createPublicKey,randomBytes,verify} from 'node:crypto';
import assert from 'node:assert/strict';
import ece from 'http_ece';
const original=https.request;
let captured,connections=0,writes=0,steps=[];
https.request=(options,receive)=>{
  const req=new EventEmitter();
  const step=steps.shift()||'accepted';
  connections++;
  assert.equal(options.rejectUnauthorized,true);
  const fail=code=>req.emit('error',Object.assign(Error('test'),{code}));
  req.destroy=error=>{req.destroyed=true;if(error)queueMicrotask(()=>fail(error.code));};
  req.end=body=>{
    writes++;
    captured={options,body};
    if(step==='lostResponse')return fail('ECONNRESET');
    const statusCode=typeof step==='number'?step:201;
    receive(Object.assign(new EventEmitter(),{statusCode,resume(){}}));
  };
  queueMicrotask(()=>{
    if(step==='reset')return fail('ECONNRESET');
    const socket=Object.assign(new EventEmitter(),{encrypted:true,authorized:false});
    const before=writes;
    req.emit('socket',socket);
    assert.equal(writes,before);
    if(step==='handshakeReset')return fail('ECONNRESET');
    socket.authorized=step!=='untrusted';
    socket.emit('secureConnect');
  });
  return req;
};
try{
  const {delivery}=await import('./delivery.mjs');
  const sender=delivery();
  const publicBytes=Buffer.from(sender.publicKey,'base64url');
  const publicKey=createPublicKey({format:'jwk',key:{
    kty:'EC',crv:'P-256',x:publicBytes.subarray(1,33).toString('base64url'),
    y:publicBytes.subarray(33).toString('base64url')
  }});
  const tags=new Set();
  for(const endpoint of ['https://web.push.apple.com/fixture','https://fcm.googleapis.com/fcm/send/fixture',
    'https://fcm.googleapis.com/wp/send/synthetic:id_A-B']){
    const device=createECDH('prime256v1');
    const keys={p256dh:device.generateKeys('base64url'),auth:randomBytes(16).toString('base64url')};
    const result=await sender.send({endpoint,keys});
    assert.equal(result.statusCode,201);
    const {options,body}=captured;
    const {headers}=options;
    assert.equal(options.hostname,new URL(endpoint).hostname);
    assert.equal(options.path,new URL(endpoint).pathname);
    assert.equal(options.method,'POST');
    assert.equal(headers['Content-Encoding'],'aes128gcm');
    assert.equal(Number(headers.TTL),60);
    const [,jwt,key]=headers.Authorization.match(/^vapid t=([^,]+),\s*k=(.+)$/);
    assert.ok(key===sender.publicKey);
    const [head,claims,signature]=jwt.split('.');
    assert.ok(verify('sha256',Buffer.from(head+'.'+claims),{key:publicKey,dsaEncoding:'ieee-p1363'},Buffer.from(signature,'base64url')));
    assert.equal(JSON.parse(Buffer.from(claims,'base64url')).aud,new URL(endpoint).origin);
    const message=ece.decrypt(body,{version:'aes128gcm',privateKey:device,authSecret:keys.auth});
    const payload=JSON.parse(message);
    assert.match(payload.tag,/^filo-lab-[a-f0-9]{32}$/);
    assert.equal(result.tag,payload.tag);
    assert(!tags.has(payload.tag));
    tags.add(payload.tag);
    assert.deepEqual(payload,{title:'FILO Lab',body:'Aviso remoto de prueba',tag:payload.tag});
  }
  const subscription={endpoint:'https://web.push.apple.com/fixture',
    keys:{p256dh:createECDH('prime256v1').generateKeys('base64url'),auth:randomBytes(16).toString('base64url')}};
  for(const [plan,expectedWrites,expectedError] of [
    [['reset','accepted'],1], [['handshakeReset','accepted'],1],
    [['reset','reset'],0,{code:'ECONNRESET'}],
    [['untrusted'],0,{code:'UNABLE_TO_VERIFY_LEAF_SIGNATURE'}],
    [['lostResponse'],1,{uncertain:true}],
    ...[302,400,401,410,413,429,503].map(statusCode=>[[statusCode],1,{statusCode}])
  ]){
    connections=writes=0;
    steps=[...plan];
    if(expectedError)await assert.rejects(sender.send(subscription),expectedError);
    else assert.equal((await sender.send(subscription)).statusCode,201);
    assert.equal(connections,plan.length);
    assert.equal(writes,expectedWrites);
  }
  console.log('Pre-send recovery, TLS rejection and no replay after write or HTTP response passed');
  console.log('Three synthetic devices verified VAPID and decrypted the fixed message locally');
}finally{https.request=original;}
