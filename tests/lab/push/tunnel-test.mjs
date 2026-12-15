import https from 'node:https';
import http from 'node:http';
import net from 'node:net';
import {execFileSync} from 'node:child_process';
import {setDefaultCACertificates} from 'node:tls';
import {once} from 'node:events';
import {createECDH,randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
import {delivery} from './delivery.mjs';

// Standalone test process. Trust only the in-memory certificate for localhost.
const pem=execFileSync('openssl',['req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1',
  '-nodes','-keyout','-','-out','-','-days','1','-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost'],
  {encoding:'utf8',stdio:['ignore','pipe','ignore']});
const cert=pem.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/)[0];
const key=pem.match(/-----BEGIN PRIVATE KEY-----[\s\S]*?-----END PRIVATE KEY-----/)[0];
setDefaultCACertificates([cert]);

let requests=0,tunnels=0,lose=false;
const target=https.createServer({key,cert},(req,res)=>{
  requests++;
  assert.equal(req.method,'POST');
  assert.equal(req.headers['content-encoding'],'aes128gcm');
  let size=0;req.on('data',c=>{size+=c.length;});
  req.on('end',()=>{
    assert.ok(size>100);
    if(lose)return req.socket.destroy();
    res.writeHead(201);res.end();
  });
});
const proxy=http.createServer();
proxy.on('connect',(req,client,head)=>{
  assert.equal(req.url,'localhost:443');
  tunnels++;
  client.on('error',()=>{});
  client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
  if(tunnels===1){client.destroy();return;}
  const upstream=net.connect(target.address().port,'127.0.0.1',()=>{
    upstream.write(head);client.pipe(upstream);upstream.pipe(client);
  });
  upstream.on('error',()=>client.destroy());
  client.on('close',()=>upstream.destroy());
});
try{
 for(const server of [target,proxy]){
   server.listen(0,'127.0.0.1');await once(server,'listening');
 }
 process.env.HTTPS_PROXY='http://127.0.0.1:'+proxy.address().port;
 const sub={endpoint:'https://localhost/fixture',keys:{p256dh:createECDH('prime256v1').generateKeys('base64url'),auth:randomBytes(16).toString('base64url')}};
 const sender=delivery();
 assert.equal((await sender.send(sub)).statusCode,201);
 assert.equal(tunnels,2);assert.equal(requests,1);
 console.log('First tunnel interrupted, second connected, one POST and HTTP 201');
 lose=true;
 await assert.rejects(sender.send(sub),{uncertain:true});
 assert.equal(tunnels,3);assert.equal(requests,2);
 console.log('Connection lost after POST, outcome uncertain, no second POST');
}finally{
 for(const server of [target,proxy]){server.closeAllConnections();server.close();}
}
