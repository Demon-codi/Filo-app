import assert from 'node:assert/strict';

// Exercise the lab UI only. No credentials are submitted to an external portal.
export async function checkDeviceLogin(page){
  const login=page.locator('[data-demo=customer]');
  const status=page.locator('#accountStatus');
  const back=status.getByRole('link',{name:'Volver al portal privado'});
  const url=new URL('./login',page.url()).href;
  const original=page.url();
  await page.locator('[data-view=account]').click();
  let requests=0;
  for(const [code,expected] of [
    [403,/Acceso rechazado/],[429,/Demasiados intentos/],[503,/servicio de prueba/],
    [200,/portal no devolvió/],['malformed',/no se pudo verificar/],['offline',/contactar/]
  ]){
    await page.route(url,route=>{
      requests++;
      if(code==='offline')return route.abort();
      if(code==='malformed')return route.fulfill({json:{unexpected:'private detail'}});
      return route.fulfill({status:code,contentType:'text/html',body:'private detail'});
    },{times:1});
    await login.click();
    await status.filter({hasText:expected}).waitFor();
    assert.doesNotMatch(await status.textContent(),/private detail/);
    assert.equal(await back.getAttribute('href'),'/');
    assert.equal(await login.isEnabled(),true);
    assert.equal(page.url(),original);
  }
  assert.equal(requests,6);
  const root=page.waitForRequest(r=>r.url()===new URL('/',original).href&&r.method()==='GET');
  await back.click();
  await root;
  await page.locator('[data-view=account]').waitFor();
  assert.equal(page.url(),original);
}
