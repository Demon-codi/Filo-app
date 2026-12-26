import assert from 'node:assert/strict';

// Hold only the pre-submit identity lookup. A disconnect invalidates the slot
// even if the lookup eventually succeeds after reconnection.
export async function checkInterruptedLookup(page){
  await page.evaluate(()=>{
    const auth=authClient.auth,getUser=auth.getUser,from=authClient.from;
    window.lookupWrites=0;
    auth.getUser=async function(){
      auth.getUser=getUser;
      const identity=await getUser.call(this);
      await new Promise(resolve=>{window.finishLookup=resolve;});
      return identity;
    };
    authClient.from=function(table){
      const q=from.call(this,table);
      if(table==='bookings')q.insert=async()=>{window.lookupWrites++;return {error:{code:'23P01'}};};
      return q;
    };
    window.restoreLookup=()=>{authClient.from=from;auth.getUser=getUser;};
  });
  await page.click('#bookingForm button[type=submit]');
  await page.waitForFunction(()=>!!window.finishLookup);
  await page.context().setOffline(true);
  await page.waitForFunction(()=>!navigator.onLine);
  await page.context().setOffline(false);
  await page.waitForFunction(()=>navigator.onLine);
  await page.evaluate(()=>window.finishLookup());
  await page.waitForFunction(()=>window.lookupWrites||(!bookingAttempt&&!document.querySelector('#timeSelect').disabled));
  assert.equal(await page.evaluate(()=>window.lookupWrites),0,'A stale slot was sent after reconnect');
  assert.match(await page.innerText('#dialogDescription'),/No se envió la reserva/);
  assert.match(await page.innerText('#slotStatus'),/Horarios actualizados/);
  await page.evaluate(()=>window.restoreLookup());
  await page.locator('#timeSelect option').nth(1).waitFor({state:'attached'});
  assert.equal(await page.inputValue('#timeSelect'),'');
  await page.locator('#timeSelectChoices button').first().click();
}

function expectedBooking(time){
  return {customer_id:'customer-test',barbershop_id:'test',service_id:'service-test',
    barber_id:'barber-test',appointment_at:time,status:'confirmed'};
}

// Simulate a stalled writer, a stalled first read, then a matching row. Only
// these two controlled requests get a short deadline. A late write result
// must not replace the read-only reconciliation UI with a confirmation.
export async function checkSlowBooking(page){
  await page.evaluate(()=>{
    const from=authClient.from,request=bookingRequest;
    const stalled=new Set();
    window.slowBooking={writes:0,checks:[],aborts:0};
    function hang(name){
      const promise=new Promise(resolve=>{window[name]=resolve;});
      promise.abortSignal=signal=>{
        signal.addEventListener('abort',()=>{window.slowBooking.aborts++;});
        return promise;
      };
      stalled.add(promise);
      return promise;
    }
    bookingRequest=query=>request(query,stalled.has(query)?150:undefined);
    authClient.from=function(table){
      const q=from.call(this,table);
      if(table!=='bookings')return q;
      const filters={};
      q.eq=(key,value)=>{filters[key]=value;return q;};
      q.insert=()=>{window.slowBooking.writes++;return hang('lateBookingWrite');};
      q.maybeSingle=()=>{
        window.slowBooking.checks.push(filters);
        return window.slowBooking.checks.length===1?hang('lateBookingRead'):{data:{id:'matched'}};
      };
      return q;
    };
    window.restoreSlowBooking=()=>{authClient.from=from;bookingRequest=request;};
  });
  const time=await page.inputValue('#timeSelect');
  const submit=page.locator('#bookingForm button[type=submit]');
  await submit.click();
  await page.getByText(/No pudimos verificar tu cita/).waitFor({timeout:5000});
  await page.evaluate(()=>{
    window.lateBookingWrite({error:null});
    window.lateBookingRead({data:{id:'late'}});
  });
  assert.ok(await page.locator('#bookingDialog').isVisible());
  assert.ok(await submit.isHidden());
  assert.ok(await page.locator('#verifyBooking').isEnabled());
  await page.click('#bookingClose');
  await page.locator('.shop-card .primary-button').click();
  await page.getByText('¡Reserva confirmada!').waitFor();
  const filters=expectedBooking(time);
  assert.deepEqual(await page.evaluate(()=>window.slowBooking),{writes:1,checks:[filters,filters],aborts:2});
  await page.evaluate(()=>window.restoreSlowBooking());
  await page.click('#messageClose');
}

// The network can return before the lookup from the previous connection fails.
// Reconcile the same slot once, without sending another booking.
export async function checkInterruptedVerification(page,firstReadMatches){
  await page.evaluate(firstReadMatches=>{
    const from=authClient.from;
    window.interrupted={writes:0,reads:[]};
    authClient.from=function(table){
      const q=from.call(this,table);
      if(table!=='bookings')return q;
      const filters={};
      q.insert=async()=>{window.interrupted.writes++;throw Error('Lost response');};
      q.eq=(key,value)=>{filters[key]=value;return q;};
      q.maybeSingle=async()=>{
        window.interrupted.reads.push(filters);
        if(window.interrupted.reads.length===1){
          await new Promise(resolve=>{window.releaseRead=resolve;});
          if(!firstReadMatches)return {error:{message:'Connection lost'}};
        }
        return {data:{id:'matched'}};
      };
      return q;
    };
    window.restoreVerification=()=>{authClient.from=from;};
  },firstReadMatches);
  const time=await page.inputValue('#timeSelect');
  await page.click('#bookingForm button[type=submit]');
  await page.waitForFunction(()=>!!window.releaseRead);
  await page.context().setOffline(true);
  await page.waitForFunction(()=>!navigator.onLine && !connectionNotice.hidden);
  assert.match(await page.innerText('#dialogDescription'),/Verificaremos tu cita al reconectar/);
  await page.context().setOffline(false);
  await page.waitForFunction(()=>navigator.onLine && connectionNotice.hidden);
  await page.evaluate(()=>window.dispatchEvent(new Event('online')));
  assert.equal(await page.evaluate(()=>window.interrupted.reads.length),1);
  assert.ok(await page.locator('#verifyBooking').isDisabled());
  await page.evaluate(()=>window.releaseRead());
  await page.getByText('¡Reserva confirmada!').waitFor({timeout:5000});
  const filters=expectedBooking(time);
  assert.deepEqual(await page.evaluate(()=>window.interrupted),
    {writes:1,reads:firstReadMatches?[filters]:[filters,filters]});
  await page.evaluate(()=>{window.restoreVerification();delete window.releaseRead;});
  await page.click('#messageClose');
}

// A conflict can be the result of a transport retry after a successful insert.
// A failed lookup proves neither ownership nor the absence of a booking.
export async function checkBookingConflict(page){
  await page.evaluate(()=>{
    const from=authClient.from;
    window.conflict={writes:0,reads:[]};
    authClient.from=function(table){
      const q=from.call(this,table);
      if(table!=='bookings')return q;
      const filters={};
      q.insert=async()=>{window.conflict.writes++;return {error:{code:'23P01'}};};
      q.eq=(key,value)=>{filters[key]=value;return q;};
      q.maybeSingle=async()=>{
        window.conflict.reads.push(filters);
        if(window.conflict.reads.length===1)return {error:{message:'Unavailable'},data:null};
        return {data:{id:'own-appointment'}};
      };
      return q;
    };
    window.restoreConflict=()=>{authClient.from=from;};
  });
  const time=await page.inputValue('#timeSelect');
  const submit=page.locator('#bookingForm button[type=submit]');
  await submit.click();
  await page.getByText(/No pudimos verificar tu cita/).waitFor();
  assert.ok(await submit.isHidden());
  assert.equal(await page.inputValue('#timeSelect'),time);
  await page.click('#verifyBooking');
  await page.getByText('¡Reserva confirmada!').waitFor();
  const filters=expectedBooking(time);
  assert.deepEqual(await page.evaluate(()=>window.conflict),{writes:1,reads:[filters,filters]});
  await page.evaluate(()=>window.restoreConflict());
  await page.click('#messageClose');
}

// PATCH can hang just as POST can. The pending update and its follow-up
// check must not prevent a manual, read-only check or apply a late result.
export async function checkSlowCancellation(page,button){
  await page.evaluate(()=>{
    const from=authClient.from,request=bookingRequest;
    const stalled=new Set();
    window.slowCancel={writes:0,reads:0};
    bookingRequest=query=>request(query,stalled.has(query)?150:undefined);
    authClient.from=function(table){
      const q=from.call(this,table);
      if(table!=='bookings')return q;
      q.update=()=>{
        window.slowCancel.writes++;
        q.then=resolve=>{window.latePatch=()=>resolve({data:[{id:'booking-test',status:'cancelled'}]});};
        stalled.add(q);
        return q;
      };
      q.maybeSingle=()=>{
        if(++window.slowCancel.reads>1)return {data:{id:'booking-test',status:'confirmed'}};
        const read=new Promise(resolve=>{window.lateCheck=()=>resolve({data:{id:'booking-test',status:'cancelled'}});});
        stalled.add(read);
        return read;
      };
      return q;
    };
    window.restoreSlowCancel=()=>{authClient.from=from;bookingRequest=request;};
  });
  page.once('dialog',d=>d.accept());
  await button.click();
  await page.getByText(/No se pudo comprobar la cancelación/).waitFor({timeout:5000});
  const verify=page.getByRole('button',{name:'Verificar cancelación'});
  await verify.click();
  await page.getByText(/La cita sigue confirmada/).waitFor();
  await page.evaluate(()=>{window.latePatch();window.lateCheck();window.restoreSlowCancel();});
  assert.deepEqual(await page.evaluate(()=>window.slowCancel),{writes:1,reads:2});
  assert.ok(await page.getByText(/La cita sigue confirmada/).isVisible());
  assert.equal(await page.getByText('Cancelación confirmada.').count(),0);
  await page.click('#messageClose');
  await page.click('[data-view="bookings"]');
  await button.waitFor();
}

// Simulate a stalled read without slowing down the rest of the browser suite.
export async function checkReadRetries(page){
  await page.evaluate(async()=>{
    const from=authClient.from,rpc=authClient.rpc,request=bookingRequest;
    let stalledCatalog=true;
    const stalled=new Set();
    window.retryCounts={writes:0,queries:0,openings:0};
    function delay(key){
      const promise=new Promise(resolve=>{window[key]=resolve;});
      stalled.add(promise);
      return promise;
    }
    bookingRequest=(query,ms)=>request(query,stalled.has(query)?100:ms);
    authClient.from=function(table){
      const q=from.call(this,table);
      if(table==='barbershops'&&stalledCatalog){
        stalledCatalog=false;
        q.order=()=>delay('finishCatalog');
      }
      if(table==='services'&&++window.retryCounts.openings===1){
        q.then=resolve=>resolve({error:{message:'Service lookup failed'}});
      }
      if(table==='bookings')q.insert=async()=>{window.retryCounts.writes++;return {error:{}};};
      return q;
    };
    authClient.rpc=function(name,...args){
      if(name==='filo_available_slots'){
        const n=++window.retryCounts.queries;
        if(n===1)return delay('finishSlots');
        if(n===2)return Promise.resolve({error:{message:'Unavailable'}});
        if(n===4)return Promise.resolve({data:[{slot:'2030-01-01T13:15:00Z'}]});
      }
      return rpc.call(this,name,...args);
    };
    window.restoreRetryFixture=()=>{authClient.from=from;authClient.rpc=rpc;bookingRequest=request;};
    await loadCatalog();
  });
  try{
    await page.locator('#shopList').getByRole('button',{name:'Reintentar',exact:true}).click();
    const reserve=page.locator('.shop-card .primary-button');
    await reserve.waitFor();
    await page.evaluate(()=>window.finishCatalog({data:[]}));
    await reserve.click();
    const reopen=page.getByRole('button',{name:'Volver a abrir el formulario',exact:true});
    await reopen.waitFor();
    assert.match(await page.innerText('#messageBody'),/No se envió la reserva/);
    assert.ok(await page.locator('#bookingDialog').isHidden());
    assert.deepEqual(await page.evaluate(()=>window.retryCounts),{writes:0,queries:0,openings:1});
    await reopen.click();
    const retry=page.getByRole('button',{name:'Reintentar horarios'});
    const submit=page.locator('#bookingForm button[type=submit]');
    await retry.waitFor();
    assert.equal(await page.innerText('#dialogShopName'),'Barbería Ávila');
    const date=await page.inputValue('#dateInput');
    assert.ok(await submit.isDisabled());
    await retry.click();
    await retry.waitFor();
    assert.match(await page.innerText('#slotStatus'),/No se pudieron cargar/);
    assert.ok(await page.locator('#timeSelect').isDisabled());
    await retry.click();
    await page.locator('#timeSelect option').nth(1).waitFor({state:'attached'});
    assert.equal(await page.inputValue('#dateInput'),date);
    assert.ok(await retry.isHidden());
    assert.match(await page.innerText('#slotStatus'),/Horarios actualizados/);
    assert.ok(await submit.isDisabled());
    await page.locator('#timeSelectChoices button').first().click();
    const slot=await page.inputValue('#timeSelect');
    await page.evaluate(()=>window.finishSlots({data:[]}));
    assert.equal(await page.inputValue('#timeSelect'),slot);
    assert.ok(await submit.isEnabled());
    assert.equal(await page.textContent('#slotStatus'),'');
    const tomorrow=new Date(Date.parse(date)+86400000).toISOString().slice(0,10);
    await page.locator('#dateInput').evaluate((input,value)=>{
      input.value=value;
      input.dispatchEvent(new Event('change'));
    },tomorrow);
    await page.locator('#slotStatus').filter({hasText:/Sin horarios disponibles/}).waitFor();
    assert.ok(await submit.isDisabled());
    assert.ok(await retry.isHidden());
    assert.equal(await page.inputValue('#timeSelect'),'');
    assert.deepEqual(await page.evaluate(()=>window.retryCounts),{writes:0,queries:4,openings:2});
    await page.click('#bookingClose');
  }finally{await page.evaluate(()=>window.restoreRetryFixture());}
}
