// Executed inside the isolated runner. Requests arrive over stdin, never as code.
import {readFileSync} from 'node:fs';
const {service,path,method,headers,body}=JSON.parse(readFileSync(0,'utf8'));
const base={auth:'http://auth:9999',rest:'http://rest:3000',storage:'http://storage:5000'}[service];
const response=await fetch(base+'/'+path,{
  method,headers,body:body?Buffer.from(body,'base64'):undefined,redirect:'error',signal:AbortSignal.timeout(10000)
});
const fields={};
for(const key of ['content-type','content-range']){
  if(response.headers.has(key))fields[key]=response.headers.get(key);
}
process.stdout.write(JSON.stringify({
  status:response.status, headers:fields, body:await response.text()
}));
