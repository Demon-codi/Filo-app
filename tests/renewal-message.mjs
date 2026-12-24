import assert from 'node:assert/strict';

export async function checkRenewalMessage(page){
 const section=page.locator('#subscriptionDetails');
 const toggle=section.getByText('Preparar renovación',{exact:true});
 await page.evaluate(()=>{
  const from=authClient.from;
  const original=Object.getOwnPropertyDescriptor(navigator,'clipboard');
  window.copiedDraft=null;
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
   writeText:async text=>{window.copiedDraft=text;}
  }});
  window.rateDay=todayVE();
  authClient.from=function(table){
   if(table!=='exchange_rates')return from.call(this,table);
   return {select(){return this;},eq(key,day){
    if(key!=='value_date'||day!==todayVE())throw Error('Fecha incorrecta');
    return this;
   },maybeSingle(){return Promise.resolve({data:{value_date:window.rateDay,ves_per_usd:20,source_url:'https://bcv.today/api/v1/rate.json'}});}};
  };
  window.finishDraftTest=()=>{
   if(original)Object.defineProperty(navigator,'clipboard',original);
   else delete navigator.clipboard;
   authClient.from=from;
  };
 });
 try{
  await toggle.click();
  await section.getByText(/Estimación para el .*Bs\. 100[,.]00/).waitFor();
  await section.getByText(/BCV.today .*secundaria/).waitFor();
  const manual=section.getByLabel(/Tasa para calcular/);
  await manual.fill('20,001');
  await section.getByText(/Cálculo manual .*100,01/).waitFor();
  const draft=section.getByLabel('Mensaje de renovación');
  const expected='Hola, FILO. Quiero renovar mi suscripción.\nBarbería: Barbería Ávila\nMensualidad: US$5 por Pago Móvil\nReferencia: ';
  assert.equal(await draft.inputValue(),expected);
  assert.equal(await page.evaluate(()=>window.copiedDraft),null);
  if(!await page.evaluate(()=>FILO_WHATSAPP)){
   assert.equal(await section.getByRole('button',{name:/Abrir WhatsApp/}).count(),0);
   await section.getByText(/WhatsApp oficial de FILO aún no está disponible/).waitFor();
  }
  await section.getByText('Copiar mensaje',{exact:true}).click();
  assert.equal(await page.evaluate(()=>window.copiedDraft),expected);
  await page.evaluate(()=>{navigator.clipboard.writeText=async()=>{throw Error('Denied');};});
  await section.getByText('Copiar mensaje',{exact:true}).click();
  await section.getByText('Selecciona el texto y usa Copiar.').waitFor();
  assert.equal(await draft.inputValue(),expected);
  await toggle.click();
  await page.evaluate(()=>{window.rateDay='2000-01-01';});
  await toggle.click();
  await section.getByText(/Sin tasa registrada para hoy/).waitFor();
  assert.doesNotMatch(await section.innerText(),/Bs\. 100/);
  assert.equal(await manual.inputValue(),'');
  await manual.fill('1.000,00');
  await section.getByText(/sin separadores de miles/).waitFor();
  await manual.fill('20.12345678');
  await section.getByText(/Cálculo manual .*100,62/).waitFor();
  assert.equal(await draft.inputValue(),expected);
  const result=await page.evaluate(()=>{
   const intercepted=[],original=window.open;
   const out=document.createElement('div');
   let current=true;
   try{
    window.open=(...args)=>intercepted.push(args);
    // Reserved fictional number. The popup is intercepted before navigation.
    addRenewalTools(out,'Ávila & Hijos #2?\nOtra línea',()=>current,'12025550123');
    const button=out.querySelector('.primary-button');
    const before=intercepted.length;
    button.click();
    current=false;
    button.click();
    return {before,intercepted,invalid:['','+58','12?text=x','evil.example/'].map(phone=>renewalDestination(phone,'test'))};
   }finally{window.open=original;}
  });
  assert.equal(result.before,0);
  assert.deepEqual(result.invalid,[null,null,null,null]);
  assert.equal(result.intercepted.length,1);
  const [[url,target,features]]=result.intercepted;
  const dest=new URL(url);
  assert.equal(dest.origin+dest.pathname,'https://wa.me/12025550123');
  assert.deepEqual([...dest.searchParams],[['text',expected.replace('Barbería Ávila','Ávila & Hijos #2? Otra línea')]]);
  assert.equal(dest.hash,'');
  assert.equal(target,'_blank');
  assert.equal(features,'noopener,noreferrer');
 }finally{await page.evaluate(()=>window.finishDraftTest());}
}
