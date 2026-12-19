// Internal SMTP and Auth only. Never print the fragment, credentials or responses.
const recoveredToken=new URLSearchParams(recoveredFragment.slice(1)).get('access_token');
assert.ok(recoveredToken);
async function update(password){
  return fetch('http://auth:9999/user',{
    method:'PUT',redirect:'error',signal:AbortSignal.timeout(10000),
    headers:{Authorization:'Bearer '+recoveredToken,'Content-Type':'application/json'},
    body:JSON.stringify({password})
  });
}
const tooShort=await update(process.env.LAB_PASS.slice(0,11));
assert.ok([400,422].includes(tooShort.status)&&(await tooShort.json()).error_code==='weak_password',
  'Restored Auth must enforce the password minimum');
const email='owner2@filo.example';
const replacement='restored'+process.env.LAB_PASS;
const changed=await update(replacement);
assert.ok(changed.ok&&(await changed.json()).email===email,'Recovery must update the intended account');
async function login(password){
  return fetch('http://auth:9999/token?grant_type=password',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
    headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password})
  });
}
const old=await login('owner2'+process.env.LAB_PASS);
assert.ok(!old.ok&&(await old.json()).error_code==='invalid_credentials','Previous password still accepted');
const fresh=await login(replacement);
assert.ok(fresh.ok&&(await fresh.json()).user?.email===email,'Restored account sign-in failed');
console.log('Restored SMTP recovery, single-use link, password minimum and new login passed');
