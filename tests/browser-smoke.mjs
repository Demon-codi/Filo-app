import { chromium, webkit } from 'playwright';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
const server=spawn('python3',['-m','http.server','8765','--bind','127.0.0.1'],{stdio:'ignore'});
let browser;
try {
 for(let i=0;i<50;i++){try{if((await fetch('http://127.0.0.1:8765/')).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await (process.env.FILO_BROWSER==='webkit'?webkit:chromium).launch();
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
 const url=new URL(route.request().url());
 if(url.hostname==='127.0.0.1')return route.continue();
 if(url.hostname==='cdn.jsdelivr.net')return route.fulfill({contentType:'application/javascript',body:`let user=null;const shop={id:'test',name:'Barbería Ávila',address:'Centro',city:'Maturín',description:'Prueba',services:[{name:'Degradado',active:true}]};window.supabase={createClient:()=>({auth:{getUser:async()=>({data:{user}}),onAuthStateChange:()=>({}),signInWithPassword:async()=>({data:{session:{user:user={id:'customer-test',email:'test@example.com'}}},error:null}),signOut:async()=>{user=null;return {error:null}}},from:(table)=>{const q={select(){return this},eq(){return this},order(){return this},limit(){return this},is(){return this},single(){return Promise.resolve({data:{role:'customer'},error:null})},then(resolve){return Promise.resolve({data:table==='barbershops'?[shop]:[],count:0,error:null}).then(resolve)}};return q}})};`});
 return route.abort();
 });
 await page.goto('http://127.0.0.1:8765/');
 await page.locator('.shop-card').waitFor();
 assert.equal(await page.locator('.shop-card').count(),1);
 await page.locator('#shopSearch').fill('avila');
 await page.waitForTimeout(250);
 assert.equal(await page.locator('.shop-card').count(),1);
 await page.locator('#serviceSearch').fill('inexistente');
 await page.getByText('No encontramos barberías con esos filtros.').waitFor();
 await page.locator('[data-view="bookings"]').click();
 await page.locator('#accountDialog[open]').waitFor();
 await page.locator('#accountClose').click();
 assert.equal(await page.locator('#accountDialog[open]').count(),0);
 await page.locator('[data-view="account"]').click();
 await page.locator('#authEmail').fill('test@example.com');
 await page.locator('#authPassword').fill('test-password-123');
 await page.locator('#authForm button[value="login"]').click();
 await page.locator('#logoutBtn').waitFor();
 await page.locator('#accountClose').click();
 await page.locator('[data-view="bookings"]').click();
 await page.getByText('Todavía no tienes citas.').waitFor();
 await page.locator('#messageClose').click();
 await page.locator('[data-view="favorites"]').click();
 await page.getByText('Todavía no tienes favoritas.').waitFor();
 await page.locator('#messageClose').click();
 await page.locator('[data-view="account"]').click();
 await page.locator('#logoutBtn').click();
 await page.locator('#authForm').waitFor();
 assert.deepEqual(errors,[]);
 console.log('Browser smoke checks passed: catalog, accent search, service filter, guest account gate and dialog close.');
} finally {await browser?.close();server.kill();}
