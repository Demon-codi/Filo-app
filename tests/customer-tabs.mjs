import assert from 'node:assert/strict';

export async function checkCustomerTabs(page){
  const result=await page.evaluate(async()=>{
    const auth=authClient.auth,originalUser=auth.getUser,from=authClient.from;
    const body=document.querySelector('#messageBody'),dialog=document.querySelector('#messageDialog');
    const title=()=>document.querySelector('#messageTitle').innerText;
    const reads=[];
    const account=await originalUser.call(auth);
    const pending=[];
    auth.getUser=()=>new Promise(resolve=>pending.push(resolve));
    authClient.from=function(table){
      const q=from.call(this,table);
      if(table==='bookings'||table==='shop_favorites'){
        q.then=resolve=>{
          reads.push(table);
          resolve({data:table==='bookings'?[]:[{barbershops:{name:'Favorita privada'}}]});
        };
      }
      return q;
    };
    try{
      const first=loadBookings();
      const opened=dialog.open&&body.textContent==='Cargando…';
      dialog.close();
      const second=loadFavorites();
      await new Promise(resolve=>setTimeout(resolve,0));
      const before=[title(),body.textContent,reads.slice()];
      pending.shift()(account);
      await first;
      const unchanged=dialog.open&&title()==='Mis favoritas'&&body.textContent==='Cargando…';
      pending.shift()(account);
      await second;
      const loaded=body.textContent.includes('Favorita privada');
      dialog.close();
      const closed=loadFavorites();
      dialog.close();
      pending.shift()(account);
      await closed;
      const dismissed=!dialog.open&&!body.textContent.includes('Favorita privada');
      const mismatch=loadFavorites();
      auth.getUser=originalUser;
      pending.shift()({data:{user:{id:'different'}}});
      await mismatch;
      const protectedView=!dialog.open&&!body.textContent.includes('Favorita privada');
      document.querySelector('#accountDialog').close();
      return {opened,before,unchanged,loaded,dismissed,protectedView};
    }finally{auth.getUser=originalUser;authClient.from=from;}
  });
  assert.deepEqual(result,{opened:true,before:['Mis favoritas','Cargando…',['bookings','shop_favorites']],
    unchanged:true,loaded:true,dismissed:true,protectedView:true});
}
