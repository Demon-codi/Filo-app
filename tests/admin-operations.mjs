import assert from 'node:assert/strict';
async function checkPaymentQuote(page){
 const lookup=page.locator('#paymentLookup summary');
 await page.evaluate(()=>{
  const from=authClient.from;
  window.restoreRates=()=>{authClient.from=from;};
  window.rateDays=[];
  authClient.from=function(table){
   if(table!=='exchange_rates')return from.call(this,table);
   return {select(){return this;},eq(key,day){
    if(key!=='value_date')throw Error(key);
    window.rateDays.push(day);
    return {maybeSingle(){
     const data={value_date:day,ves_per_usd:20,source_url:'https://bcv.today/api/v1/rate.json'};
     if(day==='2020-01-01')return new Promise(resolve=>{window.finishRate=()=>resolve({data});});
     if(day==='2020-01-02')data.value_date='2020-01-01';
     if(day==='2020-01-03')return {error:true};
     if(day==='2020-01-04')data.ves_per_usd=-1;
     return {data};
    }};
   }};
  };
 });
 try{
  await lookup.click();
  const quote=page.locator('#paymentQuote');
  await quote.filter({hasText:/BCV.today .*secundaria.*100,00/}).waitFor();
  assert.deepEqual(await page.evaluate(()=>window.rateDays[0]===todayVE()),true);
  const choose=day=>page.fill('#paymentDay',day);
  await choose('2099-01-01');
  assert.match(await quote.textContent(),/anterior/);
  assert.equal(await page.evaluate(()=>window.rateDays.length),1);
  await choose('2020-01-01');
  await choose('2020-01-02');
  await page.evaluate(()=>window.finishRate());
  assert.match(await quote.textContent(),/Sin tasa/);
  const manual=page.locator('#paymentLookup input[inputmode=decimal]');
  await manual.fill('20,50');
  await manual.press('Enter');
  await page.getByText(/Cálculo manual del 02.01.2020 .*102,50/).waitFor();
  assert.equal(await manual.evaluate(input=>input.form),null);
  await choose('2020-01-03');
  assert.equal(await manual.inputValue(),'');
  assert.match(await quote.textContent(),/No se pudo/);
  await choose('2020-01-04');
  assert.match(await quote.textContent(),/Sin tasa/);
  await choose('2020-01-01');
  await lookup.click();
  await page.evaluate(()=>window.finishRate());
  await page.waitForFunction(()=>!document.querySelector('#paymentQuote').textContent);
  assert.equal(await page.inputValue('#renewAmount'),'100');
  assert.equal(await page.inputValue('#renewReference'),'0000123456');
 }finally{await page.evaluate(()=>window.restoreRates());}
}


export async function checkAdminOperations(page){
  await checkPaymentQuote(page);
  const rate=page.locator('#rateForm button');
  const renewal=page.locator('#renewalForm button');
  const status=page.locator('#rateStatus');
  async function submit(button){
    page.once('dialog',dialog=>dialog.accept());
    await button.click();
  }
  async function submitBoth(amount){
    await page.fill('#rateDate','2030-01-02');
    await page.fill('#rateValue',amount);
    await submit(rate);
    await page.fill('#renewAmount','100');
    await page.fill('#renewReference','simulada-'+amount);
    await submit(renewal);
    await page.waitForFunction(()=>window.pendingAdminCalls.length===2);
  }
  await page.locator('#adminDialog summary').filter({hasText:'Tasa oficial BCV'}).click();
  await page.evaluate(()=>{
    const rpc=authClient.rpc;
    window.pendingAdminCalls=[];
    authClient.rpc=function(name,...args){
      if(['filo_record_exchange_rate','filo_record_renewal'].includes(name)){
        return new Promise(resolve=>window.pendingAdminCalls.push({name,resolve}));
      }
      return rpc.call(this,name,...args);
    };
    window.restoreAdminRpc=()=>{authClient.rpc=rpc;};
    window.resolveAdminCalls=async error=>{
      for(const call of window.pendingAdminCalls.splice(0))call.resolve({error});
      await new Promise(resolve=>setTimeout(resolve,0));
    };
  });
  await page.evaluate(()=>{
    const mfa=authClient.auth.mfa,original=mfa.getAuthenticatorAssuranceLevel;
    mfa.getAuthenticatorAssuranceLevel=async()=>{
      mfa.getAuthenticatorAssuranceLevel=original;
      return {data:{currentLevel:'aal1'}};
    };
  });
  await page.fill('#rateDate','2030-01-02');
  await page.fill('#rateValue','10');
  await submit(rate);
  await status.filter({hasText:'No se pudo confirmar el registro'}).waitFor();
  assert.equal(await page.evaluate(()=>window.pendingAdminCalls.length),0);
  assert.equal(await page.inputValue('#rateValue'),'10');
  await submitBoth('11');
  assert.ok(await rate.isDisabled());
  assert.ok(await renewal.isDisabled());
  await page.keyboard.press('Escape');
  await page.locator('#adminDialog').waitFor({state:'hidden'});
  await page.locator('[data-view="account"]').click();
  await page.locator('#adminBtn').click();
  await renewal.waitFor();
  assert.equal(await page.inputValue('#rateDate'),'');
  assert.equal(await page.inputValue('#rateValue'),'');
  assert.equal(await status.textContent(),'');
  assert.ok(await rate.isEnabled());
  assert.ok(await renewal.isEnabled());
  await page.evaluate(()=>{
    window.olderCalls=window.pendingAdminCalls.splice(0);
  });
  await submitBoth('22');
  await page.evaluate(async()=>{
    for(const call of window.olderCalls)call.resolve({error:null});
    await new Promise(resolve=>setTimeout(resolve,0));
  });
  assert.equal(await page.inputValue('#rateValue'),'22');
  assert.equal(await page.inputValue('#renewReference'),'simulada-22');
  assert.equal(await status.textContent(),'Registrando la tasa…');
  assert.ok(await rate.isDisabled());
  assert.ok(await renewal.isDisabled());
  await page.evaluate(()=>window.resolveAdminCalls({code:'23505'}));
  assert.equal(await status.textContent(),'Ya existe una tasa para esa fecha.');
  assert.equal(await page.inputValue('#rateValue'),'22');
  assert.ok(await renewal.isEnabled());
  await submit(rate);
  await page.waitForFunction(()=>window.pendingAdminCalls.length===1);
  await page.evaluate(async()=>{
    await window.resolveAdminCalls(null);
    window.restoreAdminRpc();
  });
  assert.equal(await status.textContent(),'Tasa registrada correctamente.');
  assert.equal(await page.inputValue('#rateValue'),'');
  assert.ok(await rate.isEnabled());
}
