const CACHE="filo-pwa-v04";
const ASSETS=["./","./index.html","./styles.css","./app.js","./manifest.webmanifest","./assets/filo-icon.svg"];
self.addEventListener("install",e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS.map(p=>new Request(new URL(p,self.registration.scope),{cache:"reload"}))))));
self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith("filo-pwa-")&&k!==CACHE).map(k=>caches.delete(k))))));
self.addEventListener("fetch",e=>{
 if(e.request.method!=="GET"||new URL(e.request.url).origin!==self.location.origin)return;
 const allowed=ASSETS.some(p=>new URL(p,self.registration.scope).href===e.request.url);
 if(!allowed&&e.request.mode!=="navigate")return;
 e.respondWith(fetch(e.request,{cache:"no-cache"}).catch(async()=> (await caches.open(CACHE)).match(e.request.mode==="navigate"?"./index.html":e.request).then(r=>r||Response.error())));
});

self.addEventListener("push",event=>{
 let payload={};try{payload=event.data?.json()||{};}catch{}
 const title=typeof payload.title==="string"?payload.title.slice(0,100):"FILO";
 const body=typeof payload.body==="string"?payload.body.slice(0,240):"Tienes una nueva notificación.";
 event.waitUntil(self.registration.showNotification(title,{body,icon:new URL("assets/filo-icon.svg",self.registration.scope).href,tag:typeof payload.tag==="string"?payload.tag.slice(0,100):undefined,data:{url:self.registration.scope}}));
});
self.addEventListener("notificationclick",event=>{
 event.notification.close();
 event.waitUntil((async()=>{const windows=await clients.matchAll({type:"window",includeUncontrolled:true});const existing=windows.find(c=>c.url.startsWith(self.registration.scope));if(existing)return existing.focus();return clients.openWindow(self.registration.scope);})());
});
