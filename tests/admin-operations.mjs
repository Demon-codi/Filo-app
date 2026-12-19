import assert from 'node:assert/strict';

export async function checkAdminOperations(page){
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
