import assert from 'node:assert/strict';

export async function checkBookingOpening(page){
  const state=await page.evaluate(async()=>{
    const {auth,from,rpc}=authClient,getUser=auth.getUser;
    const identity=await getUser.call(auth);
    const loading=document.querySelector('#bookingLoading');
    const form=document.querySelector('#bookingDialog');
    const shop={id:'test',name:'Barbería Ávila'};
    const reads=[];
    let release,finishServices,slots=0;
    const inserts=window.testBookingInserts;
    authClient.rpc=function(name,...args){
      if(name==='filo_available_slots')slots++;
      return rpc.call(this,name,...args);
    };
    authClient.from=function(table){
      const query=from.call(this,table);
      if(table==='services'||table==='barbers'){
        const then=query.then;
        query.then=resolve=>{
          reads.push(table);
          if(table==='services')finishServices=()=>then.call(query,resolve);
          else then.call(query,resolve);
        };
      }
      return query;
    };
    try{
      auth.getUser=()=>new Promise(resolve=>{release=resolve;});
      const first=startBooking(shop);
      const immediate=loading.open&&!form.open;
      await new Promise(resolve=>setTimeout(resolve,0));
      const parallel=reads.slice().sort();
      finishServices();
      await new Promise(resolve=>setTimeout(resolve,0));
      const gated=loading.open&&!form.open&&slots===0;
      loading.querySelector('button').click();
      release(identity);
      await first;
      const closed=!loading.open&&!form.open;

      auth.getUser=getUser;
      const second=startBooking(shop);
      await new Promise(resolve=>setTimeout(resolve,0));
      loading.close();
      finishServices();
      await second;
      const ignored=!loading.open&&!form.open&&!document.querySelector('#messageDialog').open;

      auth.getUser=async()=>({data:{user:{id:'different'}}});
      const changed=startBooking(shop);
      await new Promise(resolve=>setTimeout(resolve,0));
      finishServices();
      await changed;
      const account=document.querySelector('#accountDialog');
      const protectedView=account.open&&!loading.open&&!form.open;
      account.close();
      return {immediate,parallel,gated,closed,ignored,protectedView,slots,writes:window.testBookingInserts-inserts};
    }finally{
      auth.getUser=getUser;
      authClient.from=from;
      authClient.rpc=rpc;
    }
  });
  assert.deepEqual(state,{immediate:true,parallel:['barbers','services'],gated:true,
    closed:true,ignored:true,protectedView:true,slots:0,writes:0});
}
