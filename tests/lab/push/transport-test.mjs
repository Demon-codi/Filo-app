// Optional local cryptographic check. Replace HTTPS before loading the sender.
import https from 'node:https';
import {EventEmitter} from 'node:events';
import {createECDH,createPublicKey,randomBytes,verify} from 'node:crypto';
import assert from 'node:assert/strict';
import ece from 'http_ece';
const original=https.request;
let captured;
https.request=(options,receive)=>{
  const req=new EventEmitter();
  req.write=body=>{captured={options,body};};
  req.end=()=>{
    const response=Object.assign(new EventEmitter(),{statusCode:201});
    receive(response);
    response.emit('end');
  };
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
  for(const endpoint of ['https://web.push.apple.com/fixture','https://fcm.googleapis.com/fcm/send/fixture']){
    const device=createECDH('prime256v1');
    const keys={p256dh:device.generateKeys('base64url'),auth:randomBytes(16).toString('base64url')};
    const result=await sender.send({endpoint,keys});
    assert.equal(result.statusCode,201);
    const {options,body}=captured;
    const {headers}=options;
    assert.equal(options.hostname,new URL(endpoint).hostname);
    assert.equal(options.method,'POST');
    assert.equal(headers['Content-Encoding'],'aes128gcm');
    assert.equal(Number(headers.TTL),60);
    const [,jwt,key]=headers.Authorization.match(/^vapid t=([^,]+),\s*k=(.+)$/);
    assert.ok(key===sender.publicKey);
    const [head,claims,signature]=jwt.split('.');
    assert.ok(verify('sha256',Buffer.from(head+'.'+claims),{key:publicKey,dsaEncoding:'ieee-p1363'},Buffer.from(signature,'base64url')));
    assert.equal(JSON.parse(Buffer.from(claims,'base64url')).aud,new URL(endpoint).origin);
    const message=ece.decrypt(body,{version:'aes128gcm',privateKey:device,authSecret:keys.auth});
    assert.deepEqual(JSON.parse(message),{title:'FILO Lab',body:'Aviso remoto de prueba',tag:'filo-lab-remote'});
  }
  console.log('Two synthetic devices verified VAPID and decrypted the fixed message locally');
}finally{https.request=original;}
