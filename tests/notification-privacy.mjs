import assert from 'node:assert/strict';

// Hold a list response and a read receipt across dialog and session boundaries.
export async function checkNotificationPrivacy(page){
  await page.locator('#accountClose').click();
  const result=await page.evaluate(async()=>{
    const auth=authClient.auth, original=authClient.from;
    const dialog=document.querySelector('#notificationsDialog');
    const list=document.querySelector('#notificationsList');
    const status=document.querySelector('#notificationsStatus');
    const signIn=email=>auth.signInWithPassword({email,password:'test-password-123'});
    const gate=()=>{
      let release,started;
      const waiting=new Promise((resolve,reject)=>{
        const timeout=setTimeout(()=>reject(Error('Notification request did not start')),5000);
        started=()=>{clearTimeout(timeout);resolve();};
      });
      const pending=new Promise(resolve=>{release=resolve;});
      return {pending,release,started,waiting};
    };
    let delay,reads=0;
    const filters=[];
    authClient.from=function(table){
      const query=original.call(this,table);
      if(table!=='notifications')return query;
      let write=false,head=false,recipient;
      query.select=(_,options)=>{head=options?.head;return query;};
      query.eq=(name,value)=>{
        if(name==='recipient_id')recipient=value;
        if(write)filters.push([name,value]);
        return query;
      };
      query.update=()=>{write=true;return query;};
      query.then=resolve=>{
        if(head)return resolve({count:0});
        if(!write)reads++;
        const row={id:'notice-'+recipient,kind:'confirmed',created_at:new Date().toISOString(),
          bookings:{appointment_at:new Date().toISOString(),barbershops:{name:recipient}}};
        const response={data:[row]};
        if(delay){delay.started();return delay.pending.then(()=>resolve(response));}
        resolve(response);
      };
      return query;
    };
    try{
      await signIn('owner@example.com');
      dialog.showModal();
      delay=gate();
      const loading=loadNotifications();
      await delay.waiting;
      document.querySelector('#notificationsClose').click();
      delay.release();
      await loading;
      const hiddenText=list.textContent;
      delay=null;
      dialog.showModal();
      await loadNotifications();
      const ownerVisible=list.textContent.includes('owner-test');
      const reg=await navigator.serviceWorker.ready;
      await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:new Uint8Array(65)});
      delay=gate();
      const marking=list.querySelector('button').onclick();
      await delay.waiting;
      await signIn('admin@example.com');
      const closed=!dialog.open;
      const old=delay;
      delay=null;
      dialog.showModal();
      await loadNotifications();
      const before=reads;
      old.release();
      await marking;
      const extraReads=reads-before;
      const nextVisible=list.textContent.includes('admin-test')&&!list.textContent.includes('owner-test');
      const revoked=await reg.pushManager.getSubscription()===null;
      const closeEvent=new Promise(resolve=>dialog.addEventListener('close',resolve,{once:true}));
      dialog.close();
      await closeEvent;
      return {hiddenText,ownerVisible,filters,closed,extraReads,nextVisible,revoked,
        afterClose:list.textContent+status.textContent};
    }finally{
      authClient.from=original;
      await auth.signOut();
    }
  });
  assert.deepEqual(result,{hiddenText:'',ownerVisible:true,
    filters:[['id','notice-owner-test'],['recipient_id','owner-test']],closed:true,extraReads:0,
    nextVisible:true,revoked:true,afterClose:''});
  console.log('Notification privacy on close and direct account change passed');
}
