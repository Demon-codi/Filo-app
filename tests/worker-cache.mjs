import assert from 'node:assert/strict';

// Simulate a CDN that serves a mix of releases, including a 200 HTML error
// instead of JS. The previous controller must keep serving its own cache.
export async function checkWorkerInstall(worker,html) {
  const scope='https://filo.example/Filo-app/';
  for(const fault of ['root','index','script','style','redirect',null]){
    let install,activated=false;
    const cache={
      async addAll() {},
      async add() { throw Error('optional SDK unavailable'); },
      async match(url){
        const root=url===scope;
        const script=url.includes('app.js?'),style=url.includes('styles.css?');
        let mime=script?'text/javascript':style?'text/css':'text/html';
        let body=html;
        if(fault==='root'&&root)body=html.replace('app.js?v=', 'old.js?v=');
        if(fault==='index'&&url.endsWith('/index.html'))body=html.replace('styles.css?v=', 'old.css?v=');
        if((fault==='script'&&script)||(fault==='style'&&style))mime='text/html';
        const response=new Response(body,{headers:{'Content-Type':mime+'; charset=utf-8'}});
        if(fault==='redirect'&&root)Object.defineProperty(response,'redirected',{value:true});
        return response;
      }
    };
    worker.runInNewContext({
      self:{registration:{scope},addEventListener(name,fn){if(name==='install')install=fn;},
        skipWaiting(){activated=true;}},
      URL,Request,caches:{open:async()=>cache}
    });
    let pending;
    install({waitUntil(task){pending=task;}});
    if(fault)await assert.rejects(pending,/offline/);
    else await pending;
    assert.equal(activated,!fault);
  }
}

// Exercise the real fetch handler with an in-memory cache and no network.
export async function checkWorkerCache(worker) {
  const scope = 'https://filo.example/Filo-app/';
  const index = new URL('index.html', scope).href;
  const writes = [];
  let onFetch;
  let network;
  const cache = {
    async put(key, response) {
      writes.push([typeof key === 'string' ? key : key.url, await response.text()]);
    },
    async match(key) {
      for(const doc of ['privacidad.html','condiciones.html']){
        if(key===new URL(doc,scope).href)return new Response(doc);
      }
      if (key === index) return new Response('offline shell');
    }
  };
  worker.runInNewContext({
    self: {
      registration: {scope},
      location: new URL(scope),
      addEventListener(name, listener) {
        if (name === 'fetch') onFetch = listener;
      }
    },
    caches: {open: async () => cache, match: key => cache.match(key)},
    fetch: async () => network(),
    URL, Response, AbortController, setTimeout, clearTimeout
  });

  function dispatch(path, options = {}) {
    let result;
    onFetch({
      request: {url: new URL(path, scope).href, method: 'GET', mode: 'navigate', ...options},
      respondWith(response) { result = response; }
    });
    return result;
  }

  async function navigate(path) {
    const response = await dispatch(path);
    return response.text();
  }

  network = () => new Response('public shell');
  for (const path of ['./', 'index.html']) {
    assert.equal(await navigate(path), 'public shell');
    assert.deepEqual(writes, [], 'Online responses must not replace the installed release');
  }

  assert.equal(dispatch('google.html?code=example'),undefined,'OAuth must bypass the offline shell');
  network = () => new Response('one-time response');
  for (const path of ['?code=example', 'index.html?type=recovery', 'callback']) {
    assert.equal(await navigate(path), 'one-time response');
    assert.deepEqual(writes, [], 'Unexpected cache write for ' + path);
  }
  network = () => Object.defineProperty(new Response('redirect target'), 'redirected', {value: true});
  assert.equal(await navigate('./'), 'redirect target');
  assert.deepEqual(writes, []);

  assert.equal(dispatch('./', {method: 'POST'}), undefined);
  assert.equal(dispatch('https://api.example/catalog', {mode: 'cors'}), undefined);
  assert.equal(dispatch('index.html?code=example', {mode: 'cors'}), undefined);

  network = () => { throw new Error('offline'); };
  assert.equal(await navigate('./'), 'offline shell');
  assert.equal(await navigate('privacidad.html?src=cuenta'),'privacidad.html');
  assert.equal(await navigate('condiciones.html'),'condiciones.html');
  assert.equal(dispatch('google123456abcdef.html'),undefined);
  assert.deepEqual(writes, []);
}

// Drive the push handlers without requesting permission or sending real notifications.
export async function checkWorkerNotifications(worker) {
  const scope = 'https://filo.example/Filo-app/';
  const handlers = new Map();
  const actions = [];
  const windows = [{url: 'https://filo.example/other/', focus: () => actions.push('other')}];
  let notice,opened;
  worker.runInNewContext({
    URL, TextEncoder, crypto, MessageChannel,clearTimeout,setTimeout:(fn,ms)=>setTimeout(fn,Math.min(ms,20)),
    self: {
      registration: {
        scope,
        async showNotification(title, options) { notice = {title, ...options}; }
      },
      addEventListener(name, listener) { handlers.set(name, listener); }
    },
    clients: {
      async matchAll() { return windows; },
      async openWindow(url) { actions.push(url); return opened; }
    }
  });

  async function dispatch(type, fields) {
    let pending;
    handlers.get(type)({...fields, waitUntil(task) { pending = task; }});
    assert.ok(pending, type + ' must keep the worker alive');
    await pending;
  }

  await dispatch('push', {data: {json: () => { throw Error('Invalid JSON'); }}});
  assert.equal(notice.title, 'FILO');
  assert.equal(notice.body, 'Tienes una nueva notificación.');
  assert.equal(notice.icon, scope + 'filo-icon.svg');
  const payload = {title: 'FILO', body: 'Cita confirmada', tag: 'booking', url: 'https://other.example/'};
  await dispatch('push', {data: {json: () => payload}});
  assert.equal(notice.body, 'Tienes una nueva notificación.');
  assert.equal(notice.tag, payload.tag);
  assert.equal(notice.data.url, scope);

  // Free text, identifiers and links from a provider are never lock-screen copy.
  const sensitive = {title:'Ada Test',body:'Corte a las 10:15',tag:'ada@example.invalid',url:'https://other.example/'};
  await dispatch('push', {data:{json:()=>sensitive}});
  assert.equal(notice.title,'FILO');
  assert.equal(notice.body,'Tienes una nueva notificación.');
  assert.equal(notice.data.url,scope);
  assert.doesNotMatch(JSON.stringify(notice),/Ada|Corte|10:15|example.invalid|other.example/);
  const opaque=notice.tag;
  assert.equal(notice.data.route,opaque);
  await dispatch('push', {data:{json:()=>sensitive}});
  assert.equal(notice.tag,opaque,'repeated notifications must still be grouped');
  await dispatch('push', {data:{json:()=>({...sensitive,tag:'other'})}});
  assert.notEqual(notice.tag,opaque);
  for(const unsafe of [null,{title:'FILO Lab',body:'Aviso remoto de prueba'},
    {title:'FILO',body:'Cita confirmada\nAda Test'},{body:['Cita confirmada'],tag:12}]){
    await dispatch('push',{data:{json:()=>unsafe}});
    assert.equal(notice.title,'FILO');
    assert.equal(notice.body,'Tienes una nueva notificación.');
    assert.equal(notice.tag,undefined);
  }

  const notification = {...notice, close: () => actions.push('close')};
  await dispatch('notificationclick', {notification});
  assert.deepEqual(actions.splice(0), ['close', scope]);
  const link={...notification,tag:opaque};
  await dispatch('notificationclick',{notification:link});
  assert.equal(actions.shift(),'close');
  assert.ok(actions.shift().startsWith(scope+'#aviso='+opaque+'&click='));
  function receive(value,ports){
    if(ports){
      assert.match(value.click,/^[a-f0-9-]{36}$/);
      ports[0].postMessage('accepted');
      ports[0].close();
      value={type:value.type,tag:value.tag};
    }
    actions.push(structuredClone(value));
  }
  // WebKit may return a client at the start URL without the fragment.
  opened={url:scope,postMessage:receive};
  await dispatch('notificationclick',{notification:link});
  assert.equal(actions.shift(),'close');
  assert.ok(actions.shift().startsWith(scope+'#aviso='+opaque+'&click='));
  assert.deepEqual(actions.splice(0),[{type:'filo:open-notice',tag:opaque}]);
  windows.push({url: scope + 'index.html', visibilityState:'visible',postMessage:receive,focus: () => actions.push('focus')});
  await dispatch('notificationclick', {notification});
  assert.deepEqual(actions.splice(0), ['close', 'focus','filo:refresh-notices']);
  await dispatch('push', {data:{json:()=>payload}});
  assert.deepEqual(actions.splice(0), ['filo:refresh-notices']);
  for(const visibility of ['visible','hidden']){
    windows[1].visibilityState=visibility;
    await dispatch('notificationclick',{notification:link});
    assert.deepEqual(actions.splice(0),['close','focus',{type:'filo:open-notice',tag:opaque}]);
  }
  let lost;
  windows[1].focus=async()=>{throw Error('initial client inert');};
  windows[1].postMessage=(value,ports)=>{
    if(!lost){lost=value.click;ports[0].close();return;}
    assert.equal(value.click,lost);
    receive(value,ports);
  };
  await dispatch('notificationclick',{notification:{...notification,data:{route:opaque}}});
  assert.ok(lost);
  assert.deepEqual(actions.splice(0),['close',{type:'filo:open-notice',tag:opaque}]);
  await dispatch('push', {data:{json:()=>payload}});
  assert.deepEqual(actions, []);
}
