import {randomBytes} from 'node:crypto';
import https from 'node:https';
import {setTimeout as wait} from 'node:timers/promises';
import {HttpsProxyAgent} from 'https-proxy-agent';
import {generateVAPIDKeys,generateRequestDetails} from 'web-push';

const transient=new Set(['ECONNRESET','EPIPE','EAI_AGAIN','ETIMEDOUT','ECONNREFUSED','ENETUNREACH']);

// Keep the encrypted payload and the VAPID header off the wire until TLS succeeds.
// A fresh agent per attempt means no pooled socket or automatic HTTP replay.
async function transmit(details,proxy){
  const url=new URL(details.endpoint);
  if(url.protocol!=='https:'||url.port||url.username||url.password)throw Error('Unexpected push origin');
  const signal=AbortSignal.timeout(10000);
  for(let attempt=0;attempt<2;attempt++){
    const agent=proxy?new HttpsProxyAgent(proxy,{timeout:10000}):new https.Agent({keepAlive:false});
    let started=false;
    try{
      return await new Promise((resolve,reject)=>{
        const req=https.request({hostname:url.hostname,path:url.pathname+url.search,
          method:details.method,headers:details.headers,agent,signal,rejectUnauthorized:true},res=>{
          res.on('error',reject);
          res.resume();
          const statusCode=res.statusCode;
          if(started&&statusCode>=200&&statusCode<300)resolve({statusCode});
          else reject(Object.assign(Error('Push rejected'),{statusCode}));
        });
        req.on('error',error=>{req.destroy();reject(error);});
        req.once('socket',socket=>{
          // A rejected CONNECT can be replayed by the proxy agent as a non-TLS response.
          if(!socket.encrypted)return;
          const write=()=>{
            if(req.destroyed||signal.aborted||started)return;
            if(!socket.authorized){
              req.destroy(Object.assign(Error('TLS failed'),{code:'UNABLE_TO_VERIFY_LEAF_SIGNATURE'}));
              return;
            }
            started=true;
            req.end(details.body);
          };
          if(socket.authorized)write();
          else socket.once('secureConnect',write);
        });
      });
    }catch(error){
      if(error.statusCode)throw error;
      if(started)throw Object.assign(Error('Unconfirmed delivery'),{uncertain:true});
      if(signal.aborted)throw Object.assign(Error('Connection timeout'),{code:'ETIMEDOUT'});
      if(attempt||!transient.has(error.code))throw error;
      await wait(400);
    }finally{agent.destroy();}
  }
}

// Keep account, device and appointment data out of the lock screen and notification tag.
export function labNotification(){
  return {title:'FILO Lab',body:'Aviso remoto de prueba',tag:'filo-lab-'+randomBytes(16).toString('hex')};
}

// A different signing key for each private lab. No live project settings or credentials.
export function delivery(){
  const vapidDetails={subject:'https://github.com/Demon-codi/Filo-app',...generateVAPIDKeys()};
  const options={vapidDetails,TTL:60,urgency:'high',headers:{'User-Agent':'FILO-Lab/1.0'}};
  const proxy=process.env.HTTPS_PROXY||process.env.https_proxy;
  return {publicKey:vapidDetails.publicKey,async send(subscription){
    // One tag per deliberate send. Reuse it across pre-transmission reconnects only.
    const payload=labNotification();
    const details=generateRequestDetails(subscription,JSON.stringify(payload),options);
    const {statusCode}=await transmit(details,proxy);
    return {statusCode,tag:payload.tag};
  }};
}
