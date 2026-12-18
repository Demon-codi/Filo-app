import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';

// A distinct loopback origin allows a real worker without the smoke test's SDK mock.
// The policy on both the page and worker keeps API and CDN traffic off the network.
// WebKit under Playwright 1.55 can reject emulated offline navigation before even invoking a
// service worker. A separate scope with a constant response isolates that case.
async function offlineControl(context,url){
  const page=await context.newPage();
  page.setDefaultTimeout(10000);
  await page.goto(new URL('/control/',url).href);
  await page.evaluate(()=>navigator.serviceWorker.register('./sw.js'));
  await page.waitForFunction(()=>navigator.serviceWorker.controller?.state==='activated');
  const response=await page.reload();
  assert.ok(response.fromServiceWorker());
  assert.equal(await response.text(),'control');
  return page;
}

export async function checkPwaUpgrade(browser){
  const scope='/Filo-app/';
  const worker=readFileSync('sw.js','utf8');
  const current=worker.match(/const CACHE="(filo-pwa-v\d+)"/)[1];
  const assets=JSON.parse(worker.match(/const ASSETS=(\[[^\]]+\])/)[1]);
  const script=assets.find(p=>p.startsWith('./app.js?')).slice(2);
  const previous='filo-pwa-test-old';
  const types={html:'text/html',js:'text/javascript',css:'text/css',webmanifest:'application/manifest+json',
    svg:'image/svg+xml',png:'image/png',woff2:'font/woff2'};
  const files=new Map();
  for(const asset of [...assets,'./sw.js']){
    const path=asset.slice(2).split('?')[0];
    const file=path||'index.html';
    assert.match(file,/^(?:(?:icons|fonts)\/)?[\w-]+\.[a-z0-9]+$/);
    files.set(scope+path,{type:types[file.split('.').at(-1)],body:readFileSync(file)});
  }
  const webkit=browser.browserType().name()==='webkit';
  if(webkit){
    files.set('/control/',{type:'text/html',body:'install'});
    files.set('/control/sw.js',{type:'text/javascript',body:
      'self.onactivate=e=>e.waitUntil(self.clients.claim());self.onfetch=e=>e.respondWith(new Response("control",{headers:{"Content-Type":"text/html"}}));'});
  }
  let legacy=true;
  const server=createServer((req,res)=>{
    const item=files.get(req.url.split('?')[0]);
    if(!item)return res.writeHead(404).end();
    let {type,body}=item;
    // A synthetic prior release keeps the test usable in a shallow checkout.
    if(legacy&&(type==='text/html'||req.url===scope+'sw.js'))
      body=body.toString().replace(current,previous).replace(script,'app.js?v=old');
    res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-cache',
      'Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'"}).end(body);
  });
  const context=await browser.newContext({isMobile:true,hasTouch:true,viewport:{width:390,height:844}});
  try{
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    const url='http://127.0.0.1:'+server.address().port+scope;
    const page=await context.newPage();
    page.setDefaultTimeout(12000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.name));
    await page.goto(url);
    await page.waitForFunction(async name=>navigator.serviceWorker.controller?.state==='activated'
      &&await caches.has(name),previous);
    await page.evaluate(async()=>{
      localStorage.setItem('test-preference','keep');
      const cache=await caches.open('unrelated-app');
      await cache.put('other',new Response('preserve'));
    });
    legacy=false;
    await page.evaluate(async()=>{await (await navigator.serviceWorker.ready).update();});
    await page.waitForFunction(async({current,previous})=>navigator.serviceWorker.controller?.state==='activated'
      &&await caches.has(current)&&!await caches.has(previous),{current,previous});
    await page.reload({waitUntil:'domcontentloaded'});
    const cached=await page.evaluate(async name=>{
      const entries=await (await caches.open(name)).keys();
      return entries.map(r=>r.url).sort();
    },current);
    assert.deepEqual(cached,assets.map(path=>new URL(path,url).href).sort());
    const control=webkit?await offlineControl(context,url):null;
    server.close();
    server.closeAllConnections();
    // Require a real worker response to an uncached navigation, with no server.
    const fallback=await page.goto(url+'?test=server-down',{waitUntil:'domcontentloaded'});
    assert.ok(fallback.fromServiceWorker());
    assert.equal(await page.evaluate(()=>typeof todayVE),'function');
    await page.getByText(/Conexión no disponible. Necesitas Internet/).waitFor();
    await context.setOffline(true);
    await page.waitForFunction(()=>!navigator.onLine);
    try{
      const offline=await page.reload({waitUntil:'domcontentloaded'});
      assert.ok(offline.fromServiceWorker());
      console.log('Emulated offline navigation passed');
    }catch(error){
      const internal=/page.reload: WebKit encountered an internal error/;
      if(!control||!internal.test(error.message))throw error;
      // Fail if the independent worker can navigate or fails for a different reason.
      await assert.rejects(control.reload(),internal);
      console.warn('::warning::WebKit blocked emulated offline reload for both FILO and the independent control. Physical check pending.');
    }
    await page.getByText(/Conexión no disponible. Necesitas Internet/).waitFor();
    assert.equal(await page.locator('script[src="'+script+'"]').count(),1);
    assert.equal(await page.evaluate(()=>typeof todayVE),'function');
    assert.equal(await page.evaluate(()=>localStorage.getItem('test-preference')),'keep');
    assert.equal(await page.evaluate(async()=>await (await (await caches.open('unrelated-app')).match('other')).text()),'preserve');
    assert.deepEqual(errors,[]);
    console.log('PWA upgrade, server-down launch, local assets and storage preservation passed');
  }finally{
    if(server.listening)server.close();
    server.closeAllConnections();
    await context.close();
  }
}
