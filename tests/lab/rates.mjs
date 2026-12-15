// Appended to the local HTTP flow only. Never use these invented values in device mode.
const localDate=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Caracas'}).format(new Date());
function rateDay(offset){
  return new Date(Date.parse(localDate+'T12:00:00Z')+offset*86400000).toISOString().slice(0,10);
}
const rateFor=session=>rest(session,'rpc/filo_current_rate',{});
const enterRate=(session,offset,value,expected)=>rest(session,'rpc/filo_record_exchange_rate',
  {p_date:rateDay(offset),p_rate:value},'POST',expected);
assert.deepEqual(await rateFor(alice),[]);
for(const session of [alice,owner,admin])await enterRate(session,0,20,'42501');
await enterRate(verified,0,0,'23514');
await enterRate(verified,8,20,'P0001');
await enterRate(verified,1,30);
assert.deepEqual(await rateFor(alice),[]);
await enterRate(verified,-5,10);
assert.equal((await rateFor(alice))[0].value_date,rateDay(-5));
await enterRate(verified,0,20);
await enterRate(verified,0,21,'23505');
for(const session of [null,alice,owner]){
  const rates=await rateFor(session);
  assert.equal(rates.length,1);
  assert.equal(rates[0].value_date,localDate);
  assert.equal(Number(rates[0].ves_per_usd),20);
}
console.log('Synthetic exchange rates, MFA, date selection and duplicate rejection passed');
