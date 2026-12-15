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
  const status=error?.statusCode;
  if(status===404||status===410)return 'expired';
  if(status===401||status===403||status===407)return 'denied';
  if(status===400||status===413)return 'rejected';
  if(status===429)return 'limited';
  if(status===408||status===504||error?.code==='ETIMEDOUT'||error?.message==='Socket timeout')return 'timeout';
  if(status>=500&&status<600)return 'unavailable';
  if(['CERT_HAS_EXPIRED','UNABLE_TO_VERIFY_LEAF_SIGNATURE','ERR_TLS_CERT_ALTNAME_INVALID',
      'UNABLE_TO_GET_ISSUER_CERT_LOCALLY','SELF_SIGNED_CERT_IN_CHAIN'].includes(error?.code))return 'tls';
  if(['ECONNRESET','ECONNREFUSED','ENOTFOUND','EAI_AGAIN','ENETUNREACH','EPIPE'].includes(error?.code))return 'transport';
  return 'failed';
}
const key=token=>createHash('sha256').update(token).digest('hex');
export function pushQueue({publicKey,send,report=()=>{}},clock={now:Date.now,setTimeout,clearTimeout}){
  const records=new Map();
  let next=0,remaining=6;
  function cancel(token){
    const record=records.get(key(token));
    if(record?.state==='pending'){
      clock.clearTimeout(record.timer);
      record.timer=null;
      record.state='cancelled';
      report(record.state);
    }
  }
  function request(action,token,body){
    const id=key(token);
    const last=records.get(id);
    if(action==='cancel')cancel(token);
    if(action==='state'||action==='cancel')return [200,{state:last?.state||'idle'}];
    if(action!=='schedule')return [404,{}];
    if(['pending','sending'].includes(last?.state)||clock.now()<next||!remaining)return [429,{state:'busy'}];
    let sub;
    try{sub=parseSubscription(body);}catch{return [400,{state:'invalid'}];}
    const record={state:'pending'};
    records.set(id,record);
    next=clock.now()+30000;
    remaining--;
    report(record.state);
    record.timer=clock.setTimeout(async()=>{
      record.timer=null;
      if(record.state!=='pending')return;
      record.state='sending';
      try{
        await send(sub);
        record.state='accepted';
      }catch(error){
        record.state=failure(error);
      }
      report(record.state);
    },30000);
    return [202,{state:record.state}];
  }
  function close(){
    for(const record of records.values()){
      if(record.timer)clock.clearTimeout(record.timer);
      record.state='closed';
    }
    records.clear();
  }
  return {publicKey,request,cancel,close};
}
