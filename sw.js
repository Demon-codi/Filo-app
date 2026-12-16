const CACHE="filo-pwa-v22";
const SDK="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.50.0/dist/umd/supabase.js";
const ASSETS=["./","./index.html","./styles.css?v=15","./app.js?v=18","./manifest.webmanifest","./filo-icon.svg","./icons/filo-180.png","./icons/filo-192.png","./icons/filo-512.png","./fonts/dm-sans-latin.woff2","./fonts/manrope-latin.woff2"];
self.addEventListener("install",e=>e.waitUntil((async()=>{const c=await caches.open(CACHE);await c.addAll(ASSETS.map(p=>new Request(new URL(p,self.registration.scope),{cache:"reload"})));try{await c.add(new Request(SDK,{mode:"cors",cache:"reload",integrity:"sha384-K0oxqktRvaThvYgGL4G+OK2Ih6VS6Uyu7j3+7WJgp/uWM0Yv6Xi4YEiw0BB+mPfi"}));}catch{}await self.skipWaiting();})()));
self.addEventListener("activate",e=>e.waitUntil((async()=>{const keys=await caches.keys();await Promise.all(keys.filter(k=>k.startsWith("filo-pwa-")&&k!==CACHE).map(k=>caches.delete(k)));await self.clients.claim();})()));
self.addEventListener("fetch",e=>{
 if(e.request.method==="GET"&&e.request.url===SDK){e.respondWith((async()=>{const c=await caches.open(CACHE);const cached=await c.match(SDK);if(cached)return cached;const response=await fetch(e.request);if(response.ok&&response.type!=="opaque")try{await c.put(SDK,response.clone());}catch{}return response;})());return;}
 if(e.request.method!=="GET"||new URL(e.request.url).origin!==self.location.origin)return;
 const allowed=ASSETS.some(p=>new URL(p,self.registration.scope).href===e.request.url);
 const navigation=e.request.mode==="navigate"&&e.request.url.startsWith(self.registration.scope);
 if(!allowed&&!navigation)return;
 e.respondWith((async()=>{const c=await caches.open(CACHE);const key=navigation?new URL("index.html",self.registration.scope).href:e.request;try{const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),6000);let response;try{response=await fetch(e.request,{cache:"no-cache",signal:controller.signal});}finally{clearTimeout(timer);}if(response.ok){if(!response.redirected&&(allowed||(navigation&&[new URL("./",self.registration.scope).href,new URL("index.html",self.registration.scope).href].includes(e.request.url))))try{await c.put(key,response.clone());}catch{}return response;}if(response.status<500)return response;}catch{}return await c.match(key)||Response.error();})());
});

self.addEventListener("push",event=>{
 let payload={};try{payload=event.data?.json()||{};}catch{}
 const title=typeof payload.title==="string"?payload.title.slice(0,100):"FILO";
 const body=typeof payload.body==="string"?payload.body.slice(0,240):"Tienes una nueva notificación.";
 event.waitUntil(self.registration.showNotification(title,{body,icon:new URL("filo-icon.svg",self.registration.scope).href,tag:typeof payload.tag==="string"?payload.tag.slice(0,100):undefined,data:{url:self.registration.scope}}));
});
self.addEventListener("notificationclick",event=>{
 event.notification.close();
 event.waitUntil((async()=>{const windows=await clients.matchAll({type:"window",includeUncontrolled:true});const existing=windows.find(c=>c.url.startsWith(self.registration.scope));if(existing)return existing.focus();return clients.openWindow(self.registration.scope);})());
});
