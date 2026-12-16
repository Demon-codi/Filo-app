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
// Navigate outside the worker scope to reach the authenticated portal even when
// an offline copy of /filo-lab/ is still available. Never follow login redirects.
function loginUnavailable(message){
  const portal=document.createElement('a');
  portal.className='primary-button';
  portal.href='/';
  portal.textContent='Volver al portal privado';
  const status=$('#accountStatus');
  status.textContent=message;
  status.append(portal);
}
for(const button of demoButtons)button.onclick=async()=>{
  for(const el of demoButtons)el.disabled=true;
  $('#accountStatus').textContent='Iniciando el perfil de prueba…';
  let failure='No se pudo contactar con el laboratorio. Vuelve a entrar desde el portal.';
  try{
    const response=await labFetch('./login',{method:'POST',body:button.dataset.demo});
    if(response.status===429)return loginUnavailable('Demasiados intentos de acceso. Espera unos minutos.');
    if(response.status===401||response.status===403)
      return loginUnavailable('Acceso rechazado. Comprueba tu sesión en el portal privado.');
    if(!response.ok)return loginUnavailable('El servicio de prueba no está disponible. Comprueba si la sesión sigue activa.');
    if(!response.headers.get('content-type')?.toLowerCase().startsWith('application/json'))
      return loginUnavailable('El portal no devolvió el perfil. Abre la entrada privada de FILO Lab.');
    failure='El perfil de prueba no se pudo verificar. Vuelve al portal privado.';
    const session=await response.json();
    if(!session?.access_token||!session.refresh_token)throw Error();
    const {data,error}=await authClient.auth.setSession(session);
    if(error||!data.user)throw Error();
    await accountState(data.user);
    loadCatalog();
  }catch{
    loginUnavailable(navigator.onLine?failure:'Sin conexión. Reconecta el teléfono antes de iniciar el perfil.');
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
