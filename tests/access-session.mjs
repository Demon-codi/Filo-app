import assert from 'node:assert/strict';

export async function accessProbe(page){
 return page.evaluate(async()=>{
  const auth=authClient.auth,original=auth.signInWithPassword,from=authClient.from;
  const form=document.querySelector('#authForm'),email=form.querySelector('#authEmail');
  const password=form.querySelector('#authPassword'),status=document.querySelector('#accountStatus');
  const submit=()=>form.requestSubmit(form.querySelector('[value=login]'));
  let calls=0,reads=0,release;
  const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
  try{
   const response=new Promise(resolve=>{release=resolve;});
   auth.signInWithPassword=()=>{calls++;return response;};
   email.value='guest@example.com';
   password.value='unsent-test-value';
   submit();
   const cleared=!password.value;
   document.querySelector('#accountDialog').close();
   await new Promise(resolve=>document.querySelector('#accountDialog').addEventListener('close',resolve,{once:true}));
   await openAccount();
   email.value='test@example.com';
   password.value='original-test-password';
   const before=status.textContent;
   submit();
   release({error:{code:'invalid_credentials'}});
   await tick();
   const preserved=password.value==='original-test-password'&&status.textContent===before;
   auth.signInWithPassword=original;
   authClient.from=function(table){
    if(table==='barbershops')reads++;
    return from.call(this,table);
   };
   password.value='original-test-password';
   submit();
   await tick();await tick();
   return {cleared,calls,preserved,reads,loggedIn:!document.querySelector('#logoutBtn').hidden};
  }finally{
   auth.signInWithPassword=original;
   authClient.from=from;
   await auth.signOut();
   await tick();
   await openAccount();
  }
 });
}

export async function checkAccessSession(page){
 assert.deepEqual(await accessProbe(page),{cleared:true,calls:1,preserved:true,reads:1,loggedIn:true});
}
