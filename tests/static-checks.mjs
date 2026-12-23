import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {checkWorkerInstall,checkWorkerCache,checkWorkerNotifications} from './worker-cache.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const app=read('app.js'),html=read('index.html'),worker=read('sw.js');
new vm.Script(app,{filename:'app.js'});
// Keep the optional PostgREST benchmark aligned with the actual catalog request.
const catalogRequest=read('tests/lab/catalog-rest.mjs').match(/client(\.from\("barbershops"\)[^;]+);/)?.[1];
assert.ok(catalogRequest && app.includes('authClient'+catalogRequest),'Update the catalog benchmark with loadCatalog');
const workerScript=new vm.Script(worker,{filename:'sw.js'});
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
const sdk=html.match(/src="(https:\/\/cdn\.jsdelivr\.net[^"]+supabase\.js)"/)?.[1];
assert.ok(sdk&&worker.includes('const SDK="'+sdk+'"'),'Worker must use the same SDK as the app');
const sri=html.match(/integrity="(sha384-[a-zA-Z0-9+/]{64})"/)?.[1];
assert.ok(sri&&worker.includes('integrity:"'+sri+'"'),'Offline and online SDK integrity must match');
for(const [,asset] of html.matchAll(/href="((?:fonts|icons)\/[^"]+|styles\.css[^"]*)"/g)){
 assert.ok(assets.includes('./'+asset),'Missing offline resource '+asset);
}
const manifest=JSON.parse(read('manifest.webmanifest'));
for(const size of [180,192,512]){
 const name='icons/filo-'+size+'.png';
 if(size===180)assert.ok(html.includes('rel="apple-touch-icon" sizes="180x180" href="'+name+'"'));
 else assert.ok(manifest.icons.some(i=>i.src===name&&i.sizes===size+'x'+size&&i.type==='image/png'));
 assert.ok(assets.includes('./'+name));
 const png=readFileSync(new URL('../'+name,import.meta.url));
 assert.equal(png.toString('ascii',1,4),'PNG');
 assert.equal(png.readUInt32BE(16),size);
 assert.equal(png.readUInt32BE(20),size);
}
await import('./lab/device-policy.mjs');
await import('./lab/push/check.mjs');
await import('./lab/push/client-check.mjs');
await import('./lab/push/watch-check.mjs');
await import('./lab/push/pair-check.mjs');
await import('./lab/push/replay-check.mjs');
await checkWorkerInstall(workerScript,html);
await checkWorkerCache(workerScript);
await checkWorkerNotifications(workerScript);
console.log('FILO static, offline cache and notification checks passed');

// The administrator must see the most urgent requests first, including manual requests.
{
 const code=app.slice(app.indexOf('function deletionSummary('),app.indexOf('privacyQueueButton.onclick='));
 const ctx={};
 vm.runInNewContext(code,ctx);
 const time=hours=>new Date(Date.now()+hours*3600000).toISOString();
 const label=fields=>ctx.deletionSummary({user_id:'test',requested_at:time(-1),respond_by:time(719),automatic_v1:true,...fields});
 assert.match(label({automatic_v1:false}),/^Solicitud manual/);
 assert.match(label({}),/^Puede retirarse/);
 assert.match(label({requested_at:time(-169)}),/^Pendiente de procesamiento/);
 assert.match(label({respond_by:time(3),review_reason:'linked_review'}),/^Prioritaria · Reseña vinculada/);
 assert.match(label({respond_by:time(-3),review_reason:'active_booking'}),/^Plazo vencido · Cita activa/);
 assert.match(label({review_reason:'technical_review'}),/^Error técnico/);
 assert.match(app,/\.order\("respond_by"\)\.limit\(100\)/);
}
