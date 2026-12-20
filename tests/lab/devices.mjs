import {once} from 'node:events';
import {createServer} from 'node:http';
import {randomBytes} from 'node:crypto';
import {deviceAssets,scope} from './device-assets.mjs';

const types={html:'text/html; charset=utf-8',css:'text/css',js:'text/javascript',
  webmanifest:'application/manifest+json',png:'image/png',svg:'image/svg+xml',woff2:'font/woff2'};
const reads=new Set(['profiles','barbershops','barbers','services','shop_favorites','shop_reviews',
  'bookings','notifications','barber_hours','barber_blocks','shop_subscriptions']);
const calls=new Set(['rpc/filo_current_rate','rpc/filo_available_slots','rpc/filo_review_summary']);
const json=value=>Buffer.from(JSON.stringify(value)).toString('base64');

// A failed check must never turn an already committed booking into an apparent error.
function bookingNotice(relay,token,response,method){
  try{
    const rows=JSON.parse(response.body);
    if(!Array.isArray(rows)||rows.length!==1||!/^([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i.test(rows[0].id))return false;
    const kind=method==='POST'?'confirmed':'cancelled';
    const notice=relay({service:'rest',method:'GET',headers:{authorization:token},
      path:'notifications?select=id&booking_id=eq.'+rows[0].id+'&kind=eq.'+kind+'&limit=1'});
    if(notice.status!==200)return false;
    const found=JSON.parse(notice.body);
    if(!Array.isArray(found)||found.length!==1||!found[0].id)return false;
    return {id:found[0].id,booking:rows[0].id,kind};
  }catch{return false;}
}

function permitted(method,service,path,search,body){
  if(service==='auth'){
    return (method==='GET'&&path==='user'&&!search)
      || (method==='POST'&&path==='logout'&&search==='?scope=local')
      || (method==='POST'&&path==='token'&&search==='?grant_type=refresh_token');
  }
  if(method==='GET'||method==='HEAD')return reads.has(path);
  if(method==='POST')return calls.has(path)||path==='bookings'||path==='shop_favorites';
  if(method==='DELETE')return path==='shop_favorites';
  if(method!=='PATCH'||!new URLSearchParams(search).get('id')?.startsWith('eq.'))return false;
  const changes=JSON.parse(body);
  if(Object.keys(changes).length!==1)return false;
  return (path==='bookings'&&changes.status==='cancelled')
    || (path==='notifications'&&typeof changes.read_at==='string');
}

export function deviceServer({sdk,relay,password,origin,push,dropBookingResponse=false}){
  if(dropBookingResponse&&push)throw Error('Run the lost response test separately from push');
  const files=deviceAssets(sdk,randomBytes(8).toString('hex'),push?.publicKey,push?.paired);
  const roles=new Map([['customer','alice'],push?.paired?['second','bob']:['owner','owner']]);
  const server=createServer({requestTimeout:15000,headersTimeout:10000},async(req,res)=>{
    const finish=(status,body='')=>{res.writeHead(status);res.end(body);};
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; connect-src 'self'; img-src 'self' blob:");
    try{
      const url=new URL(req.url,origin);
      const method=req.method;
      if(url.origin!==origin)return finish(403);
      if(url.pathname==='/'&&method==='GET'){
        res.setHeader('Location',scope);
        return finish(302);
      }
      if(!url.pathname.startsWith(scope))return finish(404);
      const file=url.pathname.slice(scope.length);
      if((method==='GET'||method==='HEAD')&&files.has(file)){
        res.setHeader('Content-Type',types[(file||'index.html').split('.').pop()]);
        return finish(200,files.get(file));
      }
      // The owner-only portal authenticates the visitor. Never forward its cookies or bearer.
      if(req.headers['x-filo-lab']!=='device'||(req.headers.origin&&req.headers.origin!==origin)
        ||(req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin')
        ||(!['GET','HEAD'].includes(method)&&req.headers.origin!==origin))return finish(403);
      const chunks=[];
      let length=0;
      for await(const chunk of req){
        if((length+=chunk.length)>8192)return finish(413);
        chunks.push(chunk);
      }
      const body=Buffer.concat(chunks);
      if(file==='login'&&method==='POST'){
        const role=body.toString();
        const account=roles.get(role);
        if(!account)return finish(403);
        const login=await relay({service:'auth',method,path:'token?grant_type=password',
          headers:{'content-type':'application/json'},
          body:json({email:account+'@filo.example',
            password:(account==='alice'?'renewed':account)+password})});
        if(login.status===429)return finish(429);
        if(login.status!==200)return finish(503);
        const {access_token,refresh_token}=JSON.parse(login.body);
        res.setHeader('Content-Type','application/json');
        return finish(200,JSON.stringify({access_token,refresh_token}));
      }
      const token=req.headers['x-filo-user'];
      if(push&&method==='POST'&&/^remote\/(schedule|watch|cancel|state)$/.test(file)){
        if(!token?.startsWith('Bearer '))return finish(401);
        const session=relay({service:'auth',method:'GET',path:'user',headers:{authorization:token}});
        if(session.status!==200||![...roles.values()].some(name=>name+'@filo.example'===JSON.parse(session.body).email))return finish(403);
        const [status,result]=push.request(file.split('/')[1],token,body);
        res.setHeader('Content-Type','application/json');
        return finish(status,JSON.stringify(result));
      }
      const match=file.match(/^(auth|rest)\/v1\/((?:rpc\/)?[a-z_]+)$/);
      if(!match||!permitted(method,match[1],match[2],url.search,body))return finish(403);
      const headers={};
      for(const h of ['accept','content-type','prefer','x-supabase-api-version']){
        if(req.headers[h])headers[h]=req.headers[h];
      }
      if(req.headers['x-filo-user'])headers.authorization=req.headers['x-filo-user'];
      if(push&&token&&match[1]==='auth'&&match[2]==='logout')push.cancel(token);
      const response=await relay({service:match[1],path:match[2]+url.search,headers,method,body:body.toString('base64')});
      // Private lab only. Consume the fault after PostgREST commits, never on
      // an earlier conflict, failed login, availability lookup or cancellation.
      if(dropBookingResponse&&match[1]==='rest'&&match[2]==='bookings'
        &&method==='POST'&&response.status===201){
        dropBookingResponse=false;
        console.log('FILO Lab: dropped one successful booking response');
        return res.destroy();
      }
      if(push&&token&&match[1]==='rest'&&match[2]==='bookings'&&['POST','PATCH'].includes(method)
        &&response.status>=200&&response.status<300&&push.watching(token)){
        push.booking(token,bookingNotice(relay,token,response,method));
      }
      for(const h of ['content-type','content-range']){
        if(response.headers[h])res.setHeader(h,response.headers[h]);
      }
      return finish(response.status,response.body);
    }catch{return finish(502);}
  });
  server.once('close',()=>push?.close());
  return server;
}

export async function serveDevices(options){
  const origin=process.env.FILO_DEVICE_ORIGIN||'http://127.0.0.1:3000';
  const preview=/^https:\/\/[a-z0-9]+--3000--preview\.chatgpt\.site$/.test(origin);
  if(!preview&&origin!=='http://127.0.0.1:3000')throw Error('Use a private preview or loopback');
  let push;
  if(process.env.FILO_LAB_PUSH==='1'){
    if(!preview)throw Error('Remote test requires the authenticated private preview');
    const {delivery}=await import('./push/delivery.mjs');
    const {pushQueue}=await import('./push/queue.mjs');
    const pair=process.env.FILO_LAB_PAIR==='1'?(await import('./push/pair.mjs')).pairRoutes(options):null;
    push=pushQueue({...delivery(),pair,report:state=>console.info('FILO Lab push',state)});
  }
  const server=deviceServer({...options,origin,push,dropBookingResponse:process.env.FILO_LAB_DROP_BOOKING==='1'});
  server.listen(3000,preview?'0.0.0.0':'127.0.0.1');
  await once(server,'listening');
  const closed=waitForDeviceShutdown(server);
  console.log('FILO device lab ready for up to two hours');
  await closed;
}

// Let the runner's finally block remove only this temporary Compose project.
export async function waitForDeviceShutdown(server,signals=process){
  const events=['SIGINT','SIGTERM','SIGHUP'];
  const stop=()=>{
    if(!server.listening)return;
    server.close();
    server.closeAllConnections();
  };
  const timer=setTimeout(stop,2*60*60*1000);
  timer.unref();
  for(const name of events)signals.on(name,stop);
  try{
    await once(server,'close');
  }finally{
    clearTimeout(timer);
    for(const name of events)signals.off(name,stop);
  }
}
