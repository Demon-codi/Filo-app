import {createInterface} from 'node:readline';

// Keep the private runner connected over stdio. Never retry a write after
// a timeout or a broken pipe. Each response belongs only to its request.
export function deviceRelay(child,timeout=12000){
  const pending=new Map();
  let next=0,closed=false;
  const lines=createInterface({input:child.stdout});
  function finish(id,response){
    const entry=pending.get(id);
    if(!entry)return; // A late response must not reach a different customer.
    pending.delete(id);
    clearTimeout(entry.timer);
    if(response)entry.resolve(response);
    else entry.reject(Error('Local relay unavailable'));
  }
  function close(){
    if(closed)return;
    closed=true;
    for(const id of pending.keys())finish(id);
    child.stdin.end();
    lines.close();
  }
  for(const stream of [child,child.stdin,child.stdout])stream.on('error',close);
  child.once('close',close);
  lines.once('close',close);
  lines.on('line',line=>{
    try{
      const {id,response}=JSON.parse(line);
      finish(id,response);
    }catch{close();}
  });
  function relay(request){
    if(closed||pending.size>=32)return Promise.reject(Error('Local relay unavailable'));
    return new Promise((resolve,reject)=>{
      const id=++next;
      const line=JSON.stringify({id,request})+'\n';
      pending.set(id,{resolve,reject,timer:setTimeout(()=>finish(id),timeout)});
      child.stdin.write(line);
    });
  }
  return {relay,close};
}
