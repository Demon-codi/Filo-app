import assert from 'node:assert/strict';

// Hold a list response and a read receipt across dialog and session boundaries.
export async function checkNotificationPrivacy(page){
  await page.locator('#accountClose').click();
  const result=await page.evaluate(async()=>{
    const auth=authClient.auth, original=authClient.from, getUser=auth.getUser;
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
    const now=new Date().toISOString();
    const notices=['owner-test','admin-test','admin-test'].map((recipient_id,i)=>({
      id:'notice-'+i,recipient_id,kind:'confirmed',created_at:now,read_at:null,
      bookings:{appointment_at:now,barbershops:{name:recipient_id}}
    }));
    const inbox=async()=>{
      await refreshUnread();
      return {
        badge:document.querySelector('#notificationsBtn').getAttribute('aria-label'),
        states:Array.from(list.querySelectorAll('article small'),el=>el.textContent.split(' · ')[0]),
        buttons:list.querySelectorAll('button').length
      };
    };
    authClient.from=function(table){
      const query=original.call(this,table);
      if(table!=='notifications')return query;
      let write,head=false;
      const where={};
      query.select=(_,options)=>{head=options?.head;return query;};
      query.is=query.eq=(name,value)=>{
        where[name]=value;
        if(write)filters.push([name,value]);
        return query;
      };
      query.update=values=>{write=values;return query;};
      query.then=resolve=>{
        const rows=notices.filter(row=>Object.entries(where).every(([k,v])=>row[k]===v));
        if(head)return resolve({count:rows.length});
        if(write)rows.forEach(row=>Object.assign(row,write));
        else reads++;
        const response={data:rows};
        if(delay){delay.started();return delay.pending.then(()=>resolve(response));}
        resolve(response);
      };
      return query;
    };
    try{
      await signIn('owner@example.com');
      dialog.showModal();
      // A fast inbox must wait for the server to confirm the same account.
      let confirmIdentity;
      const identity=new Promise(resolve=>{confirmIdentity=resolve;});
      auth.getUser=()=>{auth.getUser=getUser;return identity;};
      const unverified=loadNotifications();
      await new Promise(resolve=>setTimeout(resolve,0));
      const guarded=reads===1&&!list.textContent&&pushUser===null&&document.querySelector('#pushEnable').disabled;
      confirmIdentity({data:{user:{id:'admin-test'}}});
      await unverified;
      const rejected=!list.textContent&&pushUser===null&&status.textContent==='Inicia sesión para consultar tus avisos.';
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
      const refresh=()=>navigator.serviceWorker.dispatchEvent(new MessageEvent('message',{
        origin:location.origin,data:'filo:refresh-notices'
      }));
      const waitRefresh=()=>new Promise(resolve=>setTimeout(resolve,350));
      const baseline=reads;
      notices[0].kind='cancelled';
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('focus'));
      refresh();
      await waitRefresh();
      if(reads!==baseline+1||!list.textContent.includes('Reserva cancelada'))throw Error('Stale or repeated return');
      notices[0].kind='confirmed';
      refresh();
      await waitRefresh();
      if(reads!==baseline+2||!list.textContent.includes('Reserva confirmada'))throw Error('Stale push click');
      const initial=await inbox();
      const ownerVisible=list.textContent.includes('owner-test');
      const reg=await navigator.serviceWorker.ready;
      let dismissed=0,lateDismissed=0,foreignLookups=0;
      reg.getNotifications=async()=>[
        {close(){throw Error('already dismissed');}},
        {close(){dismissed++;}}
      ];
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
      const onSwitch=dismissed;
      // The scope must match exactly, including for a nested deployment.
      const scope=reg.scope;
      reg.scope=new URL('../other/',scope).href;
      reg.getNotifications=async()=>{foreignLookups++;return [];};
      await dismissDeviceNotices();
      reg.scope=scope;
      const lookup=gate();
      reg.getNotifications=async()=>{
        lookup.started();
        await lookup.pending;
        return [{close(){lateDismissed++;}}];
      };
      const delayedDismissal=dismissDeviceNotices();
      await lookup.waiting;
      reg.getNotifications=async()=>{throw Error('permission denied');};
      // Refresh the second inbox after the delayed receipt, then return to the first.
      await document.querySelector('#notificationsRefresh').onclick();
      const other=await inbox();
      await signIn('owner@example.com');
      lookup.release();
      await delayedDismissal;
      delete reg.getNotifications;
      dialog.showModal();
      await loadNotifications();
      const originalInbox=await inbox();
      const closeEvent=new Promise(resolve=>dialog.addEventListener('close',resolve,{once:true}));
      dialog.close();
      await closeEvent;
      return {guarded,rejected,onSwitch,lateDismissed,foreignLookups,hiddenText,ownerVisible,filters,closed,extraReads,nextVisible,revoked,initial,other,originalInbox,
        afterClose:list.textContent+status.textContent};
    }finally{
      auth.getUser=getUser;
      authClient.from=original;
      await auth.signOut();
    }
  });
  assert.deepEqual(result,{guarded:true,rejected:true,onSwitch:1,lateDismissed:0,foreignLookups:0,hiddenText:'',ownerVisible:true,
    initial:{badge:'Notificaciones: 1 sin leer',states:['Nuevo'],buttons:1},
    other:{badge:'Notificaciones: 2 sin leer',states:['Nuevo','Nuevo'],buttons:2},
    originalInbox:{badge:'Notificaciones: 0 sin leer',states:['Leído'],buttons:0},
    filters:[['id','notice-0'],['recipient_id','owner-test']],closed:true,extraReads:0,
    nextVisible:true,revoked:true,afterClose:''});
  console.log('Notification privacy, unread counts and read receipts across account changes passed');
}
