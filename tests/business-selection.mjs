import assert from 'node:assert/strict';

export async function checkBusinessSelection(page){
  await page.waitForFunction(()=>document.querySelector('#hoursBarber').value==='barber-test');
  await page.evaluate(()=>{
    const original=authClient.from;
    window.scheduleWrites=[];
    authClient.from=function(table){
      const query=original.call(this,table);
      if(table==='services' && document.querySelector('#businessShop').value==='second'){
        query.then=resolve=>resolve({error:{code:'unavailable'}});
      }
      if(table==='barber_hours'){
        query.gt=()=>{
          return new Promise(resolve=>{window.finishOverlapCheck=()=>resolve({data:[]});});
        };
        query.insert=async row=>{window.scheduleWrites.push(row.barber_id);return {error:null};};
      }
      return query;
    };
    window.restoreBusinessFixture=()=>{authClient.from=original;};
    document.querySelector('#businessShop').add(new Option('Segundo local','second'));
    document.querySelector('#blockReason').value='Pausa del primero';
    document.querySelector('#newBarber').value='Borrador del primero';
    document.querySelector('#hoursOpen').value='08:00';
    document.querySelector('#hoursClose').value='10:00';
    document.querySelector('#hoursForm').requestSubmit();
  });
  await page.waitForFunction(()=>!!window.finishOverlapCheck);
  const shop=page.locator('#businessShop');
  await shop.selectOption('second');
  await page.waitForFunction(()=>document.querySelector('#catalogStatus').textContent==='No se pudo cargar el catálogo.');
  for(const id of ['hoursBarber','hoursOpen','hoursClose','blockReason','newBarber']){
    assert.equal(await page.inputValue('#'+id),'',id);
  }
  for(const id of ['hoursList','blocksList'])assert.equal(await page.textContent('#'+id),'');
  for(const id of ['hoursForm','blocksForm'])assert.ok(await page.locator('#'+id+' button').isDisabled());
  await shop.selectOption('test');
  await page.waitForFunction(()=>document.querySelector('#hoursBarber').value==='barber-test');
  await page.evaluate(async()=>{
    window.finishOverlapCheck();
    await new Promise(resolve=>setTimeout(resolve,0));
    window.restoreBusinessFixture();
  });
  assert.deepEqual(await page.evaluate(()=>window.scheduleWrites),[]);
  for(const id of ['hoursForm','blocksForm'])assert.ok(await page.locator('#'+id+' button').isEnabled());
}
