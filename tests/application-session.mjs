import assert from 'node:assert/strict';

export async function checkApplicationSession(page) {
  await page.reload();
  const result=await page.evaluate(async()=>{
    const original=authClient.from;
    const pending=[];
    let reads=0;
    authClient.from=function(table){
      if(table!=='shop_applications')return original.call(this,table);
      return {
        select(){return this;},
        eq(){return this;},
        order(){reads++;return {data:[]};},
        insert(){return new Promise(resolve=>pending.push(resolve));}
      };
    };
    const form=document.querySelector('#applyShopForm');
    const button=form.querySelector('button');
    const status=document.querySelector('#applyShopStatus');
    const name=document.querySelector('#applyName');
    async function prepare(email,password,title){
      const {error}=await authClient.auth.signInWithPassword({email,password});
      if(error)throw Error('Fixture login failed');
      await loadMyApplications();
      name.value=title;
      document.querySelector('#applyAddress').value='Centro de prueba';
      document.querySelector('#applyPhone').value='0000000';
    }
    try{
      await prepare('test@example.com','original-test-password','Primer local');
      form.requestSubmit();
      window.testExternalSignOut();
      await prepare('owner@example.com','test-password-123','Nuevo local');
      const ready=!button.disabled;
      const message=status.textContent;
      if(!ready)return {ready};
      form.requestSubmit();
      pending.shift()({error:null});
      await new Promise(resolve=>setTimeout(resolve,0));
      const draft=name.value,locked=button.disabled;
      window.testExternalSignOut();
      await prepare('test@example.com','original-test-password','Otro local');
      pending.shift()({error:{code:'rejected'}});
      await new Promise(resolve=>setTimeout(resolve,0));
      const unchanged=status.textContent===message;
      form.requestSubmit();
      pending.shift()({error:null});
      await new Promise(resolve=>setTimeout(resolve,0));
      return {ready,draft,locked,unchanged,reads,reset:name.value===''&&!button.disabled};
    }finally{
      authClient.from=original;
    }
  });
  assert.deepEqual(result,{ready:true,draft:'Nuevo local',locked:true,unchanged:true,reads:4,reset:true});
}
