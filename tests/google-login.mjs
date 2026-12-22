// Only the integrity-pinned SDK may be downloaded. Browser requests are local fixtures.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {chromium,webkit} from 'playwright';

const base='https://demon-codi.github.io/Filo-app/';
const callback=base+'google.html';
const html=readFileSync('index.html','utf8');
const sdkUrl=html.match(/src="(https:\/\/cdn\.jsdelivr\.net[^"]+supabase\.js)"/)[1];
const sdk=process.env.FILO_SDK?readFileSync(process.env.FILO_SDK):Buffer.from(
  await (await fetch(sdkUrl,{signal:AbortSignal.timeout(20000)})).arrayBuffer());
const integrity='sha384-'+createHash('sha384').update(sdk).digest('base64');
for(const file of ['index.html','google.html'])assert.ok(readFileSync(file,'utf8').includes(integrity));
const [,project,key]=readFileSync('app.js','utf8').match(/createClient\("([^"]+)","([^"]+)"\)/);
const google=readFileSync('google.js','utf8');
assert.ok(google.includes(project)&&google.includes(key));
const engine=process.env.FILO_BROWSER==='webkit'?webkit:chromium;
const browser=await engine.launch(process.env.FILO_CHROMIUM?{executablePath:process.env.FILO_CHROMIUM}:{});
try{
 const page=await browser.newPage({viewport:{width:320,height:650},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 page.setDefaultTimeout(18000);
 let enabled=false,cancel=true,starts=0,exchanges=0,challenge;
 const errors=[];
 page.on('pageerror',e=>errors.push(e.name));
 const user={id:'00000000-0000-4000-8000-000000000099',email:'customer@filo.example',role:'authenticated',app_metadata:{provider:'google'},user_metadata:{}};
 await page.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url()),path=url.pathname;
  const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':req.headers()['access-control-request-headers']||'*'};
  if(req.method()==='OPTIONS')return route.fulfill({headers,status:204});
  if(url.href===sdkUrl)return route.fulfill({headers,body:sdk,contentType:'application/javascript'});
  if(url.href.startsWith(base)){
   const file=path.slice('/Filo-app/'.length)||'index.html';
   if(['index.html','app.js','google.html','google.js','styles.css'].includes(file))return route.fulfill({path:file});
   return route.abort();
  }
  if(url.origin!==project){errors.push('unexpected origin');return route.abort();}
  if(path==='/auth/v1/settings')return route.fulfill({headers,json:{external:{google:enabled}}});
  if(path==='/auth/v1/authorize'){
   starts++;
   assert.equal(url.searchParams.get('redirect_to'),callback);
   assert.equal(url.searchParams.get('provider'),'google');
   assert.equal(url.searchParams.get('prompt'),'select_account');
   challenge=url.searchParams.get('code_challenge');
   assert.ok(challenge);
   // Playwright does not route subsequent requests of a 302 chain.
   const target=callback+(cancel?'?error=access_denied&error_description=PRIVATE_TEST':'?code=synthetic');
   return route.fulfill({contentType:'text/html',body:'<script>location.replace('+JSON.stringify(target)+')</script>'});
  }
  if(path==='/auth/v1/token'){
   exchanges++;
   assert.equal(url.searchParams.get('grant_type'),'pkce');
   assert.ok(req.postDataJSON().code_verifier);
   assert.equal(req.postDataJSON().auth_code,'synthetic');
   return route.fulfill({headers,json:{user,access_token:'synthetic-access',refresh_token:'synthetic-refresh',expires_in:3600,token_type:'bearer'}});
  }
  if(path==='/auth/v1/user')return route.fulfill({headers,json:user});
  if(path.startsWith('/rest/v1/')&&['GET','HEAD'].includes(req.method()))return route.fulfill({headers,json:path.endsWith('profiles')?{role:'customer'}:[]});
  errors.push(req.method()+' '+path);
  return route.abort();
 });
 const account=page.locator('[data-view="account"]'),login=page.locator('#googleLogin');
 await page.goto(callback+'?code=unexpected');
 await page.getByText(/No se completó/).waitFor();
 assert.equal(page.url(),callback);
 assert.equal(exchanges,0);
 await page.goto(base);
 const settings=page.waitForResponse(r=>r.url()===project+'/auth/v1/settings');
 await account.click();
 await settings;
 assert.ok(await login.isHidden());
 assert.ok(await page.locator('#authEmail').isVisible());
 enabled=true;
 await page.locator('#accountClose').click();
 await account.click();
 await login.waitFor();
 assert.ok(await login.evaluate(b=>b.offsetHeight>=44&&b.getBoundingClientRect().right<=innerWidth));
 await login.click();
 await page.getByText(/No se completó/).waitFor();
 assert.equal(page.url(),callback);
 assert.doesNotMatch(await page.innerText('body'),/PRIVATE_TEST/);
 assert.equal(exchanges,0);
 cancel=false;
 const exchange=page.waitForResponse(r=>r.url().includes('/auth/v1/token'));
 await page.getByText('Volver a FILO').click();
 await account.click();
 await login.click();
 await exchange;
 await page.waitForURL(base);
 await account.click();
 await page.locator('#applyShopBtn').waitFor();
 assert.ok(await login.isHidden());
 assert.ok(await page.locator('#adminBtn').isHidden());
 assert.deepEqual([starts,exchanges],[2,1]);
 assert.deepEqual(errors,[]);
 console.log('Google simulated: provider off, missing state, cancellation, PKCE, customer session passed');
}finally{await browser.close();}
