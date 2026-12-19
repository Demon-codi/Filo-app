import assert from 'node:assert/strict';

export async function checkAccountPrivacy(page){
  await page.reload();
  const result=await page.evaluate(async()=>{
    const auth=authClient.auth,original=authClient.from,getUser=auth.getUser;
    const dialogs={alert,confirm,prompt};
    const alerts=[],writes=[],filters=[];
    let confirmations=0,pending=null,replace=false;
    const button=privacyButton;
    const stamp='2030-03-02T10:00:00.123456+00:00';
    const login=async(email,password)=>{
      const {error}=await auth.signInWithPassword({email,password});
      if(error)throw Error('Fixture login failed');
      await openAccount();
    };
    const defer=()=>{
      let release,started;
      const ready=new Promise(resolve=>{started=resolve;});
      const result=new Promise(resolve=>{release=resolve;});
      return {ready,release,wait:()=>{started();return result;}};
    };
    const privacy=defer(),favorite=defer(),report=defer();
    window.alert=msg=>alerts.push(msg);
    window.confirm=()=>{confirmations++;return true;};
    window.prompt=()=>'2';
    try{
      await login('test@example.com','original-test-password');
      authClient.from=function(table){
        if(table==='account_deletion_requests'){
          const where={};
          return {
            select(){return this;},
            eq(k,v){where[k]=v;return this;},
            maybeSingle(){return pending?{data:pending}:privacy.wait();},
            insert(){writes.push('request');return {error:null};},
            delete(){
              writes.push('withdraw');
              filters.push(where);
              return this;
            },
            then(resolve){resolve({data:replace?[]:[{user_id:where.user_id}]});}
          };
        }
        const q=original.call(this,table);
        if(table==='shop_favorites')q.maybeSingle=favorite.wait;
        if(['shop_favorites','review_reports'].includes(table)){
          q.insert=()=>{writes.push(table);return {error:null};};
        }
        return q;
      };
      const oldRequest=button.onclick();
      const oldFavorite=toggleFavorite('test',document.createElement('button'));
      await Promise.all([privacy.ready,favorite.ready]);
      auth.getUser=report.wait;
      const oldReport=reportReview('review',document.createElement('button'));
      await report.ready;
      auth.getUser=getUser;
      window.testExternalSignOut();
      await login('owner@example.com','test-password-123');
      privacy.release({data:null});
      favorite.release({data:null});
      report.release(await auth.getUser());
      await Promise.all([oldRequest,oldFavorite,oldReport]);
      const stale=[confirmations,writes.length,alerts.length,button.disabled];
      pending={requested_at:stamp};
      replace=true;
      await button.onclick();
      replace=false;
      await button.onclick();
      pending=null;
      await button.onclick();
      return {stale,alerts,writes,filters,confirmations};
    }finally{
      Object.assign(window,dialogs);
      authClient.from=original;
      auth.getUser=getUser;
    }
  });
  assert.deepEqual(result.stale,[0,0,0,false]);
  assert.equal(result.confirmations,3);
  assert.deepEqual(result.writes,['withdraw','withdraw','request']);
  for(const filter of result.filters){
    assert.deepEqual(filter,{user_id:'owner-test',requested_at:'2030-03-02T10:00:00.123456+00:00'});
  }
  assert.deepEqual(result.alerts,['La solicitud cambió. Vuelve a consultar su estado.',
    'Solicitud retirada.','Solicitud registrada. Pendiente de revisión.']);
}
