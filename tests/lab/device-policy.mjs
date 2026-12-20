import assert from 'node:assert/strict';
import {EventEmitter,once} from 'node:events';
import {PassThrough} from 'node:stream';
import {deviceRelay} from './device-relay.mjs';
import {deviceServer,waitForDeviceShutdown} from './devices.mjs';

// The private relay must associate concurrent responses with the right caller.
{
  const child=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough()});
  const sent=[];
  child.stdin.on('data',line=>sent.push(JSON.parse(line)));
  const channel=deviceRelay(child,100);
  const reply=(id,body)=>child.stdout.write(JSON.stringify({id,response:{body}})+'\n');
  const a=channel.relay({method:'GET'}),b=channel.relay({method:'GET'});
  reply(sent[1].id,'second');
  reply(sent[0].id,'first');
  assert.deepEqual(await Promise.all([a,b]),[{body:'first'},{body:'second'}]);
  await assert.rejects(channel.relay({method:'POST'}),/unavailable/);
  const next=channel.relay({method:'GET'});
  reply(sent[2].id,'late');
  reply(sent[3].id,'current');
  assert.equal((await next).body,'current');
  const pending=channel.relay({method:'GET'});
  child.emit('close');
  await assert.rejects(pending,/unavailable/);
  await assert.rejects(channel.relay({method:'GET'}),/unavailable/);
  assert.deepEqual(sent.map(row=>row.request.method),['GET','GET','POST','GET','GET']);
}

// Exercise the exact HTTP boundary, with no database or external network.
const origin='https://devices.example';
const calls=[];
const server=deviceServer({sdk:'/* fixture */',password:'internal-only',origin,relay:request=>{
  calls.push(request);
  if(request.service==='auth')return {status:429,body:'private detail'};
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
    ['login',{...post,body:'admin'}],['login',{...post,body:'second'}],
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
  const limited=await fetch(base+'login',{...post,body:'customer'});
  assert.equal(limited.status,429);
  assert.equal(await limited.text(),'');
  console.log('Device assets, origin restrictions and synthetic API boundary passed');
}finally{
  server.close();
  server.closeAllConnections();
}

// Use a real HTTP client so an accidental retry or a second dropped response fails.
const fault={sdk:'/* fixture */',origin,dropBookingResponse:true};
assert.throws(()=>deviceServer({...fault,push:{}}),/separately from push/);
const writes=[];
const interrupted=deviceServer({...fault,relay:req=>{
  writes.push(req.method);
  const status=writes.length===1?409:req.method==='PATCH'?200:201;
  return {status,headers:{},body:''};
}});
interrupted.listen(0,'127.0.0.1');
try{
  await once(interrupted,'listening');
  const url='http://127.0.0.1:'+interrupted.address().port+'/filo-lab/rest/v1/bookings';
  const post={method:'POST',headers:{origin,'x-filo-lab':'device'},body:'{}'};
  assert.equal((await fetch(url,post)).status,409);
  assert.equal((await fetch(url+'?id=eq.test',{...post,method:'PATCH',body:'{"status":"cancelled"}'})).status,200);
  await assert.rejects(fetch(url,post),TypeError);
  assert.equal((await fetch(url,post)).status,201);
  assert.deepEqual(writes,['POST','PATCH','POST','POST']);
}finally{
  interrupted.close();
  interrupted.closeAllConnections();
}

for(const event of ['SIGHUP','SIGINT','SIGTERM']){
  const signals=new EventEmitter();
  let closed=0;
  const temporary=deviceServer({origin,sdk:'/* fixture */',
    push:{close:()=>{closed++;}},relay:()=>assert.fail('Unexpected API call')});
  temporary.listen(0,'127.0.0.1');
  await once(temporary,'listening');
  try{
    const done=waitForDeviceShutdown(temporary,signals);
    assert.equal(signals.emit(event),true);
    signals.emit(event);
    await done;
    assert.equal(temporary.listening,false);
    assert.equal(closed,1);
    assert.deepEqual(signals.eventNames(),[]);
  }finally{temporary.close();}
}
console.log('Device server closes its push queue once on hangup, interrupt and termination');
