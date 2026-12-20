// Executed inside the disposable runner with the verified SDK, shops and role.
import assert from 'node:assert/strict';

let responseCopy;
async function localFetch(url,options){
  const target=new URL(url);
  assert.equal(target.origin,'http://runner:3000');
  const [,service,version,...path]=target.pathname.split('/');
  assert.equal(version,'v1');
  assert.ok(service==='auth'||service==='rest');
  const base=service==='auth'?'http://auth:9999/':'http://rest:3000/';
  const headers=new Headers(options.headers);
  if(headers.get('authorization')==='Bearer lab')headers.delete('authorization');
  if(service==='rest'){
    assert.equal(headers.has('authorization'),role==='authenticated');
    assert.equal(path.join('/'),'barbershops');
  }
  const response=await fetch(base+path.join('/')+target.search,{
    ...options,headers,redirect:'error',signal:AbortSignal.timeout(15000)
  });
  if(service==='rest')responseCopy=response.clone();
  return response;
}
const client=supabase.createClient('http://runner:3000','lab',{
  global:{fetch:localFetch},
  auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}
});
if(role==='authenticated'){
  const login=await client.auth.signInWithPassword({
    email:'alice@filo.example',password:'renewed'+process.env.LAB_PASS
  });
  assert.ok(!login.error && login.data.session);
}
const times=[];
let bytes;
for(let i=0;i<6;i++){
  const start=performance.now();
  const {data:rows,error}=await client.from("barbershops").select("id,name,address,description,city,services(name,active)").eq("active",true).order("name");
  const elapsed=performance.now()-start;
  assert.ok(!error);
  if(i)times.push(elapsed);
  bytes=(await responseCopy.arrayBuffer()).byteLength;
  assert.equal(rows.length,shops);
  assert.equal(new Set(rows.map(row=>row.id)).size,shops);
  assert.ok(rows.every(row=>row.services.length===8 && row.services.every(service=>service.active===true)));
}
times.sort((a,b)=>a-b);
console.log(JSON.stringify({bytes,sdkMedianMs:Number(times[2].toFixed(2))}));
