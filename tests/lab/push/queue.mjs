import {createHash,ECDH} from 'node:crypto';

// Only native Web Push endpoints for the two target platforms. Never follow redirects.
function parseSubscription(body){
  const {endpoint,keys}=JSON.parse(body);
  if(typeof endpoint!=='string'||endpoint.length>2048||
    !/^https:\/\/(?:web\.push\.apple\.com\/|fcm\.googleapis\.com\/(?:fcm|wp)\/send\/)[A-Za-z0-9_:=.-]+$/.test(endpoint)
    ||new URL(endpoint).href!==endpoint)throw Error();
  const {p256dh,auth}=keys;
  if(typeof auth!=='string'||typeof p256dh!=='string'||!/^[-\w]{22}$/.test(auth)||!/^[-\w]{87}$/.test(p256dh))throw Error();
  const point=Buffer.from(p256dh,'base64url');
  if(point[0]!==4||!ECDH.convertKey(point,'prime256v1').equals(point))throw Error();
  return {endpoint,keys:{p256dh,auth}};
}
// Never forward a provider response, error text, URL, subscription or session to diagnostics.
function failure(error){
  if(error?.uncertain)return 'uncertain';
  const status=error?.statusCode;
  if(status===404||status===410)return 'expired';
  if(status===401||status===403||status===407)return 'denied';
  if(status===400)return 'rejected';
  if(status===413)return 'tooLarge';
  if(status===429)return 'limited';
  if(status===408||status===504||error?.code==='ETIMEDOUT'||error?.message==='Socket timeout')return 'timeout';
  if(status>=500&&status<600)return 'unavailable';
  if(['CERT_HAS_EXPIRED','UNABLE_TO_VERIFY_LEAF_SIGNATURE','ERR_TLS_CERT_ALTNAME_INVALID',
      'UNABLE_TO_GET_ISSUER_CERT_LOCALLY','SELF_SIGNED_CERT_IN_CHAIN'].includes(error?.code))return 'tls';
  if(['ECONNRESET','ECONNREFUSED','ENOTFOUND','EAI_AGAIN','ENETUNREACH','EPIPE'].includes(error?.code))return 'transport';
  return 'failed';
}
const key=token=>createHash('sha256').update(token).digest('hex');
export function pushQueue({publicKey,send,pair,report=()=>{}},clock={now:Date.now,setTimeout,clearTimeout}){
  const records=new Map();
  let next=0,remaining=6;
  function stop(record,state){
    clock.clearTimeout(record.timer);
    record.timer=null;
    record.subscription=null;
    record.state=state;
    report(state);
  }
  function cancel(token){
    const record=records.get(key(token));
    if(record)delete record.tag;
    if(['pending','watching'].includes(record?.state))stop(record,'cancelled');
    if(record?.device){
      // Never prevent logout if the disposable database fails. An extra row
      // will block delivery when checking the next booking.
      try{
        if(pair.remove(token,record.device)){
          delete record.device;
          delete record.endpointHash;
        }
      }catch{report('unverified');}
    }
  }
  function schedule(record){
    record.state='pending';
    report(record.state);
    next=clock.now()+30000;
    record.timer=clock.setTimeout(async()=>{
      record.timer=null;
      if(record.state!=='pending')return;
      record.state='sending';
      const subscription=record.subscription;
      record.subscription=null;
      try{
        const sent=await send(subscription);
        if(typeof sent?.tag==='string'&&/^filo-lab-[a-f0-9]{32}$/.test(sent.tag))record.tag=sent.tag;
        record.state='accepted';
      }catch(error){
        record.state=failure(error);
      }
      report(record.state);
    },30000);
  }
  function watching(token){
    return records.get(key(token))?.state==='watching';
  }
  function booking(token,verified){
    if(!watching(token))return;
    const record=records.get(key(token));
    if(clock.now()>=record.deadline)return stop(record,'elapsed');
    if(!verified)return stop(record,'unverified');
    if(clock.now()<next)return stop(record,'limited');
    if(pair){
      let verifiedRoute=false;
      try{verifiedRoute=pair.matches(record.device,verified);}catch{}
      if(!verifiedRoute)return stop(record,'unverified');
    }
    clock.clearTimeout(record.timer);
    schedule(record);
  }
  const inProgress=record=>['watching','pending','sending'].includes(record?.state);
  function request(action,token,body){
    const id=key(token);
    const last=records.get(id);
    if(action==='cancel')cancel(token);
    if(action==='state'||action==='cancel'){
      const result={state:last?.state||'idle'};
      if(action==='state'&&last?.state==='accepted'&&last.tag)result.tag=last.tag;
      if(!remaining)result.exhausted=true;
      return [200,result];
    }
    if(action!=='schedule'&&action!=='watch')return [404,{}];
    if(pair&&action!=='watch')return [403,{}];
    if(!remaining)return [429,{state:'exhausted'}];
    const active=[...records.values()];
    if((!pair&&active.some(r=>r.state==='watching'))||inProgress(last)
      ||clock.now()<next)return [429,{state:'busy'}];
    let subscription;
    try{subscription=parseSubscription(body);}catch{return [400,{state:'invalid'}];}
    const record={subscription};
    if(pair){
      const others=active.filter(r=>r!==last&&r.device);
      record.endpointHash=key(subscription.endpoint);
      const duplicate=others.find(r=>r.endpointHash===record.endpointHash);
      const occupied=[429,{state:'occupied'}];
      try{
        if(others.length>=2||duplicate){
          // A new opt-in may reclaim only a single inactive stand-in owned by
          // this profile. Never move a live watch, subscription or receipt.
          if(last?.device||others.every(inProgress))return occupied;
          const device=pair.ownDevice(token);
          const previous=others.find(r=>r.device===device);
          if(!previous||inProgress(previous)||previous.state==='cancelled'||(duplicate&&duplicate!==previous))return occupied;
          record.device=device;
          for(const [oldId,old] of records)if(old===previous)records.delete(oldId);
        }else record.device=last?.device||pair.register(token);
      }
      catch{return [503,{state:'unverified'}];}
    }
    records.set(id,record);
    remaining--;
    if(action==='watch'){
      record.state='watching';
      record.deadline=clock.now()+180000;
      record.timer=clock.setTimeout(()=>stop(record,'elapsed'),180000);
      report(record.state);
    }else schedule(record);
    return [202,{state:record.state}];
  }
  function close(){
    for(const record of records.values()){
      if(record.timer)clock.clearTimeout(record.timer);
      record.state='closed';
    }
    records.clear();
  }
  return {publicKey,paired:!!pair,request,cancel,close,watching,booking};
}
