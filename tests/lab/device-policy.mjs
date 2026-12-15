import assert from 'node:assert/strict';
import {once} from 'node:events';
import {deviceServer} from './devices.mjs';

// Exercise the exact HTTP boundary, with no database or external network.
const origin='https://devices.example';
const calls=[];
const server=deviceServer({sdk:'/* fixture */',password:'internal-only',origin,relay:request=>{
  calls.push(request);
  return {status:200,headers:{},body:'[]'};
}});
server.listen(0,'127.0.0.1');
try{
  await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port+'/filo-lab/';
  const options={redirect:'error'};
  const headers={origin,'x-filo-lab':'device'};
  const post={...options,headers,method:'POST'};
  for(const file of ['','index.html','app.js','sw.js','manifest.webmanifest','styles.css']){
    const res=await fetch(base+file,options);
    assert.equal(res.status,200);
    assert.match(res.headers.get('content-security-policy'),/connect-src 'self'/);
    const asset=await res.text();
    assert.ok(!/https?:\/\/|sb_publishable_|internal-only/i.test(asset));
  }
  for(const [path,args] of [
    ['login',{...post,body:'admin'}],
    ['login',{...post,body:'owner',headers:{...headers,origin:'null'}}],
    ['login',{...post,body:'customer',headers:{...headers,origin:'https://different.example'}}],
    ['login',{...post,body:'customer',headers:{origin}}],
    ['remote/schedule',post],['remote/watch',post],['remote/state',post],
    ['auth/v1/signup',post],['auth/v1/token?grant_type=password',post],
    ['rest/v1/rpc/filo_shop_action',post],['rest/v1/push_subscriptions',post],
    ['rest/v1/bookings?id=eq.test',{...post,method:'PATCH',body:'{"status":"completed"}'}],
    ['rest/v1/notifications',{...post,method:'PATCH',body:'{"read_at":"now"}'}],
    ['filo-lab-schema.sql',{headers}],['tests/lab/run.mjs',{headers}]
  ]){
    const res=await fetch(base+path,args);
    assert.equal(res.status,403,path);
  }
  assert.equal(calls.length,0);
  const res=await fetch(base+'rest/v1/barbershops',{headers:{
    ...headers,cookie:'portal=fixture',authorization:'Bearer portal','x-filo-user':'Bearer local'
  }});
  assert.equal(res.status,200);
  assert.equal(calls.length,1);
  assert.equal(calls[0].headers.authorization,'Bearer local');
  assert.equal(calls[0].headers.cookie,undefined);
  assert.equal(res.headers.get('cache-control'),'no-store');
  console.log('Device assets, origin restrictions and synthetic API boundary passed');
}finally{
  server.close();
  server.closeAllConnections();
}
