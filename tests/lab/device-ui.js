// Appended only to the ephemeral device build, in the same script as the application.
function labFetch(url,options){
  // WebKit sends Origin: null for same-origin mode under no-referrer.
  // Restrict the destination explicitly before attaching the lab bearer.
  const target=new URL(url instanceof Request?url.url:url,location.href);
  if(target.origin!==location.origin||!target.pathname.startsWith('/filo-lab/'))throw Error('Unexpected destination');
  const headers=new Headers(options?.headers);
  const bearer=headers.get('authorization');
  if(bearer && bearer!=='Bearer lab')headers.set('x-filo-user',bearer);
  headers.delete('authorization');
  headers.set('x-filo-lab','device');
  return fetch(target.href,{...options,headers,mode:'cors',redirect:'error',cache:'no-store'});
}
// This build never stores push devices in PostgREST. Logout cancels its timer on the server.
disableDevicePush=async()=>{
  const sub=await deviceSubscription();
  if(sub&&!await sub.unsubscribe())throw Error('No se pudo desactivar el dispositivo.');
};
privacyButton.hidden=true;
for(const el of document.querySelectorAll('#authForm input'))el.disabled=true;
const demoButtons=document.querySelectorAll('[data-demo]');
for(const button of demoButtons)button.onclick=async()=>{
  for(const el of demoButtons)el.disabled=true;
  try{
    const response=await labFetch('./login',{method:'POST',body:button.dataset.demo});
    if(!response.ok)throw Error();
    const {data,error}=await authClient.auth.setSession(await response.json());
    if(error||!data.user)throw Error();
    await accountState(data.user);
    loadCatalog();
  }catch{
    $('#accountStatus').textContent='Laboratorio no disponible. Comprueba la conexión y la vigencia de la prueba.';
  }finally{for(const el of demoButtons)el.disabled=false;}
};
$('#localAlert').onclick=async()=>{
  const status=$('#localResult');
  if(!('Notification' in window)||!('serviceWorker' in navigator)){
    status.textContent='Instala FILO Lab y abre la aplicación desde su icono para probar los avisos.';
    return;
  }
  try{
    const permission=Notification.permission==='default'?await Notification.requestPermission():Notification.permission;
    if(permission!=='granted'||Notification.permission!=='granted'){
      status.textContent='Permiso no concedido. Puedes seguir reservando.';
      return;
    }
    const reg=await navigator.serviceWorker.getRegistration('./');
    if(!reg?.active)throw Error();
    await reg.showNotification('FILO Lab',{body:'Aviso local de prueba',tag:'filo-local'});
    status.textContent='Aviso solicitado al sistema. Comprueba si lo recibiste y tócalo para volver.';
  }catch{status.textContent='No se pudo solicitar el aviso local. Revisa los permisos del dispositivo.';}
};
