// Against a local --devices instance only. Never target the public app or a remote database.
import {chromium,webkit} from 'playwright';
import assert from 'node:assert/strict';

const origin='http://127.0.0.1:3000';
const engine=process.env.FILO_BROWSER||'chromium';
const lostResponse=process.env.FILO_LAB_DROP_BOOKING==='1';
const browser=await ({chromium,webkit}[engine]).launch();
const errors=[];
const day=new Date(Date.now()+4*86400000).toISOString().slice(0,10);
async function launch(role){
  const page=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:390,height:844}});
  page.setDefaultTimeout(18000);
  page.on('pageerror',err=>errors.push(err.name));
  page.on('request',req=>{if(new URL(req.url()).origin!==origin)errors.push('External request');});
  page.on('response',res=>{
    // A browser may transparently retry the dropped POST on a fresh socket.
    // Validate this exact response below, including its PostgreSQL error code.
    if(lostResponse&&role==='customer'&&res.request().method()==='POST'&&
      new URL(res.url()).pathname==='/filo-lab/rest/v1/bookings'&&res.status()===400)return;
    if(res.status()>=400)errors.push(res.status()+' '+new URL(res.url()).pathname);
  });
  await page.goto(origin);
  assert.equal(page.url(),origin+'/filo-lab/');
  await page.locator('.shop-card').nth(1).waitFor();
  assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth));
  await page.locator('[data-view="account"]').click();
  assert.ok(await page.locator('#authEmail').isHidden());
  await page.locator('[data-demo="'+role+'"]').click();
  await page.locator('#logoutBtn').waitFor();
  return page;
}
try{
  const customer=await launch('customer');
  await customer.locator('#accountClose').click();
  const owner=await launch('owner');
  await customer.locator('.shop-card').filter({hasText:'FILO Laboratorio'}).locator('.primary-button').click();
  const date=customer.locator('#dateInput');
  await date.fill(day);
  await date.dispatchEvent('change');
  await customer.locator('#timeSelect option').nth(1).waitFor({state:'attached'});
  await customer.locator('#timeSelectChoices button').first().click();
  const bookings=[];
  const trace=req=>{
    const url=new URL(req.url());
    if(url.pathname==='/filo-lab/rest/v1/bookings')bookings.push(req);
  };
  customer.on('request',trace);
  await customer.locator('#bookingForm [type=submit]').click();
  await customer.getByText('¡Reserva confirmada!').waitFor();
  customer.off('request',trace);
  if(lostResponse){
    assert.deepEqual(bookings.map(req=>req.method()),['POST','GET']);
    const result=await bookings[0].response();
    if(result){
      assert.equal(result.status(),400);
      assert.equal((await result.json()).code,'23P01');
    }else assert.ok(bookings[0].failure(),'Expected a lost response');
    const lookup=new URL(bookings[1].url()).searchParams;
    const payload=bookings[0].postDataJSON();
    for(const key of ['customer_id','barbershop_id','barber_id','service_id','appointment_at']){
      assert.ok(payload[key]&&lookup.get(key)==='eq.'+payload[key],key);
    }
    assert.equal(lookup.get('status'),'eq.confirmed');
    console.log(engine,result?'conflict':'lost response','recovered with one UI submit and one matching read');
  }
  await customer.locator('#messageClose').click();
  if(lostResponse){
    await customer.locator('[data-view="bookings"]').click();
    const time=bookings[0].postDataJSON().appointment_at;
    const displayed=await customer.evaluate(at=>new Date(at).toLocaleString('es-VE',
      {timeZone:'America/Caracas',dateStyle:'medium',timeStyle:'short'}),time);
    const card=customer.locator('#messageBody > span').filter({hasText:displayed}).filter({hasText:'FILO Laboratorio'});
    await card.getByText('Confirmada',{exact:true}).waitFor();
    assert.equal(await card.count(),1);
    await customer.locator('#messageClose').click();
  }
  await owner.locator('#businessBtn').click();
  await owner.fill('#agendaDay',day);
  await owner.dispatchEvent('#agendaDay','change');
  await owner.selectOption('#agendaStatus','confirmed');
  const cancel=owner.locator('#businessList').getByRole('button',{name:'Cancelar',exact:true});
  owner.once('dialog',d=>d.accept());
  await cancel.click();
  await owner.locator('#businessStatus').getByText(/^0 citas/).waitFor();
  await customer.locator('#notificationsBtn').click();
  const item=customer.locator('#notificationsList article').first();
  await item.getByText('Reserva cancelada').waitFor();
  await item.getByRole('button',{name:'Marcar como leído'}).click();
  await item.getByText(/^Leído/).waitFor();
  await customer.locator('#notificationsClose').click();
  await customer.locator('[data-view="account"]').click();
  await customer.locator('#logoutBtn').click();
  await customer.locator('[data-demo=customer]').waitFor();
  assert.deepEqual(errors,[]);
  console.log(engine,'two profiles, booking, owner cancellation, notification, logout passed');
  if(engine==='chromium'){
    await customer.waitForFunction(()=>navigator.serviceWorker.controller);
    const cached=await customer.evaluate(async()=>{
      const keys=await caches.keys();
      return (await (await caches.open(keys[0])).keys()).map(req=>new URL(req.url).pathname);
    });
    assert.ok(cached.includes('/filo-lab/sdk.js'));
    assert.ok(cached.every(path=>!path.includes('/v1/')&&!path.includes('login')));
    await customer.context().setOffline(true);
    await customer.reload();
    await customer.getByText(/^Conexión no disponible\. Necesitas Internet/).waitFor();
    await customer.context().setOffline(false);
    await customer.locator('.shop-card').nth(1).waitFor();
    console.log(engine,'local SDK, offline shell and reconnect passed');
  }
}finally{
  if(errors.length)console.error(errors.slice(0,5));
  await browser.close();
}
