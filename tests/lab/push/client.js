// Loaded only by the optional private lab. No account or appointment information goes to push.
(()=>{
 const start=$('#remoteStart'),watch=$('#remoteWatch'),stop=$('#remoteStop'),result=$('#remoteResult');
 const publicKey=Uint8Array.from(atob(start.dataset.key.replace(/-/g,'+').replace(/_/g,'/')+'='),c=>c.charCodeAt(0));
 const messages={
  idle:'Selecciona un perfil en Cuenta para probar el envío.',
  ready:'Puedes cancelar el aviso con Desactivar antes del envío.',
  watching:'Prueba activa durante 3 minutos. Reserva o cancela una cita desde esta sesión.',
  elapsed:'Terminó la espera sin programar un aviso.',
  unverified:'No se verificó el aviso interno. Consulta Mis citas antes de repetir la operación.',
  pending:'Aviso programado. Ahora cierra FILO Lab y bloquea el teléfono durante un minuto.',
  sending:'El servidor está enviando el aviso.',
  accepted:'El proveedor aceptó el aviso. No se pudo confirmar que siga en el teléfono. Revisa el panel de notificaciones.',
  onDevice:'El navegador encontró este aviso en el teléfono. Revisa el panel de notificaciones de FILO Lab.',
  cancelled:'Se canceló el envío pendiente.',
  expired:'La suscripción venció. Pulsa Desactivar y vuelve a probar.',
  occupied:'Este teléfono o los dos espacios de prueba ya están vinculados. Desactiva los avisos desde la sesión original o solicita otro laboratorio.',
  busy:'Espera a que termine la prueba activa antes de volver a activar los avisos.',
  exhausted:'Se agotaron las seis activaciones de avisos de este laboratorio. Puedes seguir reservando. Para probar más avisos se necesita una nueva sesión de FILO Lab.',
  invalid:'El laboratorio no reconoció la suscripción del teléfono.',
  session:'La sesión de prueba no se pudo verificar. Revisa Cuenta.',
  inactive:'FILO Lab aún no está activo para recibir avisos. Vuelve a abrirlo con conexión.',
  subscription:'El teléfono no pudo crear o consultar la suscripción. Revisa el permiso de FILO Lab.',
  transport:'El servidor no logró conectarse al servicio de avisos. Comprueba Mis citas antes de repetir la operación.',
  uncertain:'Se perdió la conexión durante el envío. Puede que el aviso llegue. No se repetirá automáticamente.',
  timeout:'El servicio de avisos no respondió a tiempo. El resultado es incierto.',
  tls:'El servidor no pudo verificar la conexión segura con el servicio de avisos.',
  denied:'Se rechazó la autorización del envío. No cambies los permisos del teléfono.',
  rejected:'El servicio de avisos rechazó la solicitud. No repitas la reserva.',
  tooLarge:'El aviso supera el tamaño permitido. No repitas la reserva.',
  limited:'El servicio de avisos limitó el envío. No se reintentará automáticamente.',
  unavailable:'El servicio de avisos no estaba disponible. No se reintentará automáticamente.',
  failed:'El servidor no pudo enviar el aviso. No se reintentará automáticamente.'
 };
 let exhausted=false,busy=false,revision=0,timer,activeToken,localIssue;
 function display(state){
   const active=['watching','pending','sending'].includes(state);
   result.textContent=messages[state]||state;
   if(exhausted&&sessionUserId&&!busy&&!active&&state!=='exhausted'){
     if(state==='ready')result.textContent=messages.exhausted;
     else result.textContent+=' '+messages.exhausted;
   }
   watch.disabled=start.disabled=busy||!sessionUserId||active||exhausted;
   stop.disabled=busy;
 }
 async function call(action,body){
   const before=revision;
   const {data}=await authClient.auth.getSession();
   if(!data.session||before!==revision||data.session.user.id!==sessionUserId)throw Error();
   const response=await labFetch('./remote/'+action,{method:'POST',
     headers:{authorization:'Bearer '+data.session.access_token},body});
   if(response.status===400&&['schedule','watch'].includes(action))return 'invalid';
   if(response.status===401||response.status===403){
     if(action==='cancel')throw Error();
     return 'session';
   }
   if(response.status===429){
     const failure=await response.json().catch(()=>null);
     if(failure?.state==='occupied')return 'occupied';
     if(failure?.state!=='exhausted')return 'busy';
     exhausted=true;
     return 'exhausted';
   }
   if(!response.ok)throw Error();
   const {state,tag,exhausted:atLimit}=await response.json();
   if(atLimit===true)exhausted=true;
   if(action==='state'&&state==='accepted'&&typeof tag==='string'&&/^filo-lab-[a-f0-9]{32}$/.test(tag)){
     try{
       const reg=await navigator.serviceWorker.getRegistration('./');
       if(reg?.scope===new URL('./',location.href).href&&reg.getNotifications){
         // A dismissed notice is indistinguishable from one that has not arrived yet.
         const notices=await reg.getNotifications({tag});
         if(notices.some(item=>item.tag===tag))return 'onDevice';
       }
     }catch{/* The provider response is still valid without browser diagnostics. */}
   }
   return state;
 }
 async function refresh(){
   if(!sessionUserId||busy||document.hidden)return;
   const current=revision;
   try{
     const state=await call('state');
     if(current!==revision)return;
     // A failed subscription never reaches the queue. Keep its explanation on resume.
     if(localIssue&&!exhausted&&!['watching','pending','sending'].includes(state))return;
     localIssue=false;
     display(state==='idle'?'ready':state);
     clearTimeout(timer);
     if(['watching','pending','sending'].includes(state))timer=setTimeout(refresh,state==='watching'?10000:5000);
   }catch{if(current===revision&&!localIssue)display('No se pudo comprobar el estado del envío.');}
 }
 start.onclick=()=>begin('schedule');
 watch.onclick=()=>begin('watch');
 async function begin(action){
   if(busy||!sessionUserId||exhausted)return;
   const current=++revision;
   busy=true;
   display('Preparando el aviso…');
   let state='subscription';
   localIssue=true;
   try{
     if(!('serviceWorker' in navigator)||!('Notification' in window)||!('PushManager' in window)){
       state='Instala la aplicación y ábrela desde el icono de inicio.';
       return;
     }
     const grant=Notification.permission==='default'?await Notification.requestPermission():Notification.permission;
     if(grant!=='granted'){state='Permiso de notificaciones no concedido.';return;}
     state='inactive';
     const reg=await navigator.serviceWorker.getRegistration('./');
     if(!reg?.active||reg.scope!==new URL('./',location.href).href)return;
     state='subscription';
     let sub=await reg.pushManager.getSubscription();
     if(sub){
       const existing=new Uint8Array(sub.options?.applicationServerKey||[]);
       if(publicKey.length!==existing.length||!publicKey.every((value,i)=>value===existing[i])){
         state='Hay una suscripción anterior de FILO Lab. Pulsa Desactivar y vuelve a probar.';
         return;
       }
     }else sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:publicKey});
     if(current!==revision){await sub.unsubscribe();return;}
     const body=JSON.stringify(sub.toJSON());
     state='No se pudo confirmar la programación. Comprueba la conexión antes de reintentar.';
     localIssue=false;
     state=await call(action,body);
     localIssue=!['watching','pending'].includes(state);
   }catch{}finally{
     busy=false;
     if(current===revision){
       display(state);
       clearTimeout(timer);
       if(state==='pending'||state==='watching')timer=setTimeout(refresh,state==='watching'?5000:32000);
     }else display(sessionUserId?'ready':'idle');
   }
 }
 stop.onclick=async()=>{
   if(busy)return;
   const current=++revision;
   clearTimeout(timer);
   localIssue=false;
   busy=true;
   display('Desactivando…');
   // Do not spend the server's cancellation window waiting for the device.
   const cancellation=sessionUserId?call('cancel').catch(()=>null):null;
   let local=false;
   try{const sub=await deviceSubscription();local=!sub||await sub.unsubscribe();}catch{}
   const state=await cancellation;
   busy=false;
   if(current!==revision){display(sessionUserId?'ready':'idle');return;}
   if(!local){
     localIssue=true;
     display(state==='cancelled'?'Envío cancelado. Revisa el permiso del teléfono en Ajustes.':
       'No se pudo confirmar la baja. Revisa el permiso del teléfono en Ajustes.');
   }else if(state==='cancelled'){
     display('Envío cancelado y suscripción desactivada.');
   }else if(['idle','accepted','sending','elapsed'].includes(state)){
     display('Suscripción desactivada. Un envío ya iniciado podría llegar.');
   }else{
     display('Baja local realizada. No se pudo confirmar el estado del servidor.');
   }
 };
 authClient.auth.onAuthStateChange((event,session)=>{
   // Returning from the OS permission prompt can re-announce this same session.
   if(event==='SIGNED_IN'&&activeToken&&session?.access_token===activeToken)return;
   activeToken=session?.access_token;
   localIssue=false;
   revision++;clearTimeout(timer);
   display(sessionUserId?'ready':'idle');
   if(sessionUserId)setTimeout(refresh,0);
 });
 document.addEventListener('visibilitychange',refresh);
 display('idle');
})();
