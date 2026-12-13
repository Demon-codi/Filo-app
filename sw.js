const CACHE="filo-pwa-v03";
const ASSETS=["./","./index.html","./styles.css","./app.js","./manifest.webmanifest","./assets/filo-icon.svg"];
self.addEventListener("install",e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS.map(p=>new Request(new URL(p,self.registration.scope),{cache:"reload"}))))));
self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith("filo-pwa-")&&k!==CACHE).map(k=>caches.delete(k))))));
self.addEventListener("fetch",e=>{
 if(e.request.method!=="GET"||new URL(e.request.url).origin!==self.location.origin)return;
 const allowed=ASSETS.some(p=>new URL(p,self.registration.scope).href===e.request.url);
 if(!allowed&&e.request.mode!=="navigate")return;
 e.respondWith(fetch(e.request,{cache:"no-cache"}).catch(async()=> (await caches.open(CACHE)).match(e.request.mode==="navigate"?"./index.html":e.request).then(r=>r||Response.error())));
});
