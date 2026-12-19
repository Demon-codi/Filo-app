// Runs inside the disposable network with the same UMD build as the browser.
import assert from 'node:assert/strict';
const localFetch = (url, options) => {
  const target = new URL(url);
  assert.equal(target.origin,'http://runner:3000');
  const [,service,version,...path] = target.pathname.split('/');
  assert.equal(version,'v1');
  assert.ok(service==='auth'||service==='rest');
  const base = service==='auth'?'http://auth:9999/':'http://rest:3000/';
  return fetch(base+path.join('/')+target.search, {
    ...options, redirect:'error', signal:AbortSignal.timeout(10000)
  });
};
for(const [name,role] of [['alice','customer'],['owner','owner'],['admin','admin']]){
  const client = supabase.createClient('http://runner:3000','lab',{
    global:{fetch:localFetch},
    auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}
  });
  const events = [];
  client.auth.onAuthStateChange(event=>events.push(event));
  const login = await client.auth.signInWithPassword({
    email:name+'@filo.example', password:(name==='alice'?'renewed':name)+process.env.LAB_PASS
  });
  assert.ok(!login.error&&login.data.session,'SDK sign-in');
  const {data:{user}} = await client.auth.getUser();
  const profile = await client.from('profiles').select('role').eq('id',user.id).single();
  assert.equal(profile.data?.role,role);
  if(role==='customer'){
    const requests=()=>client.from('account_deletion_requests');
    const create=async()=>{
      const result=await requests().insert({user_id:user.id});
      assert.ok(!result.error,'SDK create synthetic request');
      const row=await requests().select('requested_at').eq('user_id',user.id).maybeSingle();
      assert.ok(!row.error&&row.data?.requested_at,'SDK read own request');
      return row.data.requested_at;
    };
    const withdraw=async timestamp=>{
      const result=await requests().delete().eq('user_id',user.id)
        .eq('requested_at',timestamp).select('user_id');
      assert.ok(!result.error,'SDK withdraw own request');
      return result.data;
    };
    const first=await create();
    assert.deepEqual(await withdraw(first),[{user_id:user.id}]);
    const second=await create();
    assert.notEqual(second,first);
    assert.deepEqual(await withdraw(first),[]);
    assert.deepEqual(await withdraw(second),[{user_id:user.id}]);
    console.log('SDK preserved replacement request after stale withdrawal');
  }
  if(role==='admin'){
    const assurance = await client.auth.mfa.getAuthenticatorAssuranceLevel();
    assert.equal(assurance.data?.currentLevel,'aal1');
    assert.equal(assurance.data?.nextLevel,'aal2');
    const factors = await client.auth.mfa.listFactors();
    assert.equal(factors.data?.totp.length,1);
  } else {
    const appointments = await client.from('bookings').select('status');
    assert.equal(appointments.data?.length,role==='owner'?2:1);
    assert.ok(appointments.data.every(x=>x.status==='cancelled'));
  }
  const logout = await client.auth.signOut({scope:'local'});
  assert.ok(!logout.error&&events.includes('SIGNED_IN')&&events.includes('SIGNED_OUT'));
  assert.equal((await client.auth.getSession()).data.session,null);
}
console.log('Browser SDK login, roles, agendas, MFA requirement and local sign-out passed');
