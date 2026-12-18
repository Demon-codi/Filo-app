// Runs after mailbox.mjs in the isolated runner. stdout is a private JSON pipe.
try{
  const email='owner2@filo.example';
  const response=await fetch('http://auth:9999/recover',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email}),
    redirect:'error',signal:AbortSignal.timeout(10000)
  });
  assert.ok(response.ok&&mailbox.length===1&&mailbox[0].includes(email));
  const token=mailbox[0].match(/[?&]token=([\w.-]+)/)?.[1];
  assert.ok(token);
  const target=new URL('http://auth:9999/verify');
  target.search=new URLSearchParams({token,type:'recovery'});
  const verify=()=>fetch(target,{redirect:'manual',signal:AbortSignal.timeout(10000)});
  const result=await verify();
  assert.ok([302,303].includes(result.status));
  const link=new URL(result.headers.get('location'));
  const fragment=new URLSearchParams(link.hash.slice(1));
  assert.ok(link.origin==='http://runner:3000'&&fragment.get('type')==='recovery');
  assert.ok(fragment.get('access_token')&&fragment.get('refresh_token'));
  const replay=await verify();
  const destination=replay.headers.get('location')||'';
  const refused=[400,401,403].includes(replay.status)
    ||([302,303].includes(replay.status)&&/[#?&]error(_code)?=/.test(destination));
  assert.ok(refused&&!destination.includes('access_token=')&&!destination.includes('refresh_token='),
    'Expected explicit rejection for the used link');
  process.stdout.write(JSON.stringify(link.hash));
}finally{
  smtp.close();
}
