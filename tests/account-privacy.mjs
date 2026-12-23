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
            insert(payload){writes.push(payload);return {error:null};},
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
  assert.deepEqual(result.writes,['withdraw','withdraw',{user_id:'owner-test'}]);
  for(const filter of result.filters){
    assert.deepEqual(filter,{user_id:'owner-test',requested_at:'2030-03-02T10:00:00.123456+00:00'});
  }
  assert.deepEqual(result.alerts,['La solicitud cambió. Vuelve a consultar su estado.',
    'Solicitud retirada.','Solicitud registrada. Pendiente de revisión.']);
}

// A role can arrive before the identity check or after the panel is gone.
export async function checkAccountLoading(page){
  const result=await page.evaluate(async()=>{
    const {auth,from}=authClient,getUser=auth.getUser;
    const account=await getUser.call(auth);
    const dialog=document.querySelector('#accountDialog');
    const actions=()=>['adminBtn','adminMfaSetup','businessBtn','applyShopBtn']
      .filter(id=>!document.getElementById(id).hidden);
    let release,finishProfile,reads=[];
    try{
      authClient.from=function(table){
        const q=from.call(this,table);
        if(table!=='profiles')return q;
        q.eq=(name,value)=>{reads.push([name,value]);return q;};
        q.single=async()=>({data:{role:'admin'}});
        return q;
      };
      auth.getUser=()=>new Promise(resolve=>{release=resolve;});
      const early=openAccount();
      await new Promise(resolve=>setTimeout(resolve,0));
      const before=[dialog.open,reads.slice(),actions(),document.querySelector('#accountStatus').textContent];
      release({data:{user:{id:'other'}}});
      await early;
      const mismatch=actions();
      dialog.close();

      auth.getUser=getUser;
      authClient.from=function(table){
        const q=from.call(this,table);
        if(table==='profiles')q.single=()=>new Promise(resolve=>{finishProfile=resolve;});
        return q;
      };
      const late=openAccount();
      await new Promise(resolve=>setTimeout(resolve,0));
      dialog.close();
      authClient.from=from;
      await openAccount();
      finishProfile({data:{role:'admin'}});
      await late;
      const fresh=actions();
      dialog.close();
      return {before,mismatch,fresh,id:account.data.user.id};
    }finally{
      auth.getUser=getUser;
      authClient.from=from;
      dialog.close();
    }
  });
  assert.deepEqual(result.before,[true,[['id',result.id]],[],'Verificando tu cuenta…']);
  assert.deepEqual(result.mismatch,[]);
  assert.deepEqual(result.fresh,['applyShopBtn']);
}
