import assert from 'node:assert/strict';

export async function checkLoadReport(page,enableSdk){
  const address='http://127.0.0.1:8765/?medir=1';
  const report=page.locator('#loadReport');
  const requests=[];
  const trace=request=>requests.push([request.method(),request.resourceType()]);
  page.on('request',trace);
  try{
    await page.goto(address);
    await report.getByText('Sin medición').waitFor();
    assert.doesNotMatch(await report.innerText(),/Catálogo listo/);
    enableSdk(true);
    await page.setViewportSize({width:320,height:700});
    await page.goto(address);
    const result=report.getByRole('heading',{name:/Catálogo listo en \d+,\d{2} s/});
    await result.waitFor();
    assert.ok(await page.locator('.shop-card .primary-button').isEnabled());
    assert.match(await report.innerText(),/Transferencia (parcial|no disponible)/);
    assert.equal(await report.evaluate(el=>el.scrollWidth<=el.clientWidth),true);
    assert.ok(await report.locator('button').evaluateAll(buttons=>buttons.every(b=>b.offsetHeight>=44)));
    await Promise.all([
      page.waitForEvent('load'),
      report.getByRole('button',{name:'Volver a medir'}).click()
    ]);
    await result.waitFor();
    assert.equal(await page.evaluate(()=>window.testBookingInserts),0);
    assert.ok(await page.evaluate(()=>!localStorage.length&&!sessionStorage.length));
    assert.ok(requests.every(([method,type])=>method==='GET'&&!['fetch','xhr','ping'].includes(type)));
    await report.getByRole('button',{name:'Cerrar'}).click();
    assert.equal(await report.count(),0);
    await page.goto(address+'#otra-vista');
    await page.reload();
    await page.locator('.shop-card').waitFor();
    assert.equal(await report.count(),0);
  }finally{
    page.off('request',trace);
    await page.setViewportSize({width:390,height:844});
    enableSdk(false);
  }
}
