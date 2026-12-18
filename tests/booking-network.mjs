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
  await page.evaluate(()=>window.restoreLookup());
  await page.locator('#timeSelect option').nth(1).waitFor({state:'attached'});
  assert.equal(await page.inputValue('#timeSelect'),'');
  await page.selectOption('#timeSelect',{index:1});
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
  const filters={customer_id:'customer-test',barbershop_id:'test',service_id:'service-test',
    barber_id:'barber-test',appointment_at:time,status:'confirmed'};
  assert.deepEqual(await page.evaluate(()=>window.slowBooking),{writes:1,checks:[filters,filters],aborts:2});
  await page.evaluate(()=>window.restoreSlowBooking());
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
