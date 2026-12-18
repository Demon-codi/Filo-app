import assert from 'node:assert/strict';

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
    caches: {open: async () => cache},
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
    assert.deepEqual(writes.splice(0), [[index, 'public shell']]);
  }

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
  assert.deepEqual(writes, []);
}

// Drive the push handlers without requesting permission or sending real notifications.
export async function checkWorkerNotifications(worker) {
  const scope = 'https://filo.example/Filo-app/';
  const handlers = new Map();
  const actions = [];
  const windows = [{url: 'https://filo.example/other/', focus: () => actions.push('other')}];
  let notice;
  worker.runInNewContext({
    URL, TextEncoder, crypto,
    self: {
      registration: {
        scope,
        async showNotification(title, options) { notice = {title, ...options}; }
      },
      addEventListener(name, listener) { handlers.set(name, listener); }
    },
    clients: {
      async matchAll() { return windows; },
      async openWindow(url) { actions.push(url); }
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
  assert.equal(notice.body, payload.body);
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
  assert.ok(opaque);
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
  windows.push({url: scope + 'index.html', focus: () => actions.push('focus')});
  await dispatch('notificationclick', {notification});
  assert.deepEqual(actions, ['close', 'focus']);
}
