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
  let legacy=true,oldWorker=true,interrupted=false;
  let bundleRequests=0;
  const server=createServer((req,res)=>{
    if(interrupted&&req.url!==scope+'sw.js')return res.writeHead(503,{'Cache-Control':'no-store'}).end();
    if(req.url===scope+script||req.url.startsWith(scope+'styles.css?'))bundleRequests++;
    const item=files.get(req.url.split('?')[0]);
    if(!item)return res.writeHead(404).end();
    let {type,body}=item;
    // A synthetic prior release keeps the test usable in a shallow checkout.
    if((legacy&&type==='text/html')||(oldWorker&&req.url===scope+'sw.js'))
      body=body.toString().replace(current,previous).replace(script,'app.js?v=old');
    res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-cache',
      'Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'"}).end(body);
  });
  const context=await browser.newContext({isMobile:true,hasTouch:true,viewport:{width:390,height:844}});
  try{
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    const url='http://127.0.0.1:'+server.address().port+scope;
    const initial=await context.newPage();
    initial.setDefaultTimeout(12000);
    const errors=[];
    initial.on('pageerror',e=>errors.push(e.name));
    await initial.goto(url);
    await initial.waitForFunction(async name=>navigator.serviceWorker.controller?.state==='activated'
      &&await caches.has(name),previous);
    await initial.evaluate(async()=>{
      localStorage.setItem('test-preference','keep');
      const cache=await caches.open('unrelated-app');
      await cache.put('other',new Response('preserve'));
    });
    await initial.locator('[data-view="account"]').click();
    await initial.locator('#installHelp summary').click();
    await initial.getByText(/Interfaz guardada para abrir FILO/).waitFor();
    await initial.locator('#accountClose').click();
    // Start from a new tab after the previous worker confirmed the installation.
    const page=await context.newPage();
    page.setDefaultTimeout(12000);
    page.on('pageerror',e=>errors.push(e.name));
    const installedLaunch=await page.goto(url+'?test=installed',{waitUntil:'load'});
    assert.ok(installedLaunch.fromServiceWorker(),'Previous release did not control the launch');
    assert.equal(await page.locator('script[src="app.js?v=old"]').count(),1);
    await initial.close();
    legacy=false;
    // The next index can arrive before its worker and scripts. Keep the installed
    // offline document usable even if the connection drops at this point.
    const indexRequest=page.waitForResponse(url+'index.html');
    const incoming=await page.evaluate(async()=>{
      const response=await fetch('./index.html',{cache:'no-store'});
      return {status:response.status,src:new DOMParser().parseFromString(await response.text(),
        'text/html').querySelector('script[src^="app.js?"]')?.getAttribute('src')};
    });
    assert.ok((await indexRequest).fromServiceWorker(),'Index fetch bypassed the worker');
    assert.deepEqual(incoming,{status:200,src:script},'New online index did not arrive');
    interrupted=true;
    const interruptedLaunch=await page.goto(url+'?test=interrupted',{waitUntil:'load'});
    assert.ok(interruptedLaunch.fromServiceWorker());
    assert.equal(interruptedLaunch.status(),200);
    assert.equal(await page.locator('script[src="app.js?v=old"]').count(),1,
      'New HTML replaced the offline page before its bundle was installed');
    assert.equal(await page.evaluate(()=>typeof todayVE),'function','Prior bundle could not start');
    const priorKeys=await page.evaluate(async name=>{
      const entries=await (await caches.open(name)).keys();
      return entries.map(r=>r.url).sort();
    },previous);
    assert.deepEqual(priorKeys,assets.map(path=>new URL(path.replace(script,'app.js?v=old'),url).href).sort());
    interrupted=false;
    oldWorker=false;
    await page.evaluate(async()=>{await (await navigator.serviceWorker.ready).update();});
    await page.waitForFunction(async({current,previous})=>navigator.serviceWorker.controller?.state==='activated'
      &&await caches.has(current)&&!await caches.has(previous),{current,previous});
    // The old tab still shows the prior release until it navigates.
    await page.locator('[data-view="account"]').click();
    await page.locator('#installHelp summary').click();
    await page.getByText(/Hay versiones distintas/).waitFor();
    await page.reload({waitUntil:'domcontentloaded'});
    await page.locator('[data-view="account"]').click();
    const help=page.locator('#installHelp summary');
    await help.click();
    await page.getByText(/Abierta en el navegador/).waitFor();
    assert.ok(await page.locator('#installSteps').isVisible());
    await page.getByText(/Interfaz guardada para abrir FILO/).waitFor();
    const downloads=bundleRequests;
    const ok=await page.evaluate(async paths=>Promise.all(paths.map(async path=>(await fetch(path)).ok)),
      assets.filter(p=>p.startsWith('./app.js?')||p.startsWith('./styles.css?')));
    assert.deepEqual(ok,[true,true]);
    assert.equal(bundleRequests,downloads,'Installed JS and CSS should be reused');
    await help.click();
    // Simulate iOS standalone mode, without claiming a physical installation.
    await page.evaluate(()=>Object.defineProperty(navigator,'standalone',{value:true,configurable:true}));
    await help.click();
    await page.getByText(/Abierta desde el icono/).waitFor();
    assert.ok(await page.locator('#installSteps').isHidden());
    await page.locator('#accountClose').click();
    const cached=await page.evaluate(async name=>{
      const entries=await (await caches.open(name)).keys();
      return entries.map(r=>r.url).sort();
    },current);
    assert.deepEqual(cached,assets.map(path=>new URL(path,url).href).sort());
    const control=webkit?await offlineControl(context,url):null;
    server.close();
    server.closeAllConnections();
    const legalPage=await context.newPage();
    for(const path of ['privacidad.html','condiciones.html']){
      const doc=await legalPage.goto(new URL(path,url).href);
      assert.ok(doc.fromServiceWorker());
      assert.equal(await doc.text(),readFileSync(path,'utf8'));
    }
    await legalPage.close();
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
    // If the OS evicts a file, readiness must not be inferred from registration alone.
    await page.evaluate(async name=>{
      const cache=await caches.open(name);
      await cache.delete(new URL('icons/filo-180.png',location.href).href);
    },current);
    await page.locator('[data-view="account"]').click();
    await help.click();
    await page.getByText(/No se pudo verificar la copia/).waitFor();
    assert.deepEqual(errors,[]);
    console.log('PWA upgrade, server-down launch, local assets and storage preservation passed');
  }finally{
    if(server.listening)server.close();
    server.closeAllConnections();
    await context.close();
  }
}
