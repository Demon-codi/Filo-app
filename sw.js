const CACHE="filo-pwa-v74";
const SDK="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.50.0/dist/umd/supabase.js";
const ASSETS=["./","./index.html","./privacidad.html","./condiciones.html","./legal.css?v=1","./styles.css?v=24","./app.js?v=74","./manifest.webmanifest","./filo-icon.svg","./icons/filo-180.png","./icons/filo-192.png","./icons/filo-512.png","./fonts/dm-sans-latin.woff2","./fonts/manrope-latin.woff2"];
const SCRIPT=ASSETS.find(p=>p.startsWith("./app.js?"));
const STYLE=ASSETS.find(p=>p.startsWith("./styles.css?"));
const assetURL=path=>new URL(path,self.registration.scope).href;

// Only a complete installation may replace the offline copy. Pages and the
// worker may reach the CDN at different times during a release.
self.addEventListener("install",e=>e.waitUntil((async()=>{
 const c=await caches.open(CACHE);
 await c.addAll(ASSETS.map(p=>new Request(assetURL(p),{cache:"reload"})));
 for(const path of ["./","./index.html",SCRIPT,STYLE]){
  const response=await c.match(assetURL(path));
  const mime=response?.headers.get("content-type")?.split(";")[0];
  const expected=path===SCRIPT?["application/javascript","text/javascript"]:path===STYLE?["text/css"]:["text/html"];
  if(!response||response.redirected||!expected.includes(mime))throw Error("Invalid offline resource");
  if(mime==="text/html"){
   const html=await response.text();
   if(!html.includes('src="'+SCRIPT.slice(2)+'"')||!html.includes('href="'+STYLE.slice(2)+'"'))
    throw Error("Inconsistent offline release");
  }
 }
 try{await c.add(new Request(SDK,{mode:"cors",cache:"reload",integrity:"sha384-K0oxqktRvaThvYgGL4G+OK2Ih6VS6Uyu7j3+7WJgp/uWM0Yv6Xi4YEiw0BB+mPfi"}));}catch{}
 await self.skipWaiting();
})()));
self.addEventListener("message",e=>{
 const port=e.ports[0];
 if(e.data!=="filo-offline-check"||!port)return;
 e.waitUntil((async()=>{
  let ready=false;
  try{
   const cache=await caches.open(CACHE);
   const urls=new Set((await cache.keys()).map(request=>request.url));
   ready=ASSETS.every(path=>urls.has(assetURL(path)));
  }catch{}
  port.postMessage({script:SCRIPT.slice(2),style:STYLE.slice(2),ready});
 })());
});
self.addEventListener("activate",e=>e.waitUntil((async()=>{const keys=await caches.keys();await Promise.all(keys.filter(k=>k.startsWith("filo-pwa-")&&k!==CACHE).map(k=>caches.delete(k)));await self.clients.claim();})()));
self.addEventListener("fetch",e=>{
 if(e.request.method==="GET"&&e.request.url===SDK){e.respondWith((async()=>{const c=await caches.open(CACHE);const cached=await c.match(SDK);if(cached)return cached;const response=await fetch(e.request);if(response.ok&&response.type!=="opaque")try{await c.put(SDK,response.clone());}catch{}return response;})());return;}
 if(e.request.method!=="GET"||new URL(e.request.url).origin!==self.location.origin)return;
 const asset=ASSETS.find(path=>assetURL(path)===e.request.url);
 const pathname=new URL(e.request.url).pathname;
 if(pathname===new URL("./google.html",self.registration.scope).pathname||/\/google[a-f0-9]+\.html$/.test(pathname))return;
 const navigation=e.request.mode==="navigate"&&e.request.url.startsWith(self.registration.scope);
 if(!asset&&!navigation)return;
 e.respondWith((async()=>{
  const legal=["./privacidad.html","./condiciones.html"].find(path=>new URL(assetURL(path)).pathname===pathname);
  const key=navigation?assetURL(legal||"./index.html"):e.request;
  const stored=()=>caches.match(key,{cacheName:CACHE}).catch(()=>undefined);
  if(!navigation&&(asset===SCRIPT||asset===STYLE||asset==="./legal.css?v=1")){
   const local=await stored();
   if(local)return local;
  }
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),6000);
  try{
   const response=await fetch(e.request,{cache:"no-cache",signal:controller.signal});
   if(response.status<500)return response;
  }catch{}finally{clearTimeout(timer);}
  return await stored()||Response.error();
 })());
});

// Show only fixed previews. Appointment details belong in the authenticated inbox.
const labScope=new URL(self.registration.scope).pathname==="/filo-lab/";
const previews=labScope
 ?["Aviso remoto de prueba","Tienes una actualización. Abre FILO Lab para verla."]
 :["Tienes una actualización. Abre FILO para verla."];
async function notificationTag(tag){
 if(typeof tag!=="string"||!tag)return;
 if(tag==="booking"||labScope&&/^(?:filo-lab-[a-f0-9]{32}|[a-f0-9]{24})$/.test(tag))return tag;
 // Preserve replacement of duplicates without storing arbitrary text on the device.
 try{
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(tag));
  return "filo-"+Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,"0")).join("");
 }catch{/* A missing tag must not prevent delivery. */}
}
async function noticeWindows(){
 const windows=await clients.matchAll({type:"window",includeUncontrolled:true});
 return windows.filter(c=>c.url.startsWith(self.registration.scope));
}
self.addEventListener("push",event=>{
 let payload;
 try{payload=event.data?.json();}catch{}
 const title=labScope?"FILO Lab":"FILO";
 const body=previews.includes(payload?.body)?payload.body:"Tienes una nueva notificación.";
 event.waitUntil((async()=>{
  const tag=await notificationTag(payload?.tag);
  await self.registration.showNotification(title,{
   body,icon:new URL("filo-icon.svg",self.registration.scope).href,tag,
   data:{url:self.registration.scope,route:noticeRoute(tag)}
  });
  // Never forward notification data or account identifiers to a window.
  for(const client of await noticeWindows()){
   if(client.visibilityState==="visible")client.postMessage("filo:refresh-notices");
  }
 })());
});
function noticeRoute(value){
 return typeof value==="string"&&/^filo-[a-f0-9]{64}$/.test(value)?value:"";
}
function appWindow(client){
 if(!client?.url)return false;
 const url=new URL(client.url);
 url.search=url.hash="";
 return url.href===self.registration.scope||url.href===new URL("index.html",self.registration.scope).href;
}
async function findAppWindow(){
 const tabs=(await noticeWindows()).filter(appWindow);
 return tabs.find(c=>c.visibilityState==="visible")||tabs[0];
}
// A Home Screen client may exist before its document can receive messages.
function handoff(target,message,timeout){
 return new Promise(resolve=>{
  const {port1,port2}=new MessageChannel();
  const finish=accepted=>{clearTimeout(timer);port1.close();resolve(accepted);};
  const timer=setTimeout(()=>finish(false),timeout);
  port1.onmessage=e=>finish(e.data==="accepted");
  try{target.postMessage(message,[port2]);}catch{port2.close();}
 });
}
self.addEventListener("notificationclick",event=>{
 const tag=noticeRoute(event.notification.data?.route)||noticeRoute(event.notification.tag);
 event.notification.close();
 event.waitUntil((async()=>{
  let target=await findAppWindow();
  const click=tag?crypto.randomUUID():"";
  if(target){
   try{
    await target.focus();
    if(!tag)return target.postMessage("filo:refresh-notices");
   }catch{
    // A launching WebKit client can reject focus. Only open if it disappeared.
    target=tag?await findAppWindow():null;
   }
  }
  if(!target){
   const fragment=tag?"#aviso="+tag+"&click="+click:"";
   try{target=await clients.openWindow(self.registration.scope+fragment);}catch{/* Rediscover the PWA below. */}
  }
  if(!tag)return;
  const message={type:"filo:open-notice",tag,click};
  for(const timeout of [150,300,600,1000,1500,2000]){
   if(!appWindow(target))target=await findAppWindow();
   if(target){
    if(await handoff(target,message,timeout))return;
   }else await new Promise(resolve=>setTimeout(resolve,timeout));
   target=null;
  }
 })());
});
