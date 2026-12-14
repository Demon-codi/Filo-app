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
