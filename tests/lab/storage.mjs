import {createHash,createHmac} from 'node:crypto';
import {readFileSync} from 'node:fs';

export function storageSettings(path,secret){
  const sql=readFileSync(path,'utf8');
  if(createHash('sha256').update(sql).digest('hex')!=='4dbc140ca7fe08838efcf5ba2874f1bb8b5d9580586d02610bc616fb98e150b6')
    throw Error('Use the reviewed FILO storage settings. No containers started.');
  const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
  const key=role=>{
    const iat=Math.floor(Date.now()/1000);
    const value=encode({alg:'HS256',typ:'JWT'})+'.'+encode({role,iss:'supabase',iat,exp:iat+3600});
    return value+'.'+createHmac('sha256',secret).update(value).digest('base64url');
  };
  return {sql,keys:{LAB_ANON:key('anon'),LAB_SERVICE:key('service_role')}};
}
