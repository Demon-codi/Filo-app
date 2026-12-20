// Executed inside the isolated runner. Requests arrive over stdin, never as code.
import {readFileSync} from 'node:fs';
import {createInterface} from 'node:readline';

async function forward({service,path,method,headers,body}){
  const base={auth:'http://auth:9999',rest:'http://rest:3000',storage:'http://storage:5000'}[service];
  const response=await fetch(base+'/'+path,{
    method,headers,body:body?Buffer.from(body,'base64'):undefined,redirect:'error',signal:AbortSignal.timeout(10000)
  });
  const fields={};
  for(const key of ['content-type','content-range']){
    if(response.headers.has(key))fields[key]=response.headers.get(key);
  }
  return {status:response.status,headers:fields,body:await response.text()};
}

if(process.argv[1]==='device-stream'){
  const lines=createInterface({input:process.stdin});
  lines.on('line',async line=>{
    const {id,request}=JSON.parse(line);
    let response;
    try{response=await forward(request);}catch{response=null;}
    process.stdout.write(JSON.stringify({id,response})+'\n');
  });
}else{
  process.stdout.write(JSON.stringify(await forward(JSON.parse(readFileSync(0,'utf8')))));
}
