// Loaded only by the optional private lab. No account or appointment information goes to push.
(()=>{
 const start=$('#remoteStart'),stop=$('#remoteStop'),result=$('#remoteResult');
 const publicKey=Uint8Array.from(atob(start.dataset.key.replace(/-/g,'+').replace(/_/g,'/')+'='),c=>c.charCodeAt(0));
 const messages={
  idle:'Selecciona un perfil en Cuenta para probar el envío.',
  ready:'Puedes cancelar el aviso con Desactivar antes del envío.',
  pending:'Aviso programado. Ahora cierra FILO Lab y bloquea el teléfono durante un minuto.',
  sending:'El servidor está enviando el aviso.',
  accepted:'El proveedor aceptó el aviso. Comprueba si apareció en el teléfono.',
  cancelled:'Se canceló el envío pendiente.',
  expired:'La suscripción venció. Pulsa Desactivar y vuelve a probar.',
  busy:'Espera 30 segundos. Cada laboratorio permite hasta seis intentos.',
  failed:'El servidor no pudo enviar el aviso. No se reintentará automáticamente.'
 };
 let busy=false,revision=0,timer;
 function display(state){
   result.textContent=messages[state]||state;
   start.disabled=busy||!sessionUserId||state==='pending'||state==='sending';
   stop.disabled=busy;
 }
 async function call(action,body){
   const before=revision;
   const {data}=await authClient.auth.getSession();
   if(!data.session||before!==revision||data.session.user.id!==sessionUserId)throw Error();
   const response=await labFetch('./remote/'+action,{method:'POST',
     headers:{authorization:'Bearer '+data.session.access_token},body});
   if(response.status===429)return 'busy';
   if(!response.ok)throw Error();
   return (await response.json()).state;
 }
 async function refresh(){
   if(!sessionUserId||busy||document.hidden)return;
   const current=revision;
   try{
     const state=await call('state');
     if(current!==revision)return;
     display(state==='idle'?'ready':state);
     clearTimeout(timer);
     if(['pending','sending'].includes(state))timer=setTimeout(refresh,5000);
   }catch{if(current===revision)display('No se pudo comprobar el estado del envío.');}
 }
 start.onclick=async()=>{
   if(busy||!sessionUserId)return;
   const current=++revision;
   busy=true;
   display('Preparando el aviso…');
   let state='No se pudo confirmar el envío. Comprueba la conexión y el permiso de notificaciones.';
   try{
     if(!('serviceWorker' in navigator)||!('Notification' in window)||!('PushManager' in window)){
       state='Instala la aplicación y ábrela desde el icono de inicio.';
       return;
     }
     const grant=Notification.permission==='default'?await Notification.requestPermission():Notification.permission;
     if(grant!=='granted'){state='Permiso de notificaciones no concedido.';return;}
     const reg=await navigator.serviceWorker.getRegistration('./');
     if(!reg?.active||reg.scope!==new URL('./',location.href).href)return;
     let sub=await reg.pushManager.getSubscription();
     if(sub){
       const existing=new Uint8Array(sub.options?.applicationServerKey||[]);
       if(publicKey.length!==existing.length||!publicKey.every((value,i)=>value===existing[i])){
         state='Hay una suscripción anterior de FILO Lab. Pulsa Desactivar y vuelve a probar.';
         return;
       }
     }else sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:publicKey});
     if(current!==revision){await sub.unsubscribe();return;}
     state=await call('schedule',JSON.stringify(sub.toJSON()));
   }catch{}finally{
     busy=false;
     if(current===revision){
       display(state);
       if(state==='pending')timer=setTimeout(refresh,32000);
     }else display(sessionUserId?'ready':'idle');
   }
 };
 stop.onclick=async()=>{
   if(busy)return;
   ++revision;clearTimeout(timer);
   busy=true;
   display('Desactivando…');
   let local=false,state;
   try{const sub=await deviceSubscription();local=!sub||await sub.unsubscribe();}catch{}
   try{if(sessionUserId)state=await call('cancel');}catch{}
   busy=false;
   display(!local?'Revisa los permisos en Ajustes.':!state?'Baja local realizada. No se pudo confirmar el estado del servidor.':
     state==='cancelled'?'Envío cancelado y suscripción desactivada.':'Suscripción desactivada. Un envío ya iniciado podría llegar.');
 };
 authClient.auth.onAuthStateChange(()=>{
   revision++;clearTimeout(timer);
   display(sessionUserId?'ready':'idle');
   if(sessionUserId)setTimeout(refresh,0);
 });
 document.addEventListener('visibilitychange',refresh);
 display('idle');
})();
