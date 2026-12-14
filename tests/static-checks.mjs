import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const app=read('app.js'),html=read('index.html'),worker=read('sw.js');
new vm.Script(app,{filename:'app.js'});
new vm.Script(worker,{filename:'sw.js'});
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
assert.equal(new Set(ids).size,ids.length,'Duplicate HTML IDs');
for(const m of app.matchAll(/\$\("#([^"]+)"\)/g))assert.ok(ids.includes(m[1]),'Missing HTML ID: '+m[1]);
// A missing local asset causes cache.addAll() to reject the entire installation.
const assetList=worker.match(/\bconst\s+ASSETS\s*=\s*(\[[^\]]*\])/);
assert.ok(assetList,'Missing offline asset list');
const assets=JSON.parse(assetList[1]);
const version=html.match(/app\.js\?v=\d+/)?.[0];
assert.ok(version&&assets.includes('./'+version),'App and worker versions must match');
for(const path of assets)assert.ok(read(path==='./'?'index.html':path).length,'Empty offline asset: '+path);
console.log('FILO static checks passed');
