// The runner has no database password or JWT signing key. Each session comes from GoTrue.
import assert from 'node:assert/strict';

async function request(base, path, session, body, method, expected) {
  const res = await fetch(base + path, {
    method: method ?? (body ? 'POST' : 'GET'),
    redirect: 'error',
    headers: {
      'Content-Type':'application/json',
      ...(session ? {Authorization:'Bearer ' + session.access_token} : {})
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(10000)
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  const code = data?.code || data?.error_code;
  // Avoid logging the body, bearer tokens, or confirmation links on failure.
  const label = path.split('?')[0] + ' HTTP ' + res.status + ' ' + (code ?? '');
  if (expected) {
    assert.ok(!res.ok && code === expected, label + ', expected ' + expected);
  } else assert.ok(res.ok, label);
  return data;
}
const auth = (...args) => request('http://auth:9999/', ...args);
const rest = (session, path, body, method, expected) =>
  request('http://rest:3000/', path, session, body, method, expected);
const login = name => auth('token?grant_type=password', null,
  {email:name+'@filo.example',password:(name==='alice'?'renewed':name)+process.env.LAB_PASS});
const [admin, owner, alice, bob] = await Promise.all(['admin','owner','alice','bob'].map(login));
const role = async session => {
  const rows = await rest(session,'profiles?select=id,role');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, session.user.id);
  return rows[0].role;
};
assert.equal(await role(admin),'admin');
for (const account of [owner, alice, bob]) assert.equal(await role(account),'customer');
assert.deepEqual(await rest(null,'profiles?select=id'),[]);
console.log('Login, own profile and anonymous profile privacy passed');

await rest(owner,'shop_applications',{name:'FILO Laboratorio', address:'Local de prueba, Maturín',
  phone:'00000000000', currency:'USD'});
const [application] = await rest(owner,'shop_applications?select=id,status');
assert.equal(application.status, 'pending');
assert.deepEqual(await rest(alice,'shop_applications?select=id'),[]);
assert.deepEqual(await rest(admin,'shop_applications?select=id'),[]);
const review = {p_id:application.id, p_approve:true, p_reason:'Laboratorio'};
await rest(admin,'rpc/filo_review_application',review,'POST','42501');

const factor = await auth('factors', admin, {factor_type:'totp',friendly_name:'Laboratorio'});
const challenge = await auth('factors/'+factor.id+'/challenge',admin,{});
const verified = await auth('factors/'+factor.id+'/verify',admin,{
  challenge_id:challenge.id, code:totp(factor.totp.secret)
});
assert.ok(verified.access_token);
const shop = await rest(verified,'rpc/filo_review_application',review);
assert.equal(await role(owner),'owner');
assert.equal((await rest(owner,'shop_applications?select=status'))[0].status,'approved');
const subscription = async () => (await rest(owner,'shop_subscriptions?select=*'))[0];
const trial = await subscription();
assert.equal(trial.barbershop_id,shop);
assert.equal(trial.suspended,false);
assert.equal(Date.parse(trial.trial_ends_at)-Date.parse(trial.trial_started_at),30*86400000);
assert.deepEqual(await rest(bob,'shop_subscriptions?select=barbershop_id'),[]);
console.log('Admin MFA, approval, owner promotion and 30-day trial passed');

await rest(owner,'barbers',{barbershop_id:shop,name:'Barbero de prueba'});
await rest(owner,'services',{barbershop_id:shop,name:'Corte',duration_minutes:30,price:7,currency:'USD'});
const [barber] = await rest(owner,'barbers?select=id');
const [service] = await rest(owner,'services?select=id');
const day = new Date(Date.now()+2*86400000);
const dayString = day.toISOString().slice(0,10);
await rest(owner,'barber_hours',{barber_id:barber.id,weekday:day.getUTCDay(),opens:'09:00',closes:'13:00'});
const shops = await rest(null,'barbershops?select=id,services(name)&active=eq.true');
assert.equal(shops[0].id,shop);
assert.equal(shops[0].services[0].name,'Corte');
await rest(alice,'shop_favorites',{barbershop_id:shop});
const favorites = session => rest(session,'shop_favorites?select=barbershop_id');
assert.deepEqual(await favorites(alice),[{barbershop_id:shop}]);
assert.deepEqual(await favorites(bob),[]);
const slots = () => rest(alice,'rpc/filo_available_slots',{p_barber:barber.id,p_service:service.id,p_day:dayString});
const initial = await slots();
// The 30-minute service must fit completely inside 09:00–13:00 in Caracas.
const atLocal = time => Date.parse(dayString+'T'+time+':00-04:00');
assert.equal(Date.parse(initial[0].slot),atLocal('09:00'));
assert.equal(Date.parse(initial.at(-1).slot),atLocal('12:30'));
const reserve = (customer, at, expected) => rest(customer,'bookings',{
  barbershop_id:shop,customer_id:customer.user.id,barber_id:barber.id,service_id:service.id,
  appointment_at:at,payment_method:'at_shop'
},'POST',expected);
const appointments = session => rest(session,'bookings?select=id,status,customer_id,price,payment_method,currency,payment_currency');
await rest(owner,'barber_blocks',{
  barber_id:barber.id, reason:'Descanso',
  starts_at:new Date(atLocal('10:00')), ends_at:new Date(atLocal('11:00'))
});
const [pause] = await rest(owner,'barber_blocks?select=id');
assert.deepEqual(await rest(alice,'barber_blocks?select=id'),[]);
assert.deepEqual(await slots(),initial.filter(({slot}) =>
  Date.parse(slot)<=atLocal('09:30') || Date.parse(slot)>=atLocal('11:00')));
await reserve(bob,new Date(atLocal('09:45')).toISOString(),'P0001');
await rest(owner,'barber_blocks?id=eq.'+pause.id,null,'DELETE');
assert.deepEqual(await slots(),initial);
console.log('Local opening and closing times, partial overlaps, private breaks and restoration passed');
const race = await Promise.allSettled([alice,bob].map(c=>reserve(c,initial[0].slot)));
assert.equal(race.filter(r=>r.status==='fulfilled').length,1,'Exactly one booking should succeed');
assert.match(race.find(r=>r.status==='rejected').reason.message,/23P01/);
const agenda = await appointments(owner);
assert.equal(agenda.length,1);
const [booking] = agenda;
assert.equal(booking.status,'confirmed');
assert.equal(booking.price,7);
assert.equal(booking.currency,'USD');
assert.equal(booking.payment_method,'at_shop');
assert.equal(booking.payment_currency,'VES');
const [customer, other] = booking.customer_id === alice.user.id ? [alice,bob] : [bob,alice];
assert.deepEqual(await appointments(customer),agenda);
assert.deepEqual(await appointments(other),[]);
assert.ok(!(await slots()).some(x=>x.slot===initial[0].slot));
console.log('Catalog, availability, concurrent booking, VES at shop and customer isolation passed');

// A repeated request from the winning customer must not create another appointment or notice.
const notices = session => rest(session,'notifications?select=kind&booking_id=eq.'+booking.id);
await reserve(customer,initial[0].slot,'23P01');
assert.deepEqual(await appointments(owner),agenda);
assert.deepEqual(await appointments(customer),agenda);
assert.deepEqual(await notices(customer),[{kind:'confirmed'}]);
assert.deepEqual(await notices(owner),[{kind:'new_booking'}]);
assert.deepEqual(await notices(other),[]);
console.log('Same-customer replay rejected with one booking and one notice per recipient');

const action = p_action => rest(verified,'rpc/filo_shop_action',{p_shop:shop,p_action,p_reason:'Laboratorio'});
await action('suspend');
assert.equal((await subscription()).suspended,true);
assert.deepEqual(await slots(),[]);
await reserve(other,initial.at(-1).slot,'P0001');
assert.deepEqual(await appointments(customer),agenda);
await action('reactivate');
assert.equal((await subscription()).suspended,false);
assert.ok((await slots()).length>0);
await reserve(other,initial.at(-1).slot);
assert.equal((await appointments(owner)).length,2);
await rest(customer,'bookings?id=eq.'+booking.id,{status:'cancelled'},'PATCH');
assert.equal((await appointments(customer))[0].status,'cancelled');
assert.ok((await slots()).some(x=>x.slot===initial[0].slot));
for (const [recipient, kinds] of [[customer,['cancelled','confirmed']],[owner,['cancelled','new_booking']],[other,[]]]) {
  assert.deepEqual((await notices(recipient)).map(n=>n.kind).sort(), kinds);
}
const unread = session => rest(session,'notifications?select=id&read_at=is.null&booking_id=eq.'+booking.id);
const before = await unread(customer);
assert.equal(before.length,2);
await rest(customer,'notifications?id=eq.'+before[0].id,{read_at:new Date()},'PATCH');
assert.deepEqual(await unread(customer),before.slice(1));
assert.equal((await unread(owner)).length,2);
const [second] = await appointments(other);
await rest(owner,'bookings?id=eq.'+second.id,{status:'cancelled'},'PATCH');
assert.equal((await appointments(other))[0].status,'cancelled');
assert.deepEqual(await slots(),initial);
console.log('Favorite isolation, per-recipient read state and owner cancellation passed');
console.log('Suspension, preservation of prior bookings, reactivation and cancellation passed');

const renewal = {p_shop:shop,p_amount:100,p_currency:'VES',p_reference:'lab-renewal'};
const expiry = await rest(verified,'rpc/filo_record_renewal',renewal);
assert.ok(Date.parse(expiry)>Date.parse(trial.trial_ends_at));
await rest(verified,'rpc/filo_record_renewal',renewal,'POST','23505');
assert.equal(Date.parse((await subscription()).paid_until), Date.parse(expiry));
assert.equal((await rest(verified,'subscription_payments?select=reference')).length,1);
assert.deepEqual(await rest(other,'subscription_payments?select=reference'),[]);
console.log('Single VES renewal, duplicate rejection, unchanged expiry and payment privacy passed');

// Two independent owners, with overlapping opening hours and distinct price lists.
const secondOwner=await login('owner2');
await rest(secondOwner,'shop_applications',{
  name:'Segundo local',address:'Otra dirección de prueba',phone:'00000000001',currency:'USD'
});
const [pending]=await rest(secondOwner,'shop_applications?select=id');
const secondShop=await rest(verified,'rpc/filo_review_application',{...review,p_id:pending.id});
assert.notEqual(secondShop,shop);
assert.equal(await role(secondOwner),'owner');
await rest(secondOwner,'barbers',{barbershop_id:secondShop,name:'Segundo barbero'});
await rest(secondOwner,'services',{barbershop_id:secondShop,name:'Barba',duration_minutes:30,price:5,currency:'USD'});
const atShop='?select=id&barbershop_id=eq.'+secondShop;
const [worker]=await rest(secondOwner,'barbers'+atShop);
const [cut]=await rest(secondOwner,'services'+atShop);
await rest(secondOwner,'barber_hours',{barber_id:worker.id,weekday:day.getUTCDay(),opens:'09:00',closes:'13:00'});
await rest(bob,'bookings',{
  customer_id:bob.user.id,barbershop_id:secondShop,barber_id:worker.id,service_id:cut.id,
  appointment_at:initial[0].slot,payment_method:'at_shop'
});
assert.equal((await rest(null,'barbershops?select=id&active=eq.true')).length,2);
for(const [session,id,count,price] of [[owner,shop,2,7],[secondOwner,secondShop,1,5]]){
  const rows=await rest(session,'bookings?select=barbershop_id,price,services(name),barbers(name)');
  assert.equal(rows.length,count);
  assert.ok(rows.every(row=>row.barbershop_id===id&&row.price===price&&row.services&&row.barbers));
  assert.deepEqual(await rest(session,'shop_subscriptions?select=barbershop_id'),[{barbershop_id:id}]);
  assert.deepEqual(await rest(session,'subscription_payments?select=reference'),[]);
}
assert.equal((await slots())[0].slot,initial[0].slot);
await action('suspend');
const independent=await rest(bob,'rpc/filo_available_slots',{
  p_barber:worker.id,p_service:cut.id,p_day:dayString
});
assert.ok(independent.length>0);
assert.ok(!independent.some(row=>row.slot===initial[0].slot));
await action('reactivate');
console.log('Two-shop agenda, statistics inputs, subscription isolation and independent availability passed');

// Only synthetic requests in the isolated database. No account is deleted.
{
  const table='account_deletion_requests';
  const target=table+'?user_id=eq.'+alice.user.id;
  const readRequest=session=>rest(session,target+'&select=user_id,requested_at');
  await rest(alice,table,{user_id:alice.user.id});
  const [request]=await readRequest(alice);
  assert.equal(request.user_id,alice.user.id);
  assert.ok(request.requested_at);
  for(const session of [bob,owner,admin])assert.deepEqual(await readRequest(session),[]);
  assert.deepEqual(await readRequest(verified),[request]);
  await rest(alice,target+'&requested_at=eq.'+encodeURIComponent(request.requested_at),null,'DELETE');
  assert.deepEqual(await readRequest(verified),[]);
  assert.equal(await role(alice),'customer');
  console.log('Deletion request visibility, admin MFA and customer withdrawal passed');
}
