import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createECDH} from 'node:crypto';

const script=readFileSync(new URL('./client.js',import.meta.url),'utf8');
const scope='https://devices.example/filo-lab/';
const key=createECDH('prime256v1').generateKeys('base64url');
async function openPhone(){
  const start={dataset:{key}},result={},watch={},stop={},requests=[];
  let authChange,visible,removed=false;
  const mgr={
    getSubscription:async()=>null,
    async subscribe(options){
      return {options,toJSON:()=>({}),unsubscribe:async()=>{removed=true;return true;}};
    }
  };
  const session={user:{id:'customer'},access_token:'test-only'};
  const context={
    sessionUserId:session.user.id,location:{href:scope},URL,atob,
    window:{Notification:{permission:'granted'},PushManager:{}},
    navigator:{serviceWorker:{getRegistration:async()=>({active:{},scope,pushManager:mgr})}},
    document:{addEventListener:(name,fn)=>{if(name==='visibilitychange')visible=fn;}},
    authClient:{auth:{getSession:async()=>({data:{session}}),onAuthStateChange:fn=>{authChange=fn;}}},
    $:selector=>({'#remoteStart':start,'#remoteWatch':watch,'#remoteStop':stop,'#remoteResult':result})[selector],
    setTimeout:()=>1,clearTimeout(){},
    labFetch:async path=>{
      requests.push(path);
      return Response.json({state:path==='./remote/schedule'?'pending':'idle'});
    }
  };
  context.Notification=context.window.Notification;
  runInNewContext(script,context);
  authChange('INITIAL_SESSION',session);
  await visible();
  requests.length=0;
  return {context,start,watch,stop,result,mgr,requests,visible,removed:()=>removed,
    resume:()=>authChange('SIGNED_IN',session),
    logout:()=>{context.sessionUserId=null;authChange('SIGNED_OUT',null);}};
}

// Supabase can emit SIGNED_IN for the same session on foregrounding the PWA.
for(const event of ['resume','logout']){
  const phone=await openPhone();
  const subscribe=phone.mgr.subscribe;
  phone.mgr.subscribe=async options=>{
    const sub=await subscribe(options);
    phone[event]();
    return sub;
  };
  await phone.start.onclick();
  assert.equal(phone.removed(),event==='logout',event);
  assert.deepEqual(phone.requests,event==='logout'?[]:['./remote/schedule']);
  if(event==='resume')assert.match(phone.result.textContent,/Aviso programado/);
}

for(const [status,expected] of [[400,/no reconoció/],[403,/sesión de prueba/],[429,/Espera/]]){
  const phone=await openPhone();
  phone.context.labFetch=async path=>path.endsWith('/schedule')
    ?new Response('private detail',{status}):Response.json({state:'idle'});
  await phone.start.onclick();
  phone.resume();
  await phone.visible();
  assert.match(phone.result.textContent,expected);
}
{
  const phone=await openPhone();
  phone.context.labFetch=async()=>Response.json({state:'occupied'},{status:429});
  await phone.watch.onclick();
  assert.match(phone.result.textContent,/sesión original/);
  assert.doesNotMatch(phone.result.textContent,/Espera/);
  assert.equal(phone.watch.disabled,false);
}
for(const [state,expected] of [['rejected',/solicitud/],['tooLarge',/tamaño/]]){
  const phone=await openPhone();
  phone.context.labFetch=async path=>{
    assert.equal(path,'./remote/state');
    return Response.json({state,detail:'private detail'});
  };
  await phone.visible();
  assert.match(phone.result.textContent,expected);
  assert.doesNotMatch(phone.result.textContent,/private detail/);
  assert.equal(phone.watch.disabled,false);
}
// The limit spans sessions. A sixth activation can still send or be cancelled.
for(const state of ['idle','watching','pending','accepted','elapsed']){
  const phone=await openPhone();
  phone.context.labFetch=async()=>Response.json({state,exhausted:true});
  await phone.visible();
  assert.equal(phone.watch.disabled,true);
  assert.equal(phone.start.disabled,true);
  assert.equal(phone.stop.disabled,false);
  const message=phone.result.textContent;
  if(['watching','pending'].includes(state))assert.doesNotMatch(message,/agotaron/);
  else assert.match(message,/agotaron.*seguir reservando/);
  if(state==='accepted')assert.match(message,/proveedor aceptó/);
}
{
  const phone=await openPhone();
  let attempts=0;
  phone.context.labFetch=async()=>{
    attempts++;
    return Response.json({state:'exhausted'},{status:429});
  };
  await phone.watch.onclick();
  assert.match(phone.result.textContent,/agotaron.*seguir reservando/);
  await phone.start.onclick();
  assert.equal(attempts,1);
}
{
  const phone=await openPhone();
  phone.context.labFetch=async path=>path.endsWith('/watch')
    ?Response.json({state:'busy'},{status:429}):Response.json({state:'idle',exhausted:true});
  await phone.watch.onclick();
  assert.match(phone.result.textContent,/Espera/);
  await phone.visible();
  assert.match(phone.result.textContent,/agotaron/);
  assert.equal(phone.watch.disabled,true);
}
const armed=await openPhone();
armed.context.labFetch=async path=>{
  assert.equal(path,'./remote/watch');
  return Response.json({state:'watching'});
};
await armed.watch.onclick();
assert.equal(armed.watch.disabled,true);
assert.equal(armed.start.disabled,true);
assert.match(armed.result.textContent,/Prueba activa/);
const phone=await openPhone();
phone.mgr.subscribe=async()=>{throw Error('private detail');};
await phone.start.onclick();
await phone.visible();
assert.match(phone.result.textContent,/no pudo crear/);
assert.deepEqual(phone.requests,['./remote/state']);
console.log('Private push resume, logout and subscription diagnostics passed');

// A device can retain an older notice or dismiss the latest one before returning.
for(const mode of ['matched','older','dismissed','unsupported','denied']){
  const phone=await openPhone();
  const tag='filo-lab-'+'a'.repeat(32);
  phone.context.labFetch=async path=>{
    assert.equal(path,'./remote/state');
    return Response.json({state:'accepted',tag});
  };
  phone.context.navigator.serviceWorker.getRegistration=async()=>({
    scope,getNotifications:mode==='unsupported'?undefined:async options=>{
      assert.equal(options.tag,tag);
      if(mode==='denied')throw Error('private detail');
      if(mode==='dismissed')return [];
      return [{tag:mode==='matched'?tag:'older'}];
    }
  });
  await phone.visible();
  assert.match(phone.result.textContent,mode==='matched'?/encontró este aviso/:/No se pudo confirmar/);
  assert(!phone.result.textContent.includes(tag));
}

// A slow unsubscribe must not delay cancellation of the 30-second server timer.
for(const outcome of ['cancelled','logout','limited','localError','pending']){
  const phone=await openPhone();
  let release,revocations=0;
  const revoked=new Promise(resolve=>{release=resolve;});
  phone.context.deviceSubscription=async()=>({unsubscribe:async()=>{
    revocations++;
    return revoked;
  }});
  phone.context.labFetch=async path=>{
    phone.requests.push(path);
    if(outcome==='limited')return new Response(null,{status:429});
    return Response.json({state:outcome==='pending'?'pending':'cancelled'});
  };
  const stopping=phone.stop.onclick();
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(phone.requests,['./remote/cancel']);
  assert.equal(phone.stop.disabled,true);
  if(outcome==='logout')phone.logout();
  release(outcome!=='localError');
  await stopping;
  assert.equal(revocations,1);
  assert.equal(phone.stop.disabled,false);
  if(outcome==='logout')assert.match(phone.result.textContent,/Selecciona un perfil/);
  else if(outcome==='limited'||outcome==='pending')assert.match(phone.result.textContent,/No se pudo confirmar/);
  else if(outcome==='localError')assert.match(phone.result.textContent,/Ajustes/);
  else assert.match(phone.result.textContent,/Envío cancelado y suscripción desactivada/);
}
console.log('Immediate lab cancellation, delayed unsubscribe, partial failures and logout passed');
