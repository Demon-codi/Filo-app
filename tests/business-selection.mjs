import assert from 'node:assert/strict';

export async function checkBusinessSelection(page){
  await page.waitForFunction(()=>document.querySelector('#hoursBarber').value==='barber-test');
  await page.getByRole('button',{name:'Configurar horario'}).click();
  assert.equal(await page.evaluate(()=>document.activeElement.id),'hoursDay');
  assert.match(await page.innerText('#setupHint'),/Barbero prueba.*40 min/);
  const guide=await page.evaluate(()=>{
    const worker={id:'a',name:'A',active:true,barber_hours:[{opens:'09:00',closes:'09:40'}]};
    const short={...worker,id:'b',name:'B',barber_hours:[{opens:'09:00',closes:'09:39'}]};
    const services=[{active:true,duration_minutes:40},{active:false,duration_minutes:15}];
    return [
      setupStep([],[])[2],setupStep([worker],[])[2],
      setupStep([{active:false}],services)[1],setupStep([worker],[{active:false}])[1],
      setupStep([worker,short],services)[3],setupStep([worker],services)
    ];
  });
  assert.deepEqual(guide,['#newBarber','#newService','Ver barberos','Ver servicios','b',null]);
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
  assert.ok(await page.locator('#setupGuide').isHidden());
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
