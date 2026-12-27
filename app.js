const $=s=>document.querySelector(s);
// Reference only. The administrator records the verified amount received in VES.
for(const note of document.querySelectorAll("[data-shop-plan]")){
 note.textContent="Después de la prueba, la suscripción cuesta US$5 al mes por barbería. Usa Pago Móvil en bolívares a la tasa oficial del BCV vigente el día del pago. FILO verifica la referencia manualmente.";
}
let deferredInstall=null;
function showMessage(title,body){$("#messageTitle").textContent=title;$("#messageBody").style.whiteSpace="";$("#messageBody").textContent=body;$("#messageDialog").showModal();}
let catalogSearchRevision=0,catalogSnapshot=null,catalogLoading=false;
const normalizeSearch=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
let savedOnly=false;
function shopLogo(el,shop){
 el.textContent=shop.name.trim().split(/\s+/).slice(0,2).map(word=>word[0]).join("").toUpperCase();
 if(!authClient?.storage)return;
 const img=new Image();
 img.alt="";img.loading="lazy";img.decoding="async";
 img.onload=()=>el.replaceChildren(img);
 img.onerror=()=>img.remove();
 img.src=authClient.storage.from("filo-shop-images").getPublicUrl(shop.id+"/logo.jpg").data.publicUrl;
 el.append(img);
}
function paintFavorite(button,snapshot){
 const saved=snapshot.saved.has(button.dataset.favoriteId);
 button.disabled=snapshot.pending;
 button.setAttribute("aria-pressed",String(saved));
 button.setAttribute("aria-label",snapshot.pending?"Consultando favoritas":saved?"Quitar de favoritas":"Guardar en favoritas");
 button.replaceChildren($("#heartIcon").content.cloneNode(true));
}
function showFavorites(snapshot){
 const add=$("#addFavorite");
 for(const child of document.querySelectorAll(".favorites-row [data-profile-id]"))child.remove();
 for(const shop of snapshot?.data||[]){
  if(!snapshot.saved.has(shop.id))continue;
  const button=document.createElement("button"),logo=document.createElement("span");
  button.className="favorite-card";logo.className="round-logo";
  button.dataset.profileId=shop.id;
  shopLogo(logo,shop);
  button.append(logo,shop.name);
  button.onclick=()=>openShopProfile(shop,button);
  add.before(button);
 }
 filterCards();
}
function filterCards(){
 $("#savedOnly").setAttribute("aria-pressed",String(savedOnly));
 $("#allShops").setAttribute("aria-pressed",String(!savedOnly));
 const cards=document.querySelectorAll("#shopList .place");
 if(!cards.length)return;
 let count=0;
 for(const card of cards){
  card.hidden=savedOnly&&!catalogSnapshot?.saved.has(card.querySelector(".heart").dataset.favoriteId);
  if(!card.hidden)count++;
 }
 $("#shopCount").textContent=savedOnly&&!count?(catalogSnapshot?.pending?"Consultando favoritas…":
  catalogSnapshot?.failed?"No se pudieron consultar tus favoritas.":sessionUserId?"Sin favoritas para esta búsqueda.":"Inicia sesión para ver tus favoritas."):
  count+(count===1?" lugar":" lugares");
}
async function updateCatalogFavorites(snapshot){
 // Optional private data must never hold up the public directory. A filter
 // can replace the cards while this read runs, so update the current buttons.
 try{
  const {data,error}=await bookingRequest(authClient.auth.getUser());
  const id=data?.user?.id;
  if(catalogSnapshot!==snapshot||error||!id||id!==sessionUserId)return;
  const result=await bookingRequest(authClient.from("shop_favorites").select("barbershop_id").eq("user_id",id));
  if(catalogSnapshot!==snapshot||sessionUserId!==id||result.error)return;
  snapshot.failed=false;
  for(const item of result.data)snapshot.saved.add(item.barbershop_id);
 }catch{/* The favorite action verifies the current state before writing. */}
 finally{
  if(catalogSnapshot===snapshot){
   snapshot.pending=false;
   showFavorites(snapshot);
   for(const button of document.querySelectorAll("#shopList [data-favorite-id]"))paintFavorite(button,snapshot);
  }
 }
}
async function loadCatalog(localOnly=false){
 // An in-flight refresh will read both filters immediately before rendering.
 if(localOnly===true&&catalogLoading)return;
 if(localOnly!==true)catalogSnapshot=null;
 const revision=++catalogSearchRevision;
 const list=$("#shopList");if(localOnly!==true||!catalogSnapshot)list.textContent="Cargando barberías…";
 try{
 if(!authClient)throw Error("offline");
 let data;
 if(localOnly===true&&catalogSnapshot&&Date.now()-catalogSnapshot.at<60000){
  data=catalogSnapshot.data;
 }else{
 catalogLoading=true;
 const result=await bookingRequest(authClient.from("barbershops").select("id,name,address,description,city,services(name,active)").eq("active",true).order("name"));
 if(revision!==catalogSearchRevision)return;if(result.error)throw result.error;data=result.data;
 catalogSnapshot={data,saved:new Set(),pending:!!data.length,failed:!!sessionUserId,at:Date.now()};
 showFavorites(catalogSnapshot);
 if(data.length)updateCatalogFavorites(catalogSnapshot);
 }
 const terms=normalizeSearch($("#shopSearch")?.value).split(/\s+/).filter(Boolean);const service=normalizeSearch($("#serviceSearch")?.value);const matches=data.filter(shop=>{const names=(shop.services||[]).filter(x=>x.active).map(x=>normalizeSearch(x.name));const hay=normalizeSearch([shop.name,shop.address,shop.city,shop.description,...names].join(" "));return terms.every(t=>hay.includes(t))&&(!service||names.some(n=>n.includes(service)));});
 const focusedProfile=list.contains(document.activeElement)?document.activeElement.dataset.profileId:null;
 list.replaceChildren();$("#shopCount").textContent=matches.length+(matches.length===1?" lugar":" lugares");
 if(!matches.length){list.textContent=data.length?"No encontramos barberías con esos filtros.":"Todavía no hay barberías disponibles.";return;}
 for(const shop of matches){
 const card=$("#shopTemplate").content.firstElementChild.cloneNode(true);
 card.classList.add("shop-card");
 shopLogo(card.querySelector(".box-logo"),shop);
 const details=card.querySelector(".shop-open"),favorite=card.querySelector(".heart");
 details.querySelector("strong").textContent=shop.name;
 details.querySelector(".shop-copy span").textContent=shop.address||shop.city||"Ubicación no indicada";
 details.setAttribute("aria-label","Ver perfil de "+shop.name);
 details.dataset.profileId=shop.id;
 details.onclick=()=>openShopProfile(shop,details);
 favorite.dataset.favoriteId=shop.id;
 paintFavorite(favorite,catalogSnapshot);
 favorite.onclick=()=>toggleFavorite(shop.id,favorite);
 card.querySelector(".primary-button").onclick=()=>startBooking(shop);
 list.append(card);
 }
 filterCards();
 if(focusedProfile)focusShopProfile(focusedProfile);
 }catch{if(revision!==catalogSearchRevision)return;list.textContent="No se pudo cargar el catálogo. Intenta nuevamente.";$("#shopCount").textContent="—";const retry=document.createElement("button");retry.textContent="Reintentar";retry.onclick=()=>authClient?loadCatalog():location.reload();list.append(retry);}
 finally{if(revision===catalogSearchRevision)catalogLoading=false;}
}
let searchTimer;for(const id of ["#shopSearch","#serviceSearch"]){$(id)?.addEventListener("input",()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>loadCatalog(true),150);});}
$("#bookingClose").onclick=()=>$("#bookingDialog").close();

$("#messageClose").onclick=()=>$("#messageDialog").close();
$("#messageOk").onclick=()=>$("#messageDialog").close();
function markView(view){
 for(const b of document.querySelectorAll(".nav-item"))b.setAttribute("aria-current",b.dataset.view===view?"page":"false");
}
function directory(search){
 $("#homePanel").hidden=search;
 $("#searchPanel").hidden=!search;
 markView(search?"search":"home");
 if(!search){
  clearTimeout(searchTimer);
  $("#shopSearch").value=$("#serviceSearch").value="";
  savedOnly=false;
  loadCatalog(true);
 }
 window.scrollTo(0,0);
 if(search)$("#shopSearch").focus();
}
markView("home");
$(".brand").onclick=e=>{e.preventDefault();directory(false);};
for(const b of document.querySelectorAll("[data-search]"))b.onclick=()=>directory(true);
$("#savedOnly").onclick=()=>{savedOnly=true;filterCards();};
$("#allShops").onclick=()=>{savedOnly=false;filterCards();};
$('[data-view="favorites"]').onclick=loadFavorites;
$("#accountNotices").onclick=()=>$("#notificationsBtn").click();
for(const b of document.querySelectorAll(".nav-item"))b.onclick=()=>{
 const view=b.dataset.view;
 if(view==="home"||view==="search")return directory(view==="search");
 markView(view);
 if(view==="bookings")loadBookings();
 else openAccount();
};
for(const dialog of [$("#messageDialog"),$("#accountDialog")])dialog.addEventListener("close",()=>{
 if(!$("#accountDialog").open&&!$("#messageDialog").open)markView($("#homePanel").hidden?"search":"home");
});
window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();deferredInstall=e;$("#installBtn").hidden=false});
$("#installBtn").addEventListener("click",async()=>{if(!deferredInstall)return;deferredInstall.prompt();await deferredInstall.userChoice;deferredInstall=null;$("#installBtn").hidden=true});
// Ask only the worker controlling this page. Other versions may be installing.
const installHelp=$("#installHelp");
let checkPort,checkTimeout;
function checkOfflineCopy(){
 clearTimeout(checkTimeout);
 checkPort?.close();
 if(!installHelp?.open)return;
 const installed=window.matchMedia("(display-mode: standalone)").matches||navigator.standalone===true;
 const script=$('script[src^="app.js?v="]').getAttribute("src");
 const style=$('link[href^="styles.css?v="]').getAttribute("href");
 const version=new URL(script,document.baseURI).searchParams.get("v");
 $("#installMode").textContent=(installed?"Abierta desde el icono":"Abierta en el navegador")+" · Versión "+version;
 $("#installSteps").hidden=installed;
 const status=$("#offlineReady");
 const retry="No se pudo verificar la copia sin conexión. Vuelve a abrir FILO con Internet.";
 status.textContent=retry;
 try{
  const worker=navigator.serviceWorker?.controller;
  if(!worker)return;
  const {port1,port2}=new MessageChannel();
  checkPort=port1;
  port1.onmessage=({data})=>{
   if(port1!==checkPort)return;
   clearTimeout(checkTimeout);
   port1.close();
   if(data?.script!==script||data?.style!==style){
    status.textContent="Hay versiones distintas. Vuelve a abrir FILO con Internet para completar la actualización.";
    return;
   }
   status.textContent=data.ready===true?"Interfaz guardada para abrir FILO sin conexión.":retry;
  };
  worker.postMessage("filo-offline-check",[port2]);
  status.textContent="Comprobando la copia sin conexión…";
  checkTimeout=setTimeout(()=>{port1.close();status.textContent=retry;},3000);
 }catch{checkPort?.close();}
}
installHelp?.addEventListener("toggle",checkOfflineCopy);
navigator.serviceWorker?.addEventListener?.("controllerchange",checkOfflineCopy);



// Consume failed email redirects before Auth parses the URL. Valid links
// still belong to the SDK. Never display the provider's raw description.
function handleEmailLinkError(){
 const fragment=new URLSearchParams(location.hash.slice(1));
 const query=new URLSearchParams(location.search);
 const failure=[fragment,query].find(params=>params.get("error_code")==="otp_expired"||
  (params.get("error")==="access_denied"&&(params.has("error_code")||params.has("error_description"))));
 if(!failure)return;
 try{history.replaceState(history.state,"",location.pathname);}catch{}
 const expired=failure.get("error_code")==="otp_expired";
 showMessage(expired?"Enlace vencido o ya utilizado":"No se pudo abrir el enlace",
  "Abre el correo más reciente de FILO. Si querías cambiar tu contraseña, solicita un enlace nuevo en Cuenta → ¿Olvidaste tu contraseña? Si querías confirmar tu cuenta, intenta iniciar sesión para comprobar si ya está activa.");
}
handleEmailLinkError();
const authClient=window.supabase?.createClient("https://rmpwhiwcmbgmkarunlwc.supabase.co","sb_publishable_glnIAw66nBRg6aDrL-l3Kg_vR0z38ip");
const googleLogin=$("#googleLogin");
let googleAvailable=false;
async function offerGoogle(){
 if(!authClient||!navigator.onLine||!window.crypto?.subtle||
    location.origin+location.pathname!=="https://demon-codi.github.io/Filo-app/")return;
 if(!googleAvailable){
  try{
   const response=await fetch(authClient.supabaseUrl+"/auth/v1/settings",{
    headers:{apikey:authClient.supabaseKey},credentials:"omit",redirect:"error",cache:"no-store"
   });
   if(!response.ok||(await response.json()).external?.google!==true)return;
   googleAvailable=true;
  }catch{return;}
 }
 if(!sessionUserId&&!$("#authForm").hidden)googleLogin.hidden=false;
}
googleLogin.onclick=()=>{
 if(!googleAvailable||sessionUserId||googleLogin.disabled||googleLogin.hidden)return;
 try{
  if(!navigator.onLine)throw Error();
  sessionStorage.setItem("filo-google-start",String(Date.now()));
  $("#authForm").reset();
  location.assign("./google.html");
 }catch{$("#accountStatus").textContent="Para acceder con Google, abre FILO en Safari o Chrome con Internet y almacenamiento habilitado.";}
};
let accountRevision=0, sessionRevision=0;
let resetEmailFeedback=null;
function clearResetFeedback(){
 if(!resetEmailFeedback)return;
 resetEmailFeedback=null;
 $("#forgotPassword").disabled=false;
 $("#accountStatus").textContent="Accede con tu correo electrónico.";
}
$("#authEmail").addEventListener("input",clearResetFeedback);
function hideRoleActions(){
 for(const button of [$("#businessBtn"),$("#adminBtn"),$("#adminMfaSetup"),$("#applyShopBtn")])button.hidden=true;
}
function customerName(user){
 const meta=user?.user_metadata;
 return [meta?.full_name,meta?.name,meta?.given_name].find(v=>typeof v==="string"&&v.trim())?.trim()||"";
}
function showIdentity(user){
 const card=$("#customerIdentity"),name=customerName(user);
 card.hidden=!user;
 $("#customerMenu").hidden=!user;
 card.querySelector("strong").textContent=user?name||"Mi perfil":"";
 card.querySelector("span").textContent=(name||user?.email||"").slice(0,1).toUpperCase();
 $("#personalInfo").onclick=user?()=>showMessage("Datos personales",[name,user.email].filter(Boolean).join(" · ")):null;
}
showIdentity(null);
async function accountRole(id){
 try{
  const {data,error}=await bookingRequest(authClient.from("profiles").select("role").eq("id",id).single());
  return error?null:data?.role;
 }catch{return null;}
}
async function accountState(user,pendingRole){
 clearResetFeedback();
 const revision=++accountRevision;
 privacyButton.disabled=false;
 hideRoleActions();
 showIdentity(user);
 $("#authForm").hidden=!!user;
 $("#logoutBtn").hidden=!user;
 $("#accountStatus").textContent=user?"Sesión iniciada: "+user.email:"Accede con tu correo electrónico.";
 if(!user){if($("#accountDialog").open)offerGoogle();return;}
 const role=await (pendingRole||accountRole(user.id));
 if(revision!==accountRevision||!$("#accountDialog").open||user.id!==sessionUserId||$("#logoutBtn").disabled)return;
 $("#businessBtn").hidden=role!=="owner";
 $("#adminBtn").hidden=role!=="admin";
 $("#adminMfaSetup").hidden=role!=="admin";
 $("#applyShopBtn").hidden=!["customer","owner"].includes(role);
 if(!role)$("#accountStatus").textContent="No se pudo consultar el perfil. Vuelve a abrir Cuenta para reintentar.";
}
async function openAccount(){
 const revision=++accountRevision,expected=sessionUserId;
 const current=()=>revision===accountRevision&&$("#accountDialog").open&&!$("#logoutBtn").disabled;
 privacyButton.disabled=false;
 hideRoleActions();
 $("#accountDialog").showModal();
 if($("#logoutBtn").disabled)return;
 if(!authClient){
  $("#authForm").hidden=true;
  const retry=document.createElement("button");
  retry.type="button";retry.className="primary-button";retry.textContent="Volver a cargar";
  retry.onclick=()=>location.reload();
  $("#accountStatus").replaceChildren("No se pudo iniciar el servicio de acceso. Comprueba tu conexión. ",retry);
  return;
 }
 if(expected){
  $("#accountStatus").textContent="Verificando tu cuenta…";
  $("#authForm").hidden=true;
  $("#logoutBtn").hidden=false;
 }
 try{
  // Fetch only the known user's role. Never expose it before getUser confirms
  // the same identity. Privileged operations still perform their own checks.
  const identity=bookingRequest(authClient.auth.getUser());
  const role=expected?accountRole(expected):null;
  const {data,error}=await identity;
  if(!current())return;
  const user=data?.user;
  if(error||!user?.id||user.id!==sessionUserId||(expected&&user.id!==expected)){
   accountState(null);
   return;
  }
  await accountState(user,role);
 }catch{if(current())$("#accountStatus").textContent="No se pudo conectar. Vuelve a abrir Cuenta para reintentar.";}
}
$("#accountClose").onclick=()=>$("#accountDialog").close();
// Dismissal can come from the close button, Escape or the system back gesture.
$("#accountDialog").addEventListener("close",()=>{
 clearResetFeedback();
 if(!$("#accountDialog").open)showIdentity(null);
 $("#authForm").reset();
});
let recoveryRequest=null;
$("#recoveryBack").onclick=()=>{
 if(!currentRecovery(recoveryRequest))return;
 $("#recoveryDialog").close();
 openAccount();
};
$("#recoveryDialog").addEventListener("close",()=>{
 if($("#recoveryDialog").open)return;
 // A queued close belongs to the previous dialog while a new link is opening.
 if(!recoveryRequest?.opening)recoveryRequest=null;
 $("#recoveryForm").reset();
 $("#recoveryStatus").textContent="";
});
// Validate only new credentials. Never truncate, normalize or alter an existing password.
function passwordProblem(password){
 if(Array.from(password).length<8)return "Crea una contraseña de al menos 8 caracteres.";
 if(new TextEncoder().encode(password).length>72)return "La contraseña supera el límite de 72 bytes. Los acentos y emojis pueden ocupar varios bytes.";
 return "";
}
function passwordRejection(error){
 if(error?.code==="weak_password")return "Elige otra contraseña larga, única y difícil de adivinar.";
 if(error?.code==="same_password")return "Elige una contraseña distinta de la anterior.";
 return "";
}
// SHA-1 is the public Pwned Passwords range format, never a storage format.
// Only submit-time checks of NEW passwords may contact this endpoint.
const passwordRange="https://api.pwnedpasswords.com/range/";
async function checkNewPassword(password,status,current){
 if(!current())return false;
 status.textContent="Comprobando si la contraseña aparece en filtraciones…";
 const controller=new AbortController();
 const timeout=setTimeout(()=>controller.abort(),8000);
 try{
  const digest=await crypto.subtle.digest("SHA-1",new TextEncoder().encode(password));
  if(!current())return false;
  const hex=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("").toUpperCase();
  if(!passwordRange)throw Error();
  const response=await fetch(passwordRange+hex.slice(0,5),{
   credentials:"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer",
   headers:{"Add-Padding":"true"},signal:controller.signal
  });
  if(response.status!==200)throw Error();
  const rows=(await response.text()).trim().split(/\r?\n/);
  if(!current())return false;
  // Padded replies contain at least 800 rows. Zero-count entries are padding.
  if(rows.length<800||!rows.every(row=>/^[A-F0-9]{35}:\d+$/i.test(row))||
     !rows.some(row=>Number(row.slice(36))>0))throw Error();
  if(rows.some(row=>row.slice(0,35).toUpperCase()===hex.slice(5)&&Number(row.slice(36))>0)){
   status.textContent="Esta contraseña aparece en filtraciones conocidas. Elige otra contraseña única que no uses en otros sitios.";
   return false;
  }
  return true;
 }catch{
  if(current())status.textContent="No se pudo comprobar la contraseña. No se guardó ningún cambio. Revisa tu conexión y vuelve a intentarlo.";
  return false;
 }finally{clearTimeout(timeout);}
}
let authPending=false;
$("#authForm").addEventListener("submit",async e=>{
 e.preventDefault();
 if(!authClient||authPending||e.currentTarget.hidden||!$("#accountDialog").open)return;
 authPending=true;
 const panel=++accountRevision,session=sessionRevision;
 const current=()=>panel===accountRevision&&session===sessionRevision&&$("#accountDialog").open;
 clearResetFeedback();
 const buttons=e.currentTarget.querySelectorAll("button");
 buttons.forEach(b=>b.disabled=true);
 const credentials={email:$("#authEmail").value.trim(),password:$("#authPassword").value};
 $("#authPassword").value="";
 try{
 const signup=e.submitter?.value==="signup";
 const problem=signup&&passwordProblem(credentials.password);
 if(problem){$("#accountStatus").textContent=problem;return;}
 if(signup){
  const unchanged=()=>current()&&$("#authEmail").value.trim()===credentials.email&&!sessionUserId;
  const allowed=await checkNewPassword(credentials.password,$("#accountStatus"),unchanged);
  if(!unchanged()){
   if(current())$("#accountStatus").textContent="Los datos cambiaron. Revisa la cuenta antes de continuar.";
   return;
  }
  if(!allowed)return;
 }
 $("#accountStatus").textContent=signup?"Creando cuenta…":"Iniciando sesión…";
 const {data,error}=signup?await authClient.auth.signUp({...credentials,options:{emailRedirectTo:"https://demon-codi.github.io/Filo-app/"}}):await authClient.auth.signInWithPassword(credentials);
 // A dismissed form can finish after Cuenta has been reopened. Only a
 // confirmed, still-current session can update the newly opened panel.
 const user=data?.session?.user;
 if(!current()){
  if(user?.id&&user.id===sessionUserId&&session===sessionRevision&&$("#accountDialog").open)openAccount();
  return;
 }
 if(error){$("#accountStatus").textContent=(signup&&passwordRejection(error))||({invalid_credentials:"Correo o contraseña incorrectos.",email_not_confirmed:"Confirma tu correo antes de iniciar sesión.",over_email_send_rate_limit:"Espera antes de solicitar otro correo.",over_request_rate_limit:"Demasiados intentos. Espera unos minutos."}[error.code]||"No se pudo iniciar sesión. Inténtalo más tarde.");return;}
 if(user&&user.id!==sessionUserId){openAccount();return;}
 // SIGNED_IN owns the catalog refresh, including logins from another tab.
 accountState(user||null);
 if(signup&&!data.session)$("#accountStatus").textContent="Revisa tu correo para confirmar tu cuenta.";
 }catch{if(current())$("#accountStatus").textContent="Error de conexión.";}
 finally{authPending=false;buttons.forEach(b=>b.disabled=false);}
});
$("#logoutBtn").onclick=async()=>{
 const button=$("#logoutBtn");
 // Invalidate an in-flight getUser before revoking this session.
 accountRevision++;
 privacyButton.disabled=false;
 button.disabled=true;
 try{
  let pushWarning=false;
  try{await disableDevicePush();}catch{pushWarning=true;}
  const {error}=await authClient.auth.signOut({scope:"local"});
  if(error)throw error;
  if(pushWarning)$("#accountStatus").textContent="Sesión cerrada. No se pudo confirmar la desactivación de todos los avisos.";
 }catch{$("#accountStatus").textContent="No se pudo cerrar la sesión.";}
 finally{button.disabled=false;}
};

// Only the opt-in link displays timings. No telemetry or persistent history.
function measureCatalog(start,ready){
 const revision=catalogSearchRevision;
 let interrupted=document.hidden;
 const visibility=()=>{if(document.hidden)interrupted=true;};
 document.addEventListener("visibilitychange",visibility);
 ready.then(()=>{
  const end=performance.now();
  document.removeEventListener("visibilitychange",visibility);
  const panel=document.createElement("section");
  panel.id="loadReport";
  panel.className="section";
  panel.setAttribute("aria-label","Medición de carga");
  const add=(tag,cls,text)=>{
   const el=document.createElement(tag);
   el.className=cls;
   el.textContent=text;
   panel.append(el);
   return el;
  };
  const version=new URL($('script[src^="app.js?v="]').src).searchParams.get("v");
  const nav=performance.getEntriesByType?.("navigation")?.[0];
  const mode=nav?.type==="reload"?"RECARGA":nav?.type==="navigate"?"APERTURA":"MEDICIÓN";
  add("p","eyebrow","FILO · V"+version+" · "+mode);
  const seconds=ms=>(ms/1000).toFixed(2).replace(".",",")+" s";
  if(interrupted||nav?.type==="back_forward"||revision!==catalogSearchRevision){
   add("h2","","Medición interrumpida");
   add("p","muted","Vuelve a medir sin cambiar de pestaña.");
  }else if(!$("#shopList").querySelector(".shop-card .primary-button:enabled")){
   add("h2","","Sin medición");
   add("p","muted","No hubo una barbería disponible al abrir. Revisa la conexión y los filtros.");
  }else{
   add("h2","","Catálogo listo en "+seconds(end));
   add("p","muted","De ese tiempo, "+seconds(end-start)+" correspondieron a consultar y mostrar las barberías.");
   const entries=performance.getEntriesByType?.("resource")||[];
   const bytes=[nav,...entries].reduce((sum,r)=>sum+(r?.transferSize||0),0);
   add("p","muted",bytes?"Transferencia parcial · "+Math.ceil(bytes/1000)+" kB registrados por el navegador.":"Transferencia no disponible o servida desde caché.");
  }
  const repeat=add("button","primary-button","Volver a medir");
  repeat.type="button";
  repeat.style.minHeight="44px";
  repeat.onclick=()=>location.reload();
  const close=add("button","primary-button","Cerrar");
  close.type="button";
  close.style.cssText="margin-left:8px;min-height:44px;background:var(--panel);color:var(--white)";
  close.onclick=()=>panel.remove();
  $("main").prepend(panel);
  window.addEventListener("pageshow",e=>{if(e.persisted)panel.remove();});
 });
}
const measureLoad=location.search==="?medir=1"&&!location.hash;
const catalogStart=measureLoad?performance.now():0;
const initialCatalog=loadCatalog();
if(measureLoad)measureCatalog(catalogStart,initialCatalog);
if("serviceWorker" in navigator&&location.protocol.startsWith("http")){
 // Avoid competing with the first catalog request for a full offline download.
 // Still install on a slow or failed connection, and check updates immediately.
 const register=()=>navigator.serviceWorker.register("./sw.js").catch(()=>{});
 if(navigator.serviceWorker.controller)register();
 else Promise.race([initialCatalog,new Promise(resolve=>setTimeout(resolve,3000))]).then(register);
}

let selectedShop=null, slotRequest=0, bookingRevision=0;
const slotClock=new Intl.DateTimeFormat("es-VE",{timeZone:"America/Caracas",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
function halfHourSlots(rows){
 const slots=[];
 for(const {slot} of rows){
  const date=new Date(slot);
  if(!slot||!Number.isFinite(date.getTime())||date.getUTCSeconds()||date.getUTCMilliseconds())continue;
  const time=slotClock.format(date);
  if(/:(00|30)$/.test(time))slots.push([slot,time]);
 }
 return slots;
}
function todayVE(){
 const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Caracas",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
 const {year,month,day}=Object.fromEntries(parts.map(p=>[p.type,p.value]));
 return year+"-"+month+"-"+day;
}
function options(el,rows){el.replaceChildren(...rows.map(([v,t])=>new Option(t,v)));}
function servicePrice(service){
 return service.name+" · $"+Number(service.price).toFixed(2)+" · "+service.duration_minutes+" min";
}
// Bound the UI wait even when the SDK or network never settles. An interrupted
// write may already have committed, so the caller must reconcile by reading.
async function bookingRequest(query,timeout=15000){
 const controller=new AbortController();
 let timer;
 try{
  const request=typeof query.abortSignal==="function"?query.abortSignal(controller.signal):query;
  const deadline=new Promise((_,reject)=>{
   timer=setTimeout(()=>{
    reject(Error("Booking request timed out"));
    controller.abort();
   },timeout);
  });
  return await Promise.race([request,deadline]);
 }finally{clearTimeout(timer);}
}

// Same public options as the shop profile. Never request slots or show
// the form until the session has been checked and the user is still waiting.
async function bookingOptions(shop){
 return bookingRequest(Promise.all([
  authClient.from("services").select("id,name,price,currency,duration_minutes").eq("barbershop_id",shop.id).eq("active",true),
  authClient.from("barbers").select("id,name").eq("barbershop_id",shop.id).eq("active",true)
 ]));
}

async function startBooking(shop,preferred={}){
 // Closing the dialog never cancels a POST. Reuse its locked selection while
 // waiting for the result, including a verification interrupted by dismissal.
 const previous=bookingAttempt;
 if(previous?.customer&&previous.revision===sessionRevision&&!previous.noMatch){
  if(previous.booking.barbershop_id===shop.id){
   $("#bookingDialog").showModal();
   if(previous.uncertain)await verifyAttempt();
   return;
  }
  if(!previous.uncertain){
   showMessage("Reserva en curso","Espera la respuesta de tu reserva anterior. Puedes consultarla en Mis citas.");
   return;
  }
 }
 const revision=sessionRevision,request=++bookingRevision,expected=sessionUserId;
 const current=()=>revision===sessionRevision&&request===bookingRevision;
 const loading=$("#bookingLoading");
 loading.showModal();
 try{
  // A failed public read must not delay sign-in or reject after dismissal.
  const identity=bookingRequest(authClient.auth.getUser());
  const choices=expected?bookingOptions(shop).catch(()=>null):null;
  const {data:u,error:ue}=await identity;
  if(!current()||!loading.open)return;
  if(ue||!u?.user?.id||(expected&&u.user.id!==expected)){
   loading.close();
   await openAccount();
   return;
  }
  const result=await (choices||bookingOptions(shop));
  if(!current()||!loading.open)return;
  if(!result)throw Error();
  const [s,b]=result;
  if(s.error||b.error)throw Error();
  if(!s.data.length||!b.data.length){
   loading.close();
   showMessage(shop.name,"No hay servicios o barberos disponibles.");
   return;
  }
  resetBookingAttempt();
  selectedShop=shop;
  $("#dialogShopName").textContent=shop.name;
  $("#dialogDescription").textContent="";
  const services=$("#serviceSelect");
  options(services,s.data.map(x=>[x.id,servicePrice(x)]));
  options($("#barberSelect"),b.data.map(x=>[x.id,x.name]));
  if(s.data.some(x=>x.id===preferred.service))services.value=preferred.service;
  if(b.data.some(x=>x.id===preferred.barber))$("#barberSelect").value=preferred.barber;
  const caracasToday=todayVE();
  $("#dateInput").min=caracasToday;$("#dateInput").value=caracasToday;
  bookingShortcuts(caracasToday);
  loading.close();
  $("#bookingDialog").showModal();
  const row=$("#barberSelectChoices");
  row.scrollLeft=row.querySelector('[aria-pressed=true]')?.offsetLeft||0;
  $("#dateInputChoices").scrollLeft=0;
  await refreshSlots();
 }catch{
  if(!current()||!loading.open)return;
  loading.close();
  // Never offer a fresh form over a booking that may already be in flight.
  if($("#bookingDialog").open)return;
  showMessage("No se pudo abrir la reserva","No se envió la reserva. Revisa tu conexión e inténtalo de nuevo.");
  const retry=document.createElement("button");
  retry.type="button";
  retry.className="primary-button";
  retry.style.width="100%";
  retry.textContent="Volver a abrir el formulario";
  retry.onclick=()=>{
   if(!current()||!$("#messageDialog").open||!retry.isConnected||retry.disabled)return;
   retry.disabled=true;
   $("#messageDialog").close();
   startBooking(shop,preferred);
  };
  $("#messageBody").append(retry);
 }
}
// Native inputs remain authoritative. Shortcuts dispatch the same change events.
function choices(field,items){
 const out=$("#"+field.id+"Choices");
 out.replaceChildren();
 out.hidden=!items.length;
 for(const [value,label] of items){
  const button=document.createElement("button");
  button.type="button";
  button.textContent=label;
  button.value=value;
  button.setAttribute("aria-pressed",String(field.value===value));
  button.onclick=()=>{
   if(field.disabled||bookingAttempt||field.value===value)return;
   field.value=value;
   field.dispatchEvent(new Event("change",{bubbles:true}));
  };
  out.append(button);
 }
}
function bookingShortcuts(day){
 const barber=$("#barberSelect");
 choices(barber,Array.from(barber.options,x=>[x.value,x.text]));
 const more=$("#moreDates");
 const dates=$("#dateInputChoices");
 const format=new Intl.DateTimeFormat("es-VE",{timeZone:"UTC",weekday:"short",day:"numeric",month:"short"});
 choices($("#dateInput"),Array.from({length:7},(_,i)=>{
  const date=new Date(Date.parse(day)+i*86400000);
  return [date.toISOString().slice(0,10),i?format.format(date):"Hoy"];
 }));
 dates.append(more);
 more.classList.remove("picked");
 more.querySelector("span").textContent="Otra fecha";
 dates.scrollLeft=0;
}
$("#bookingForm").addEventListener("change",({target})=>{
 const out=$("#"+target.id+"Choices");
 if(!out)return;
 for(const button of out.querySelectorAll("button"))button.setAttribute("aria-pressed",String(button.value===target.value));
 if(target.id==="dateInput"){
  const selected=out.querySelector('[aria-pressed=true]');
  const more=$("#moreDates");
  const custom=!selected&&target.value&&target.validity.valid;
  more.classList.toggle("picked",!!custom);
  more.querySelector("span").textContent=custom?target.value.split("-").reverse().join("/"):"Otra fecha";
  if(selected&&document.activeElement===target)selected.scrollIntoView({block:"nearest",inline:"nearest"});
 }
});
const retrySlots=$("#retrySlots"),slotStatus=$("#slotStatus");
async function refreshSlots({announce=false}={}){
 if(bookingAttempt||!$("#bookingDialog").open)return;
 const req=++slotRequest,el=$("#timeSelect");
 retrySlots.hidden=true;
 slotStatus.textContent="";
 $("#bookingSummary").hidden=true;
 choices(el,[]);
 submitBooking.disabled=true;
 el.disabled=true;
 if(!$("#dateInput").validity.valid){
  options(el,[["","Elige una fecha válida"]]);
  slotStatus.textContent="Elige hoy o una fecha posterior.";
  return;
 }
 if(!navigator.onLine){
  // The global connection banner is outside the active modal.
  options(el,[["","Sin conexión"]]);
  slotStatus.textContent="Sin conexión. Consultaremos los horarios cuando vuelva Internet.";
  return;
 }
 if(announce)slotStatus.textContent="Consultando horarios…";
 options(el,[["","Cargando…"]]);
 try{
  const {data,error}=await bookingRequest(authClient.rpc("filo_available_slots",{p_barber:$("#barberSelect").value,p_service:$("#serviceSelect").value,p_day:$("#dateInput").value}));
  if(req!==slotRequest)return;
  if(error)throw error;
  const slots=halfHourSlots(data);
  options(el,[["",slots.length?"Selecciona hora":"Sin horarios disponibles"],...slots]);
  el.disabled=!slots.length;
  choices(el,slots);
  if(!slots.length)slotStatus.textContent="Sin horarios disponibles. Prueba otra fecha o barbero.";
  else if(announce)slotStatus.textContent="Horarios actualizados. Elige una hora para continuar.";
 }catch{
  if(req!==slotRequest)return;
  options(el,[["","Error al consultar horarios"]]);
  slotStatus.textContent="No se pudieron cargar las horas. Revisa tu conexión y vuelve a consultar.";
  retrySlots.hidden=false;
 }
}
retrySlots.onclick=()=>{if(!retrySlots.hidden)refreshSlots({announce:true});};
$("#timeSelect").addEventListener("change",event=>{
 submitBooking.disabled=!!bookingAttempt||event.target.disabled||!event.target.value||!navigator.onLine;
 if(!submitBooking.disabled)slotStatus.textContent="";
 const summary=$("#bookingSummary");
 summary.hidden=!event.target.value;
 summary.textContent=["#serviceSelect","#barberSelect","#dateInput","#timeSelect"].map(id=>{
  const field=$(id);
  return field.selectedOptions?.[0]?.textContent||field.value.split("-").reverse().join("/");
 }).join(" · ");
});
for(const id of ["#serviceSelect","#barberSelect","#dateInput"])$(id).addEventListener("change",()=>refreshSlots({announce:true}));
const submitBooking=$("#bookingForm").querySelector("button[type=submit]"),verifyBooking=$("#verifyBooking");
let bookingAttempt=null;
function lockBooking(locked){
 for(const id of ["serviceSelect","barberSelect","dateInput","timeSelect"])$("#"+id).disabled=locked;
 for(const button of document.querySelectorAll(".choices button"))button.disabled=locked;
 submitBooking.disabled=locked;
}
function resetBookingAttempt(){
 bookingAttempt=null;
 lockBooking(false);
 submitBooking.hidden=false;
 verifyBooking.hidden=true;
}
function currentAttempt(attempt){
 return bookingAttempt===attempt&&attempt.revision===sessionRevision;
}
function activeAttempt(attempt){
 return currentAttempt(attempt)&&$("#bookingDialog").open;
}
$("#bookingDialog").addEventListener("close",()=>{
 if($("#bookingDialog").open)return;
 slotRequest++;
 if(bookingAttempt&&!bookingAttempt.customer)resetBookingAttempt();
});
function confirmBooking(){
 resetBookingAttempt();
 if(!$("#bookingDialog").open)return;
 $("#bookingDialog").close();
 showMessage("¡Reserva confirmada!","Tu cita está confirmada. Pagarás en la barbería.");
 refreshUnread();
}
async function verifyAttempt(){
 const attempt=bookingAttempt;
 if(!attempt?.uncertain||!activeAttempt(attempt))return;
 const description=$("#dialogDescription");
 submitBooking.hidden=true;
 verifyBooking.hidden=false;
 verifyBooking.disabled=true;
 if(!navigator.onLine){
  attempt.waitingForNetwork=true;
  description.textContent="Se perdió la conexión. Verificaremos tu cita al reconectar. No repitas la reserva.";
  return;
 }
 description.textContent="Verificando tu cita…";
 // Keep the disconnect recorded until the in-flight read settles. A matching
 // result still counts, otherwise retry once on the new connection.
 if(attempt.checking)return;
 attempt.waitingForNetwork=false;
 attempt.checking=true;
 attempt.noMatch=false;
 try{
  // Only a confirmed row for this customer and the exact requested slot counts.
  const b=attempt.booking;
  const {data,error}=await bookingRequest(authClient.from("bookings").select("id")
   .eq("customer_id",attempt.customer).eq("barbershop_id",b.barbershop_id)
   .eq("barber_id",b.barber_id).eq("service_id",b.service_id)
   .eq("appointment_at",b.appointment_at).eq("status","confirmed").maybeSingle());
  if(!currentAttempt(attempt))return;
  attempt.noMatch=!error&&data===null;
  if(!error&&data?.id){confirmBooking();return;}
 }catch{/* Keep the original selection for a read-only retry. */}
 attempt.checking=false;
 if(!activeAttempt(attempt))return;
 if(attempt.waitingForNetwork||!navigator.onLine)return verifyAttempt();
 // A transport retry can conflict with the customer's own committed booking.
 // Offer another slot only after ruling out that exact confirmed appointment.
 if(attempt.conflict&&attempt.noMatch){
  resetBookingAttempt();
  description.textContent="Ese turno acaba de ocuparse. Elige otro.";
  await refreshSlots();
  return;
 }
 description.textContent="No pudimos verificar tu cita. Vuelve a verificar o consulta Mis citas antes de reservar de nuevo.";
 verifyBooking.disabled=false;
}
verifyBooking.onclick=verifyAttempt;
$("#bookingForm").addEventListener("submit",async e=>{
 e.preventDefault();
 const time=$("#timeSelect");
 if(!navigator.onLine||!selectedShop||!time.value||time.disabled||bookingAttempt)return;
 const booking={barbershop_id:selectedShop.id,barber_id:$("#barberSelect").value,
  service_id:$("#serviceSelect").value,appointment_at:time.value,payment_method:"at_shop"};
 const attempt=bookingAttempt={revision:sessionRevision,booking};
 lockBooking(true);
 $("#dialogDescription").textContent="Comprobando tu sesión…";
 try{
  const {data:u,error:ue}=await bookingRequest(authClient.auth.getUser());
  // Let queued connection or dismissal events invalidate this attempt before writing.
  await new Promise(resolve=>setTimeout(resolve,0));
  if(!activeAttempt(attempt))return;
  if(ue||!u.user||u.user.id!==sessionUserId||!navigator.onLine)throw Error();
  attempt.customer=u.user.id;
  $("#dialogDescription").textContent="Enviando tu reserva. Espera la confirmación.";
  const {error}=await bookingRequest(authClient.from("bookings").insert({...booking,customer_id:u.user.id}));
  if(!currentAttempt(attempt))return;
  if(error)throw error;
  confirmBooking();
  return;
 }catch(error){
  if(!currentAttempt(attempt))return;
  if(attempt.customer){
   attempt.conflict=error?.code==="23P01";
   attempt.uncertain=true;
   await verifyAttempt();
   return;
  }
 }
 resetBookingAttempt();
 if(!$("#bookingDialog").open)return;
 $("#dialogDescription").textContent="No se pudo comprobar tu sesión. Revisa tu conexión e inténtalo de nuevo.";
 await refreshSlots();
});
let bookingsRevision=0;
function addCustomerCancellation(card,state,id,customer,revision){
 const button=document.createElement("button"),notice=document.createElement("span");
 button.type="button";
 button.className="primary-button";
 button.textContent="Cancelar cita";
 notice.setAttribute("role","status");
 notice.hidden=true;
 card.append(button,notice);
 const current=()=>revision===bookingsRevision&&$("#messageDialog").open&&card.isConnected;
 function report(message){
  notice.hidden=false;
  notice.textContent=message;
 }
 function cancelled(){
  state.textContent="Cancelada";
  card.dataset.period="1";
  button.remove();
  report("Cancelación confirmada.");
  refreshUnread();
 }
 // A lost response may follow a committed change. Retries on this card only read.
 async function verify(){
  if(!current()||button.disabled)return;
  button.disabled=true;
  button.textContent="Verificar cancelación";
  report("Verificando la cancelación…");
  try{
   if(navigator.onLine){
    const {data,error}=await bookingRequest(authClient.from("bookings").select("id,status")
     .eq("id",id).eq("customer_id",customer).maybeSingle());
    if(!current())return;
    if(!error&&data?.id===id){
     if(data.status==="cancelled")return cancelled();
     if(["pending","confirmed"].includes(data.status)){
      report((data.status==="confirmed"?"La cita sigue confirmada.":"La cita sigue pendiente.")+
       " Vuelve a abrir Mis citas si quieres cancelarla.");
      return;
     }
    }
   }
  }catch{/* Leave verification available without repeating the update. */}
  finally{button.disabled=false;}
  if(current())report("No se pudo comprobar la cancelación. Verifica de nuevo cuando tengas conexión.");
 }
 button.onclick=async()=>{
  if(!current()||button.disabled)return;
  if(!navigator.onLine)return report("Sin conexión. No se envió la cancelación.");
  if(!confirm("¿Cancelar esta cita?"))return;
  button.disabled=true;
  report("Cancelando la cita…");
  try{
   const {data,error}=await bookingRequest(authClient.from("bookings").update({status:"cancelled"})
    .eq("id",id).eq("customer_id",customer).in("status",["pending","confirmed"]).select("id,status"));
   if(!current())return;
   if(!error&&data?.length===1&&data[0].id===id&&data[0].status==="cancelled")return cancelled();
  }catch{/* Check the result below. */}
  if(!current())return;
  button.onclick=verify;
  button.disabled=false;
  await verify();
 };
}
// Show the sheet before network I/O. Its status node identifies this opening,
// even if another sheet reuses the same dialog before a late response arrives.
async function customerList(title,read,render,failure){
 const dialog=$("#messageDialog"),out=$("#messageBody"),status=document.createElement("span");
 const session=sessionRevision,expected=sessionUserId;
 showMessage(title,"");
 status.setAttribute("role","status");
 status.textContent="Cargando…";
 out.replaceChildren(status);
 const current=()=>session===sessionRevision&&dialog.open&&status.parentNode===out;
 try{
  // The server enforces RLS. A known session can start both reads together,
  // but never render until getUser confirms the same identity.
  const [identity,rows]=await Promise.all([
   bookingRequest(authClient.auth.getUser()),
   expected?bookingRequest(read(expected)):null
  ]);
  if(!current())return;
  const id=identity.data?.user?.id;
  if(identity.error||!id||expected&&expected!==id){
   dialog.close();
   await openAccount();
   return;
  }
  const {data,error}=rows||await bookingRequest(read(id));
  if(!current())return;
  if(error||!Array.isArray(data)||sessionUserId!==id)throw Error();
  out.replaceChildren();
  render(data,id,out);
 }catch{
  if(current())status.textContent=failure;
 }
}
// Reuse the formatter across all rows without retaining any user data.
let appointmentFormat;
function appointmentTime(value){
 const date=new Date(value);
 if(!Number.isFinite(date.getTime()))return "Fecha no disponible";
 appointmentFormat??=new Intl.DateTimeFormat("es-VE",{timeZone:"America/Caracas",dateStyle:"medium",timeStyle:"short"});
 return appointmentFormat.format(date);
}
function tabs(container,labels,select){
 const row=document.createElement("div");
 row.className="chips";
 for(const [index,label] of labels.entries()){
  const button=document.createElement("button");
  button.type="button";button.textContent=label;
  button.onclick=()=>{
   for(const item of row.children)item.setAttribute("aria-pressed",String(item===button));
   select(index);
  };
  row.append(button);
 }
 container.prepend(row);
 return row;
}
async function loadBookings(){
 const revision=++bookingsRevision;
 return customerList("Mis citas",id=>authClient.from("bookings")
  .select("id,barbershop_id,appointment_at,status,price,currency,barbershops(name,address),services(name),barbers(name)")
  .eq("customer_id",id).order("appointment_at",{ascending:false}).limit(100),(data,id,out)=>{
 out.style.whiteSpace="normal";
 const empty=document.createElement("p");
 out.append(empty);
 const switcher=tabs(out,["Próximas","Historial"],index=>{
  let count=0;
  for(const row of out.querySelectorAll(".booking-card")){
   row.hidden=row.dataset.period!==String(index);
   if(!row.hidden)count++;
  }
  empty.textContent=count?"":!data.length?"Todavía no tienes citas.":index?"Todavía no tienes historial.":"No tienes citas próximas.";
 });
 const upcoming=x=>["pending","confirmed"].includes(x.status)&&new Date(x.appointment_at)>new Date();
 const future=data.filter(upcoming).reverse();
 const upcomingSet=new Set(future);
 for(const x of [...future,...data.filter(x=>!upcomingSet.has(x))]){
 const card=document.createElement("article");card.className="booking-card";
 card.dataset.period=upcomingSet.has(x)?"0":"1";
 const title=document.createElement("strong");title.textContent=x.barbershops?.name||"Barbería";
 const state=document.createElement("strong");state.className="status-tag";state.textContent=({pending:"Pendiente",confirmed:"Confirmada",cancelled:"Cancelada",completed:"Completada"}[x.status]||x.status);
 const info=document.createElement("span");info.textContent=[x.services?.name,x.barbers?.name].filter(Boolean).join(" · ");
 const date=document.createElement("span");date.textContent=appointmentTime(x.appointment_at)+" (Venezuela)";
 const price=document.createElement("strong");price.textContent="USD "+Number(x.price).toFixed(2)+" · Pago en barbería";
 const more=document.createElement("details"),summary=document.createElement("summary");
 summary.textContent="Ver detalles";
 more.append(summary,price);
 if(x.barbershops?.address){
  const address=document.createElement("p");address.textContent=x.barbershops.address;more.append(address);
 }
 card.append(title,state,info,date,more);if(["pending","confirmed"].includes(x.status)&&new Date(x.appointment_at)>new Date()){
  addCustomerCancellation(card,state,x.id,id,revision);
 }
 if(x.status==="completed"){const rate=document.createElement("button");rate.type="button";rate.textContent="Valorar servicio";rate.onclick=()=>{if(revision===bookingsRevision)openReview(x);};card.append(rate);}out.append(card);}
 switcher.children[future.length||!data.length?0:1].click();
 },"No se pudieron consultar tus citas.");
}

let businessOpenRevision=0;
let scheduleRevision=0;
function resetSchedule(){
 scheduleRevision++;hoursRequest++;blocksRevision++;
 for(const id of ["hoursList","blocksList","hoursStatus","blocksStatus"])$("#"+id).replaceChildren();
 for(const id of ["hoursForm","blocksForm"]){
  const form=$("#"+id);
  form.reset();
  form.querySelector("button").disabled=!$("#hoursBarber").value;
 }
}
function resetShopSelection(){
 clearSetupGuide();
 businessOpenRevision++;
 editingItem=null;
 $("#hoursBarber").replaceChildren();
 resetSchedule();
 for(const id of ["addBarber","addService"]){
  const form=$("#"+id);
  form.reset();
  form.querySelector("button").disabled=false;
 }
 $("#shopImageFile").value="";
 $("#shopImageStatus").textContent="";
 $("#shopImageUpload").disabled=$("#shopImageDelete").disabled=false;
}
function clearBusinessPanel(){resetShopSelection();agendaRequest++;catalogRequest++;statsRequest++;subscriptionRequest++;for(const id of ["businessList","ownerBarbers","ownerServices","statsResults","subscriptionDetails","businessShop","agendaBarber"])document.getElementById(id).replaceChildren();for(const id of ["businessStatus","catalogStatus","statsStatus","subscriptionStatus"])document.getElementById(id).textContent="";}
$("#businessClose").onclick=()=>{$("#businessDialog").close();};
$("#businessDialog").addEventListener("close",()=>{if(!$("#businessDialog").open)clearBusinessPanel();});
$("#businessBtn").onclick=async()=>{
 const revision=++businessOpenRevision;
 try{
 const {data:u,error:ue}=await authClient.auth.getUser();if(revision!==businessOpenRevision)return;if(ue||!u.user)throw Error();
 const {data,error}=await authClient.from("barbershops").select("id,name").eq("owner_id",u.user.id).order("name");if(revision!==businessOpenRevision)return;if(error)throw error;
 $("#accountDialog").close();options($("#businessShop"),data.map(x=>[x.id,x.name]));$("#businessDialog").showModal();await Promise.all([businessAgenda(),ownerCatalog(),loadStats(),loadSubscription()]);
 }catch{if(revision!==businessOpenRevision)return;$("#accountStatus").textContent="No se pudo abrir FILO Business.";}
};
let agendaRequest=0;
async function businessAgenda(){
 const request=++agendaRequest,shop=$("#businessShop").value,list=$("#businessList"),status=$("#businessStatus");
 list.replaceChildren();status.textContent="Cargando…";
 if(!shop){status.textContent="No tienes barberías asignadas.";return;}
 try{
 const barberFilter=$("#agendaBarber");let barberId="";if(barberFilter){const previous=barberFilter.dataset.shop===shop?barberFilter.value:"";const {data:workers,error:workerError}=await authClient.from("barbers").select("id,name,active").eq("barbershop_id",shop).order("name");if(request!==agendaRequest)return;if(workerError)throw workerError;options(barberFilter,[["","Todos los barberos"],...workers.map(w=>[w.id,w.name+(w.active?"":" (inactivo)")])]);barberFilter.dataset.shop=shop;barberFilter.value=workers.some(w=>w.id===previous)?previous:"";barberId=barberFilter.value;}
 const day=$("#agendaDay")?.value||todayVE();if($("#agendaDay"))$("#agendaDay").value=day;const next=new Date(Date.parse(day+"T00:00:00Z")+86400000).toISOString().slice(0,10);let query=authClient.from("bookings").select("id,appointment_at,status,price,currency,services(name),barbers(name)").eq("barbershop_id",shop).gte("appointment_at",day+"T00:00:00-04:00").lt("appointment_at",next+"T00:00:00-04:00").order("appointment_at",{ascending:true}).limit(500);if(barberId)query=query.eq("barber_id",barberId);const {data,error}=await query;
 if(request!==agendaRequest)return;if(error)throw error;
 const filter=$("#agendaStatus")?.value||"all";const visible=data.filter(x=>filter==="all"||x.status===filter);status.textContent=visible.length+" citas · "+data.filter(x=>x.status==="confirmed").length+" confirmadas · "+data.filter(x=>x.status==="completed").length+" completadas"+(data.length===500?" · Límite de 500 citas":"");
 for(const x of visible){
 const card=document.createElement("article");card.className="shop-card";const body=document.createElement("div");body.className="shop-content";
 const p=document.createElement("p");p.textContent=(x.services?.name||"Servicio")+" · "+(x.barbers?.name||"Barbero")+" · "+new Date(x.appointment_at).toLocaleString("es-VE",{timeZone:"America/Caracas"})+" · "+x.currency+" "+x.price+" · "+({pending:"Pendiente",confirmed:"Confirmada",cancelled:"Cancelada",completed:"Completada"}[x.status]||x.status);body.append(p);
 const actions=x.status==="pending"?[["confirmed","Confirmar"],["cancelled","Cancelar"]]:x.status==="confirmed"?[["cancelled","Cancelar"],...(new Date(x.appointment_at)<=new Date()?[["completed","Completar"]]:[])]:[];
 for(const [next,label] of actions){const btn=document.createElement("button");btn.className="primary-button";btn.textContent=label;btn.onclick=async()=>{if(next==="cancelled"&&!window.confirm("¿Cancelar esta cita?"))return;btn.disabled=true;try{const {data,error}=await authClient.from("bookings").update({status:next}).eq("id",x.id).eq("barbershop_id",shop).eq("status",x.status).select("id");if(request!==agendaRequest)return;if(error||data.length!==1)throw Error();await businessAgenda();await loadStats();}catch{if(request!==agendaRequest)return;status.textContent="No se pudo actualizar la cita. Actualiza la agenda.";btn.disabled=false;}};body.append(btn);}
 card.append(body);list.append(card);
 }
 }catch{if(request===agendaRequest)status.textContent="No se pudo cargar la agenda.";}
}
$("#businessShop").onchange=()=>{resetShopSelection();businessAgenda();ownerCatalog();loadStats();loadSubscription();};
$("#businessRefresh").onclick=businessAgenda;

if($("#agendaDay"))$("#agendaDay").onchange=businessAgenda;
if($("#agendaStatus"))$("#agendaStatus").onchange=businessAgenda;
if($("#agendaToday"))$("#agendaToday").onclick=()=>{$("#agendaDay").value=todayVE();businessAgenda();};
if($("#agendaBarber"))$("#agendaBarber").onchange=businessAgenda;
let catalogRequest=0;
// Only check the weekly schedule. Live availability also depends on bookings and blocks.
let setupCatalog=null;
function clearSetupGuide(){
 setupCatalog=null;
 $("#setupGuide").hidden=true;
 $("#setupHint").textContent="";
 $("#setupNext").onclick=null;
}
function setupStep(barbers,services){
 const workers=barbers.filter(x=>x.active);
 const active=services.filter(x=>x.active);
 if(!workers.length)return barbers.length
  ? ["Activa un barbero para asignarle un horario.","Ver barberos","#ownerBarbers button:last-child"]
  : ["Agrega al primer barbero del local.","Agregar barbero","#newBarber"];
 if(!active.length)return services.length
  ? ["Activa al menos un servicio para que tus clientes puedan elegirlo.","Ver servicios","#ownerServices button:last-child"]
  : ["Indica el nombre, el precio y la duración de un servicio.","Agregar servicio","#newService"];
 const minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3,5));
 const shortest=Math.min(...active.map(x=>x.duration_minutes));
 const missing=workers.filter(x=>!x.barber_hours?.some(h=>minutes(h.closes)-minutes(h.opens)>=shortest));
 if(!missing.length)return null;
 const worker=missing[0];
 const hint=worker.barber_hours?.length
  ? "Los turnos de "+worker.name+" son más cortos que el servicio más breve ("+shortest+" min). Ajusta su horario."
  : "Asigna un horario a "+worker.name+" con al menos "+shortest+" min para atender un servicio.";
 return [hint,"Configurar horario","#hoursDay",worker.id];
}
function showSetupGuide(){
 const catalog=setupCatalog;
 if(!catalog||catalog.shop!==$("#businessShop").value)return;
 const step=setupStep(catalog.barbers,catalog.services);
 $("#setupGuide").hidden=false;
 $("#setupTitle").textContent=step?"Prepara tu agenda":"Barberos, servicios y horarios configurados";
 $("#setupHint").textContent=step?step[0]:"La disponibilidad depende de tu suscripción, las citas y los bloqueos.";
 const btn=$("#setupNext");
 btn.hidden=!step;
 btn.textContent=step?.[1]||"";
 btn.onclick=step?()=>{
  if(catalog!==setupCatalog||catalog.shop!==$("#businessShop").value)return;
  const target=$(step[2]);
  if(!target)return;
  target.closest("details").open=true;
  if(step[3]&&$("#hoursBarber").value!==step[3]){
   $("#hoursBarber").value=step[3];
   $("#hoursBarber").onchange();
  }
  target.focus({preventScroll:true});
  target.scrollIntoView({block:"center"});
 }:null;
}
async function ownerCatalog(){
 clearSetupGuide();
 const req=++catalogRequest,shop=$("#businessShop").value,status=$("#catalogStatus");
 for(const id of ["#ownerBarbers","#ownerServices"])$(id).replaceChildren();
 status.textContent="Cargando…";
 if(!shop){status.textContent="No tienes barberías asignadas.";return;}
 try{
 const results=await Promise.all([authClient.from("barbers").select("id,name,active,barber_hours(opens,closes)").eq("barbershop_id",shop),authClient.from("services").select("id,name,price,currency,duration_minutes,active").eq("barbershop_id",shop)]);
 if(req!==catalogRequest)return;
 if(results.some(x=>x.error))throw Error();
 for(const [i,table,target] of [[0,"barbers","#ownerBarbers"],[1,"services","#ownerServices"]]){
 for(const x of results[i].data){
 const row=document.createElement("div"),label=document.createElement("p"),btn=document.createElement("button");
 label.textContent=x.name+(i===1?" · "+x.currency+" "+x.price+" · "+x.duration_minutes+" min":"")+(x.active?" · Activo":" · Inactivo");
 btn.type="button";btn.textContent=x.active?"Desactivar":"Activar";
 btn.onclick=async()=>{btn.disabled=true;try{const {data,error}=await authClient.from(table).update({active:!x.active}).eq("id",x.id).eq("barbershop_id",shop).select("id");if(req!==catalogRequest)return;if(error||data.length!==1)throw Error();await ownerCatalog();}catch{if(req!==catalogRequest)return;status.textContent="No se pudo actualizar.";btn.disabled=false;}};
 const edit=document.createElement("button");edit.type="button";edit.textContent="Editar";edit.onclick=()=>openCatalogEdit(table,shop,x);row.append(label,edit,btn);$(target).append(row);
 }
 }
 const previous=$("#hoursBarber").value;options($("#hoursBarber"),results[0].data.map(x=>[x.id,x.name]));if(results[0].data.some(x=>x.id===previous))$("#hoursBarber").value=previous;
 if(previous!==$("#hoursBarber").value)resetSchedule();
 setupCatalog={shop,barbers:results[0].data,services:results[1].data};
 showSetupGuide();
 await Promise.all([loadHours(),loadBlocks()]);
 if(req===catalogRequest)status.textContent="Catálogo actualizado.";
 }catch{if(req===catalogRequest)status.textContent="No se pudo cargar el catálogo.";}
}
async function addOwnerItem(e,table,fields){
 e.preventDefault();const shop=$("#businessShop").value,btn=e.currentTarget.querySelector("button"),status=$("#catalogStatus");if(!shop)return;
 const form=e.currentTarget,revision=businessOpenRevision;
 if(btn.disabled)return;
 btn.disabled=true;
 try{
  const {error}=await authClient.from(table).insert({barbershop_id:shop,...fields});
  if(revision!==businessOpenRevision)return;
  if(error)throw Error();
  form.reset();
  await ownerCatalog();
 }catch{if(revision===businessOpenRevision)status.textContent="No se pudo guardar. Revisa los datos.";}
 finally{if(revision===businessOpenRevision)btn.disabled=false;}
}
$("#addBarber").onsubmit=e=>addOwnerItem(e,"barbers",{name:$("#newBarber").value.trim()});
$("#addService").onsubmit=e=>addOwnerItem(e,"services",{name:$("#newService").value.trim(),price:Number($("#newPrice").value),currency:$("#newCurrency").value,duration_minutes:Number($("#newDuration").value)});

const weekdays=["Domingo","Lunes","Martes","Miércoles","Jueves","Viernes","Sábado"];
let hoursRequest=0;
async function loadHours(){
 const req=++hoursRequest,b=$("#hoursBarber").value,list=$("#hoursList"),status=$("#hoursStatus");
 list.replaceChildren();status.textContent="Cargando…";
 if(!b){status.textContent="Agrega un barbero primero.";return;}
 try{
 const {data,error}=await authClient.from("barber_hours").select("id,weekday,opens,closes").eq("barber_id",b).order("weekday").order("opens");
 if(req!==hoursRequest)return;if(error)throw Error();
 const worker=setupCatalog?.barbers.find(x=>x.id===b);
 if(worker){worker.barber_hours=data;showSetupGuide();}
 status.textContent=data.length?"Días sin horario: descanso.":"Sin horarios configurados.";
 for(const x of data){
 const row=document.createElement("div"),p=document.createElement("p"),btn=document.createElement("button");
 p.textContent=weekdays[x.weekday]+" · "+x.opens.slice(0,5)+" – "+x.closes.slice(0,5);
 btn.type="button";btn.textContent="Quitar horario";
 btn.onclick=async()=>{if(!window.confirm("¿Quitar este horario? Las citas existentes no se cancelarán."))return;btn.disabled=true;try{const {data,error}=await authClient.from("barber_hours").delete().eq("id",x.id).eq("barber_id",b).select("id");if(req!==hoursRequest)return;if(error||data.length!==1)throw Error();await loadHours();}catch{if(req!==hoursRequest)return;status.textContent="No se pudo quitar el horario.";btn.disabled=false;}};
 row.append(p,btn);list.append(row);
 }
 }catch{if(req===hoursRequest)status.textContent="No se pudieron consultar los horarios.";}
}
$("#hoursBarber").onchange=()=>{resetSchedule();loadHours();loadBlocks();};
$("#hoursForm").onsubmit=async e=>{
 e.preventDefault();const b=$("#hoursBarber").value,opens=$("#hoursOpen").value,closes=$("#hoursClose").value,weekday=Number($("#hoursDay").value),status=$("#hoursStatus"),btn=e.currentTarget.querySelector("button");
 const revision=scheduleRevision;
 if(btn.disabled)return;
 if(!b||opens>=closes){status.textContent="Selecciona un barbero y un horario válido.";return;}
 btn.disabled=true;
 try{
 const {data,error}=await authClient.from("barber_hours").select("id").eq("barber_id",b).eq("weekday",weekday).lt("opens",closes).gt("closes",opens);
 if(revision!==scheduleRevision)return;
 if(error)throw Error();if(data.length){status.textContent="El horario coincide con otro turno.";return;}
 const result=await authClient.from("barber_hours").insert({barber_id:b,weekday,opens,closes});if(revision!==scheduleRevision)return;
 if(result.error)throw Error();await loadHours();
 }catch{if(revision===scheduleRevision)status.textContent="No se pudo guardar el horario.";}finally{if(revision===scheduleRevision)btn.disabled=false;}
};

let editingItem=null;
function openCatalogEdit(table,shop,x){
 editingItem={table,shop,id:x.id};
 $("#editCatalogForm").querySelector('[type="submit"]').disabled=false;
 $("#editName").value=x.name;
 $("#editServiceFields").hidden=table!=="services";
 for(const id of ["#editPrice","#editCurrency","#editDuration"])$(id).disabled=table!=="services";
 $("#editPrice").value=x.price??0;$("#editCurrency").value=x.currency??"USD";$("#editDuration").value=x.duration_minutes??30;
 $("#editStatus").textContent="";$("#editCatalogDialog").showModal();
}
$("#editCatalogClose").onclick=()=>$("#editCatalogDialog").close();
$("#editCatalogForm").onsubmit=async e=>{
 e.preventDefault();const item=editingItem,btn=e.currentTarget.querySelector('[type="submit"]'),status=$("#editStatus");
 if(!item||btn.disabled)return;
 const name=$("#editName").value.trim();if(!name){status.textContent="Escribe un nombre.";return;}
 const fields={name};if(item.table==="services")Object.assign(fields,{price:Number($("#editPrice").value),currency:$("#editCurrency").value,duration_minutes:Number($("#editDuration").value)});
 btn.disabled=true;
 try{const {data,error}=await authClient.from(item.table).update(fields).eq("id",item.id).eq("barbershop_id",item.shop).select("id");
  if(item!==editingItem)return;
  if(error||data.length!==1)throw Error();
  $("#editCatalogDialog").close();
  await ownerCatalog();
 }catch{if(item===editingItem)status.textContent="No se pudo guardar el cambio.";}
 finally{if(item===editingItem)btn.disabled=false;}
};

let statsRequest=0;
async function loadStats(){
 const req=++statsRequest,shop=$("#businessShop").value,status=$("#statsStatus"),out=$("#statsResults"),month=$("#statsMonth");
 out.replaceChildren();if(!month.value)month.value=todayVE().slice(0,7);
 if(!shop||!/^\d{4}-\d{2}$/.test(month.value)){status.textContent="Selecciona una barbería y un mes.";return;}
 status.textContent="Calculando…";
 try{
 const {data,error}=await authClient.rpc("monthly_stats_v1",{p_shop:shop,p_month:month.value+"-01"});
 if(req!==statsRequest)return;
 if(error||!Array.isArray(data))throw Error();
 const counts={pending:0,confirmed:0,cancelled:0,completed:0},money={USD:0},popular=new Map(),performance=new Map();
 let total=0;
 for(const x of data){
  if(x.category==="service"){
   popular.set(x.item,{name:x.name||"Servicio",count:x.completed});
   continue;
  }
  if(x.category!=="worker")throw Error();
  const n=x.pending+x.confirmed+x.completed+x.cancelled;
  total+=n;
  for(const key of Object.keys(counts))counts[key]+=x[key];
  money.USD+=x.cents;
  performance.set(x.item,{name:x.name||"Barbero",total:n,completed:x.completed,cancelled:x.cancelled,cents:x.cents});
 }
 const lines=[["Total de citas",total],["Pendientes",counts.pending],["Confirmadas",counts.confirmed],["Canceladas",counts.cancelled],["Completadas",counts.completed],["Facturación estimada USD (referencia)",(money.USD/100).toFixed(2)],["Servicios más realizados",[...popular.values()].sort((a,b)=>b.count-a.count).slice(0,5).map(x=>x.name+" ("+x.count+")").join(", ")||"Sin servicios completados"]];
 for(const [label,value] of lines){const p=document.createElement("p"),strong=document.createElement("strong");strong.textContent=label+": ";p.append(strong,document.createTextNode(String(value)));out.append(p);}
 const heading=document.createElement("h3");heading.textContent="Rendimiento por barbero";out.append(heading);for(const worker of [...performance.values()].sort((a,b)=>b.completed-a.completed||a.name.localeCompare(b.name))){const p=document.createElement("p");p.textContent=worker.name+" · "+worker.total+" citas · "+worker.completed+" completadas · "+worker.cancelled+" canceladas · $"+(worker.cents/100).toFixed(2)+" estimados";out.append(p);}if(!performance.size){const p=document.createElement("p");p.textContent="Sin citas en este período.";out.append(p);}
 status.textContent="Importes estimados de citas completadas; no representan pagos verificados.";
 }catch{if(req===statsRequest)status.textContent="No se pudieron calcular las estadísticas.";}
}
$("#statsRefresh").onclick=loadStats;
$("#statsMonth").onchange=loadStats;

// Public business contact only. Leave empty until publication is authorized.
const FILO_WHATSAPP="";
const WHATSAPP_BASE="https://wa.me/";
function renewalMessage(shopName){
 const name=shopName.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g," ").trim();
 return ["Hola, FILO. Quiero renovar mi suscripción.","Barbería: "+name,
  "Mensualidad: US$5 por Pago Móvil","Referencia: "].join("\n");
}
function renewalDestination(phone,message){
 if(!WHATSAPP_BASE||!/^[1-9]\d{7,14}$/.test(phone))return null;
 const url=new URL(phone,WHATSAPP_BASE);
 url.searchParams.set("text",message);
 return url.href;
}
function paymentRateSource(url){
 let host="";
 try{host=new URL(url).hostname;}catch{}
 return host==="bcv.today"?"BCV.today (fuente secundaria)":
  host==="www.bcv.org.ve"?"Registro con referencia al BCV":"Fuente sin identificar";
}
function paymentRateFor(day){
 return bookingRequest(authClient.from("exchange_rates")
  .select("value_date,ves_per_usd,source_url").eq("value_date",day).maybeSingle(),8000);
}
// A private calculation only. No form submission, persistence or bank confirmation.
function rateCalculator(parent){
 const panel=$("#rateCalculator").content.firstElementChild.cloneNode(true);
 const input=panel.querySelector("input"),result=panel.querySelector('[role="status"]');
 let day="";
 input.oninput=()=>{
  const raw=input.value.trim();
  if(!raw){result.textContent="";return;}
  if(!/^\d{1,12}([.,]\d{1,8})?$/.test(raw)||Number(raw.replace(",","."))<=0){
   result.textContent="Escribe una tasa positiva sin separadores de miles y con hasta 8 decimales.";
   return;
  }
  // Work in 10^-8 Bs. Round the estimate once, after multiplying by five.
  const [whole,fraction=""]=raw.split(/[.,]/);
  const cents=(BigInt(whole+fraction.padEnd(8,"0"))*5n+500000n)/1000000n;
  if(!cents){result.textContent="El resultado es menor a un céntimo. Revisa la tasa.";return;}
  const amount=(cents/100n).toLocaleString("es-VE")+","+(cents%100n).toString().padStart(2,"0");
  result.textContent="Cálculo manual del "+day.split("-").reverse().join("/")+" · US$5 ≈ Bs. "+amount+".";
 };
 input.onkeydown=e=>{if(e.key==="Enter")e.preventDefault();};
 parent.append(panel);
 return date=>{
  day=date;
  panel.hidden=!day;
  input.value="";
  result.textContent="";
 };
}
function addRenewalTools(out,shopName,current,phone=FILO_WHATSAPP){
 const tools=document.createElement("details");
 const title=document.createElement("summary");
 title.textContent="Preparar renovación";
 const estimate=document.createElement("p");
 estimate.setAttribute("role","status");
 const draft=document.createElement("textarea");
 draft.readOnly=true;
 draft.rows=5;
 draft.setAttribute("aria-label","Mensaje de renovación");
 const message=renewalMessage(shopName);
 draft.value=message;
 const destination=renewalDestination(phone,message);
 const help=document.createElement("p");
 help.textContent=destination?
  "Al abrir WhatsApp compartirás el nombre de la barbería y este borrador. Completa la referencia y adjunta el comprobante allí antes de enviar. Oculta saldos y datos personales.":
  "El WhatsApp oficial de FILO aún no está disponible. Puedes copiar el borrador. Espera las instrucciones oficiales antes de pagar o enviar un comprobante.";
 const copy=document.createElement("button"),feedback=document.createElement("p");
 feedback.setAttribute("role","status");
 copy.type="button";
 copy.textContent="Copiar mensaje";
 copy.onclick=async()=>{
  if(!current())return;
  try{
   await navigator.clipboard.writeText(message);
   if(current())feedback.textContent="Mensaje copiado.";
  }catch{
   if(!current())return;
   draft.focus();
   draft.select();
   feedback.textContent="Selecciona el texto y usa Copiar.";
  }
 };
 tools.append(title,estimate);
 const resetCalculator=rateCalculator(tools);
 tools.append(help,draft,copy,feedback);
 if(destination){
  const open=document.createElement("button");
  open.type="button";
  open.className="primary-button";
  open.textContent="Abrir WhatsApp para enviar comprobante";
  open.onclick=()=>{
   if(current())window.open(destination,"_blank","noopener,noreferrer");
  };
  tools.append(open);
 }
 let lookup=0;
 tools.ontoggle=async()=>{
  const revision=++lookup;
  const day=todayVE();
  resetCalculator(tools.open?day:"");
  if(!tools.open||!current())return;
  estimate.textContent="Consultando la tasa de hoy…";
  const result=await paymentRateFor(day).catch(()=>null);
  if(!current()||!tools.open||revision!==lookup)return;
  if(day!==todayVE()||!result||result.error){
   resetCalculator(todayVE());
   estimate.textContent="No se pudo comprobar la tasa de hoy. Cierra y vuelve a abrir esta sección para reintentar.";
   return;
  }
  const rate=result.data;
  const amount=Number(rate?.ves_per_usd)*5;
  if(rate?.value_date!==day||!Number.isFinite(amount)||amount<=0){
   estimate.textContent="Sin tasa registrada para hoy. Verifica la tasa oficial del BCV vigente el día del pago.";
   return;
  }
  const ves=amount.toLocaleString("es-VE",{minimumFractionDigits:2,maximumFractionDigits:2});
  estimate.textContent="Estimación para el "+day+": Bs. "+ves+". "+paymentRateSource(rate.source_url)+". Verifica la tasa del BCV antes de pagar.";
 };
 out.append(tools);
}

let subscriptionRequest=0;
async function loadSubscription(){
 const req=++subscriptionRequest,shop=$("#businessShop").value,status=$("#subscriptionStatus"),out=$("#subscriptionDetails");
 out.replaceChildren();status.textContent="Consultando…";
 if(!shop){status.textContent="Selecciona una barbería.";return;}
 try{
 const {data,error}=await authClient.from("shop_subscriptions").select("trial_started_at,trial_ends_at,paid_until,suspended").eq("barbershop_id",shop).maybeSingle();
 if(req!==subscriptionRequest)return;if(error)throw Error();
 if(!data){status.textContent="La prueba comenzará al activar tu barbería.";return;}
 const now=Date.now(),trial=Date.parse(data.trial_ends_at),paid=data.paid_until?Date.parse(data.paid_until):0;
 const state=data.suspended?"Suspendida":paid>now?"Suscripción vigente":trial>now?"Prueba gratuita":"Vencida";
 status.textContent=state;
 const fmt=x=>new Date(x).toLocaleString("es-VE",{timeZone:"America/Caracas"});
 const lines=[["Inicio de prueba",fmt(data.trial_started_at)],["Fin de prueba",fmt(data.trial_ends_at)],["Vigencia pagada",data.paid_until?fmt(data.paid_until):"Sin renovación registrada"]];
 if(!data.suspended&&Math.max(trial,paid)>now)lines.push(["Días restantes",Math.ceil((Math.max(trial,paid)-now)/86400000)]);
 for(const [label,value] of lines){const p=document.createElement("p"),b=document.createElement("strong");b.textContent=label+": ";p.append(b,document.createTextNode(String(value)));out.append(p);}
 const note=document.createElement("p");note.textContent="Las nuevas reservas se bloquean al vencer la suscripción. Conserva la referencia que te entrega el banco. Nunca compartas claves ni códigos de seguridad.";out.append(note);
 if(!data.suspended){
  const current=()=>req===subscriptionRequest&&$("#businessDialog").open&&$("#businessShop").value===shop;
  addRenewalTools(out,$("#businessShop").selectedOptions[0].textContent,current);
 }
 }catch{if(req===subscriptionRequest)status.textContent="No se pudo consultar la suscripción.";}
}
$("#subscriptionRefresh").onclick=loadSubscription;

let adminRequest=0;
// Only role lookup and initial MFA enrollment are available before AAL2.
// The server's authorization policies remain authoritative for every operation.
async function requireAdminRole(current){
 const {data:u,error:ue}=await authClient.auth.getUser();
 if(!current()||ue||!u?.user?.id||u.user.id!==sessionUserId)throw Error("Acceso denegado");
 const {data:p,error:pe}=await authClient.from("profiles").select("role").eq("id",u.user.id).single();
 if(!current()||pe||p?.role!=="admin")throw Error("Acceso denegado");
}
async function requireAdmin(){
 const revision=sessionRevision,panel=adminPanelRevision;
 const current=()=>revision===sessionRevision&&panel===adminPanelRevision&&$("#adminDialog").open;
 await requireAdminRole(current);
 const {data,error}=await authClient.auth.mfa.getAuthenticatorAssuranceLevel();
 if(!current()||error||data?.currentLevel!=="aal2")throw Error("Verificación requerida");
}
let adminPanelRevision=0,adminDraftShop=null;
function accountPanelCheck(){
 const session=sessionRevision,account=accountRevision;
 return ()=>session===sessionRevision&&account===accountRevision&&$("#accountDialog").open&&!$("#logoutBtn").disabled;
}
$("#adminBtn").onclick=async()=>{
 const current=accountPanelCheck(),btn=$("#adminBtn");
 if(btn.disabled||btn.hidden||!current())return;
 btn.disabled=true;
 try{
  await requireAdminRole(current);
  if(!await verifyAdminFactor(current)||!current())return;
  const {data,error}=await authClient.from("barbershops").select("id,name,active").order("name");
  if(!current())return;
  if(error)throw error;
  options($("#adminShop"),data.map(x=>[x.id,x.name+(x.active?"":" (inactiva)")]));
  $("#accountDialog").close();
  adminPanelRevision++;
  clearAdminOperations();
  $("#adminDialog").showModal();
  await Promise.all([loadAdmin(),loadQueue()]);
 }catch{if(current())$("#accountStatus").textContent="No se pudo acceder a FILO ADMIN.";}
 finally{btn.disabled=false;}
};
$("#adminClose").onclick=()=>{adminRequest++;$("#adminDialog").close();$("#adminPayments").replaceChildren();$("#adminDetails").replaceChildren();$("#renewalForm").reset();};
function resetAdminDrafts(shop=null){
 adminDraftShop=shop;
 $("#adminActionForm").reset();
 $("#renewalForm").reset();
}
async function loadAdmin(){
 const req=++adminRequest,shop=$("#adminShop").value,status=$("#adminStatus"),details=$("#adminDetails"),payments=$("#adminPayments"),form=$("#renewalForm");
 if(shop!==adminDraftShop)resetAdminDrafts(shop);
 details.replaceChildren();payments.replaceChildren();$("#adminEvents").replaceChildren();$("#adminActionForm").hidden=true;form.hidden=true;status.textContent="Consultando…";
 if(!shop){status.textContent="No hay barberías.";return;}
 try{await requireAdmin();const [s,p,h,a]=await Promise.all([authClient.from("shop_subscriptions").select("trial_ends_at,paid_until,suspended").eq("barbershop_id",shop).maybeSingle(),authClient.from("subscription_payments").select("amount,currency,reference,recorded_at,period_end").eq("barbershop_id",shop).order("recorded_at",{ascending:false}).limit(50),authClient.from("barbershops").select("name,active").eq("id",shop).single(),authClient.from("admin_shop_events").select("action,reason,created_at,actor_id").eq("barbershop_id",shop).order("created_at",{ascending:false}).limit(50)]);
 if(req!==adminRequest)return;if(s.error||p.error||h.error||a.error)throw Error();
 const fmt=x=>new Date(x).toLocaleString("es-VE",{timeZone:"America/Caracas"});
 status.textContent=s.data?"Suscripción consultada":"Barbería sin suscripción iniciada";
 if(s.data){const x=s.data;details.textContent=(x.suspended?"Suspendida":Math.max(Date.parse(x.trial_ends_at),Date.parse(x.paid_until)||0)>Date.now()?"Vigente":"Vencida")+" · Fin de prueba: "+fmt(x.trial_ends_at)+" · Pagado hasta: "+(x.paid_until?fmt(x.paid_until):"Sin pagos");form.hidden=false;}
 for(const x of p.data){const el=document.createElement("p");el.textContent=x.currency+" "+x.amount+" · "+x.reference+" · "+fmt(x.recorded_at)+" · Hasta "+fmt(x.period_end);payments.append(el);}
 if(!p.data.length)payments.textContent="Sin pagos registrados.";
 const selected=$("#adminShop").selectedOptions[0];if(selected&&selected.value===shop)selected.textContent=h.data.name+(h.data.active?"":" (inactiva)");
 const actions=!h.data.active?[["activate","Activar"]]:s.data?[s.data.suspended?["reactivate","Reactivar"]:["suspend","Suspender"]]:[];
 if($("#adminAction").value!==actions[0]?.[0])$("#adminReason").value="";
 options($("#adminAction"),actions);$("#adminActionForm").hidden=!actions.length;
 for(const x of a.data){const el=document.createElement("p");el.textContent=({activate:"Activación",suspend:"Suspensión",reactivate:"Reactivación"}[x.action]||x.action)+" · "+fmt(x.created_at)+" · "+x.reason+" · Responsable: "+x.actor_id;$("#adminEvents").append(el);}
 if(!a.data.length)$("#adminEvents").textContent="Sin operaciones registradas.";
 }catch{if(req===adminRequest)status.textContent="No se pudieron consultar los datos administrativos.";}
}
$("#adminShop").onchange=loadAdmin;
$("#adminRefresh").onclick=loadAdmin;

// Each submission owns its lock. A late response cannot unlock a newer panel.
let pendingRate=null,pendingShopOperation=null;
function lockAdminControls(controls){
 const enabled=controls.filter(c=>!c.disabled);
 enabled.forEach(c=>c.disabled=true);
 return ()=>enabled.forEach(c=>c.disabled=false);
}
function clearAdminOperations(){
 pendingRate?.();
 pendingShopOperation?.();
 pendingRate=pendingShopOperation=null;
 $("#rateForm").reset();
 $("#rateStatus").textContent="";
}
// A subscription change belongs to the confirmed shop, panel and session.
// A delayed callback must not submit or update a different administrator's view.
// Read-only comparison. Never substitute the latest rate for a missing payment date.
const paymentLookup=$("#paymentLookup"),paymentDay=$("#paymentDay"),paymentQuote=$("#paymentQuote");
const resetPaymentCalculator=rateCalculator(paymentLookup);
let paymentRevision=0;
function clearPaymentQuote(){
 paymentRevision++;
 resetPaymentCalculator("");
 paymentQuote.textContent="";
 paymentDay.value="";
}
$("#renewalForm").addEventListener("reset",()=>{
 paymentLookup.open=false;
 clearPaymentQuote();
});
paymentLookup.ontoggle=()=>{
 if(!paymentLookup.open)return clearPaymentQuote();
 paymentDay.value=todayVE();
 lookupPaymentRate();
};
paymentDay.oninput=lookupPaymentRate;
async function lookupPaymentRate(){
 const request=++paymentRevision,day=paymentDay.value,session=sessionRevision;
 const current=()=>request===paymentRevision&&session===sessionRevision&&paymentLookup.open&&
  $("#adminDialog").open&&day===paymentDay.value;
 if(!current())return;
 resetPaymentCalculator("");
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||day>todayVE()){
  paymentQuote.textContent="Elige hoy o una fecha anterior.";
  return;
 }
 resetPaymentCalculator(day);
 paymentQuote.textContent="Consultando la tasa…";
 try{
  const {data,error}=await paymentRateFor(day);
  if(!current())return;
  if(error)throw error;
  const rate=Number(data?.ves_per_usd);
  if(data?.value_date!==day||!Number.isFinite(rate)||rate<=0){
   paymentQuote.textContent="Sin tasa para esa fecha. Consulta el valor vigente en el BCV.";
   return;
  }
  const source=paymentRateSource(data.source_url);
  const total=(5*rate).toLocaleString("es-VE",{minimumFractionDigits:2,maximumFractionDigits:2});
  paymentQuote.textContent=source+" · Bs. "+rate.toLocaleString("es-VE",{maximumFractionDigits:8})+
   " por dólar. US$5 ≈ Bs. "+total+". Confirma la tasa oficial antes de registrar el pago.";
 }catch{
  if(current())paymentQuote.textContent="No se pudo consultar la tasa. Compruébala en el BCV.";
 }
}
async function submitShopOperation(event){
 event.preventDefault();
 const form=event.currentTarget,renewal=form.id==="renewalForm";
 const select=$("#adminShop"),shop=select.value,name=select.selectedOptions[0]?.textContent;
 const revision=sessionRevision,panel=adminPanelRevision;
 const current=()=>revision===sessionRevision&&panel===adminPanelRevision&&
  $("#adminDialog").open&&shop===select.value&&shop===adminDraftShop;
 if(!shop||!current()||select.disabled||form.hidden)return;
 const action=$("#adminAction").value,reason=$("#adminReason").value.trim();
 const amount=$("#renewAmount").value,currency=$("#renewCurrency").value,reference=$("#renewReference").value.trim();
 if(renewal ? !reference : !reason||!["activate","suspend","reactivate"].includes(action))return;
 const label=$("#adminAction").selectedOptions[0]?.textContent;
 if(!window.confirm(renewal?"¿Confirmas en el banco el ingreso por Pago Móvil de "+currency+" "+amount+" para "+name+" con referencia "+reference+"? ¿Verificaste los US$5 a la tasa oficial del BCV vigente el día del pago?":
  "¿Confirmas la operación «"+label+"» para "+name+"?"))return;
 const controls=[select,$("#adminClose"),$("#adminRefresh"),...$("#renewalForm").elements,...$("#adminActionForm").elements];
 const lock=pendingShopOperation=lockAdminControls(controls);
 const status=$("#adminStatus");
 status.textContent=renewal?"Registrando la renovación…":"Registrando la operación…";
 try{
  await requireAdmin();
  if(!current())return;
  const {error}=renewal?
   await authClient.rpc("filo_record_renewal",{p_shop:shop,p_amount:amount,p_currency:currency,p_reference:reference}):
   await authClient.rpc("filo_shop_action",{p_shop:shop,p_action:action,p_reason:reason});
  if(!current())return;
  if(renewal&&error?.code==="23505"){status.textContent="Referencia ya registrada.";return;}
  if(error)throw error;
  form.reset();
  await loadAdmin();
  if(!current())return;
  status.textContent=renewal?"Renovación registrada.":"Operación registrada.";
  if(!renewal)loadCatalog();
 }catch{
  if(current())status.textContent=renewal?"No se pudo confirmar el registro. Consulta el historial antes de reintentar.":
   "No se pudo confirmar la operación. Actualiza el historial antes de reintentar.";
 }finally{
  if(pendingShopOperation===lock){lock();pendingShopOperation=null;}
 }
}
$("#renewalForm").onsubmit=submitShopOperation;
$("#adminActionForm").onsubmit=submitShopOperation;

$("#applyShopBtn").onclick=()=>{$("#accountDialog").close();$("#applyShopDialog").showModal();loadMyApplications();};
$("#applyShopClose").onclick=()=>$("#applyShopDialog").close();
let applicationsRevision=0;
async function loadMyApplications(){
 const revision=++applicationsRevision;
 const out=$("#myApplications"),status=$("#applyShopStatus"),form=$("#applyShopForm");out.replaceChildren();form.hidden=true;
 try{const {data:u,error:ue}=await authClient.auth.getUser();if(ue||!u.user)throw Error();const {data,error}=await authClient.from("shop_applications").select("name,status,reason").eq("applicant_id",u.user.id).order("created_at",{ascending:false});if(revision!==applicationsRevision)return;if(error)throw error;
 for(const x of data){const p=document.createElement("p");p.textContent=x.name+" · "+({pending:"Pendiente",approved:"Aprobada",rejected:"Rechazada"}[x.status])+(x.reason?" · "+x.reason:"");out.append(p);}
 form.hidden=data.some(x=>x.status==="pending");status.textContent=form.hidden?"Tu solicitud está en revisión.":"Puedes solicitar la incorporación de una barbería.";
 }catch{if(revision===applicationsRevision)status.textContent="No se pudieron consultar tus solicitudes.";}
}
$("#applyShopForm").onsubmit=async e=>{
 e.preventDefault();
 const form=e.currentTarget,btn=form.querySelector("button"),session=sessionRevision;
 if(btn.disabled||form.hidden)return;
 btn.disabled=true;
 try{
  const {error}=await authClient.from("shop_applications").insert({
   name:$("#applyName").value.trim(),address:$("#applyAddress").value.trim(),
   phone:$("#applyPhone").value.trim(),currency:$("#applyCurrency").value
  });
  if(session!==sessionRevision)return;
  if(error)throw error;
  form.reset();
  await loadMyApplications();
 }catch{
  if(session===sessionRevision)$("#applyShopStatus").textContent="No se pudo confirmar el envío. Consulta tus solicitudes antes de reintentar.";
 }finally{
  if(session===sessionRevision)btn.disabled=false;
 }
};
let queueRequest=0;
async function loadQueue(){
 const req=++queueRequest,out=$("#applicationQueue");out.textContent="Consultando…";
 try{await requireAdmin();const {data,error}=await authClient.from("shop_applications").select("id,name,address,phone,currency,created_at").eq("status","pending").order("created_at").limit(100);if(req!==queueRequest||!$("#adminDialog").open)return;if(error)throw error;out.replaceChildren();
 for(const x of data){const card=document.createElement("article"),p=document.createElement("p");p.textContent=x.name+" · "+x.address+" · "+x.phone+" · "+x.currency;card.append(p);const reason=document.createElement("input");reason.placeholder="Motivo de la decisión";reason.maxLength=500;reason.setAttribute("aria-label","Motivo");card.append(reason);const buttons=[];
 for(const [approve,label] of [[true,"Aprobar"],[false,"Rechazar"]]){const b=document.createElement("button");b.type="button";b.className="primary-button";b.textContent=label;buttons.push(b);b.onclick=async()=>{if(req!==queueRequest||!$("#adminDialog").open)return;if(!reason.value.trim()||!window.confirm(label+" solicitud de "+x.name+"?"))return;buttons.forEach(y=>y.disabled=true);try{await requireAdmin();const {error}=await authClient.rpc("filo_review_application",{p_id:x.id,p_approve:approve,p_reason:reason.value.trim()});if(error)throw error;if(req!==queueRequest||!$("#adminDialog").open)return;await loadQueue();const nextReq=queueRequest;const {data:shops,error:se}=await authClient.from("barbershops").select("id,name,active").order("name");if(nextReq!==queueRequest||!$("#adminDialog").open)return;if(!se){options($("#adminShop"),shops.map(y=>[y.id,y.name+(y.active?"":" (inactiva)")]));await loadAdmin();}loadCatalog();}catch{$("#adminStatus").textContent="No se pudo confirmar la decisión. Actualiza las solicitudes.";buttons.forEach(y=>y.disabled=false);}};card.append(b);}out.append(card);}
 if(!data.length)out.textContent="No hay solicitudes pendientes.";
 }catch{if(req===queueRequest)out.textContent="No se pudieron consultar las solicitudes.";}
}
$("#queueRefresh").onclick=loadQueue;

let notificationRevision=0;
const notificationsDialog=$("#notificationsDialog");
function clearNotifications(){
 notificationRevision++;
 setPushUser(null);
 $("#notificationsList").replaceChildren();
 $("#notificationsStatus").textContent="";
}
async function notificationRows(id){
 return bookingRequest(authClient.from("notifications")
  .select("id,kind,created_at,read_at,bookings(appointment_at,barbershops(name),services(name),barbers(name))")
  .eq("recipient_id",id).order("created_at",{ascending:false}).limit(100));
}
async function loadNotifications(){
 const session=sessionRevision,expected=sessionUserId;
 setPushUser(null);
 const rev=++notificationRevision;
 const current=()=>session===sessionRevision&&rev===notificationRevision&&notificationsDialog.open;
 const out=$("#notificationsList"),status=$("#notificationsStatus");out.replaceChildren();status.textContent="Consultando…";
 try{
 // Only overlap the recipient-scoped read for a known session. Discard an
 // early response on identity failure, dismissal or a newer refresh.
 const identity=bookingRequest(authClient.auth.getUser());
 const pending=expected?notificationRows(expected).catch(()=>null):null;
 const {data:u,error:ue}=await identity;
 if(!current())return;
 const id=u?.user?.id;
 if(ue||!id||id!==sessionUserId||(expected&&expected!==id)){
  status.textContent="Inicia sesión para consultar tus avisos.";
  return;
 }
 setPushUser(id);
 const result=await (pending||notificationRows(id));
 if(!current()||id!==sessionUserId)return;
 if(!result||result.error||!Array.isArray(result.data))throw Error();
 const {data}=result;
 status.textContent=data.length?"Últimos avisos":"No tienes notificaciones.";
 for(const n of data){const card=document.createElement("article");card.className="booking-card";
 const title=document.createElement("strong");title.textContent=({new_booking:"Nueva reserva confirmada",confirmed:"Reserva confirmada",cancelled:"Reserva cancelada",completed:"Servicio completado",appointment_reminder:"Recordatorio de cita",subscription_reminder:"Tu suscripción vence pronto"}[n.kind]||"Aviso");card.append(title);
 if(n.bookings){const detail=document.createElement("span");detail.textContent=[n.bookings.barbershops?.name,n.bookings.services?.name,n.bookings.barbers?.name].filter(Boolean).join(" · ");const date=document.createElement("span");date.textContent="Cita: "+appointmentTime(n.bookings.appointment_at)+" (Venezuela)";card.append(detail,date);}
 const received=document.createElement("small");received.className="muted";received.textContent=(n.read_at?"Leído":"Nuevo")+" · "+appointmentTime(n.created_at);card.append(received);
 if(!n.read_at){
  const b=document.createElement("button");
  b.type="button";b.className="primary-button";b.textContent="Marcar como leído";
  b.onclick=async()=>{
   if(!current())return;
   b.disabled=true;
   try{
    const {data,error}=await authClient.from("notifications").update({read_at:new Date().toISOString()})
     .eq("id",n.id).eq("recipient_id",id).select("id");
    if(error||data.length!==1)throw Error();
    if(session!==sessionRevision)return;
    refreshUnread();
    if(current())await loadNotifications();
   }catch{
    if(!current())return;
    b.disabled=false;status.textContent="No se pudo marcar como leído.";
   }
  };
  card.append(b);
 }
 out.append(card);
 }
 }catch{if(current())status.textContent="No se pudieron consultar los avisos.";}
}
$("#notificationsBtn").onclick=()=>{pushStatus.textContent="";notificationsDialog.showModal();loadNotifications();};
$("#notificationsClose").onclick=()=>notificationsDialog.close();
notificationsDialog.addEventListener("close",()=>{
 // The dialog may have reopened before the queued close event runs.
 if(!notificationsDialog.open)clearNotifications();
});
$("#notificationsRefresh").onclick=loadNotifications;

function bell(count=0){
 $("#notificationsBtn").replaceChildren($("#bellIcon").content.cloneNode(true));
 $("#notificationsBtn").classList.toggle("unread",count>0);
}
bell();
let unreadRevision=0;
async function refreshUnread(){const rev=++unreadRevision,btn=$("#notificationsBtn");try{const {data:u,error:ue}=await authClient.auth.getUser();if(rev!==unreadRevision)return;if(ue||!u.user){bell();btn.setAttribute("aria-label","Notificaciones");return;}const {count,error}=await authClient.from("notifications").select("id",{count:"exact",head:true}).eq("recipient_id",u.user.id).is("read_at",null);if(rev!==unreadRevision)return;if(error)throw error;bell(count);btn.setAttribute("aria-label","Notificaciones: "+count+" sin leer");}catch{if(rev===unreadRevision){bell();btn.setAttribute("aria-label","Notificaciones");}}}
if(authClient){
 authClient.auth.onAuthStateChange(()=>{setTimeout(refreshUnread,0);});
 setInterval(()=>{if(navigator.onLine&&!document.hidden)refreshUnread();},60000);
 // A single return can trigger visibility, focus and a worker message together.
 let refreshTimer;
 function refreshNoticesOnReturn(){
  if(!sessionUserId||document.hidden||!navigator.onLine)return;
  const session=sessionRevision;
  clearTimeout(refreshTimer);
  refreshTimer=setTimeout(()=>{
   if(session!==sessionRevision||!sessionUserId||document.hidden||!navigator.onLine)return;
   refreshUnread();
   if(notificationsDialog.open)loadNotifications();
  },120);
 }
 document.addEventListener("visibilitychange",refreshNoticesOnReturn);
 window.addEventListener("focus",refreshNoticesOnReturn);
 window.addEventListener("pageshow",event=>{if(event.persisted)refreshNoticesOnReturn();});
 navigator.serviceWorker?.addEventListener?.("message",event=>{
  if(event.origin===location.origin&&event.data==="filo:refresh-notices")refreshNoticesOnReturn();
 });
}

$("#rateForm").onsubmit=async event=>{
 event.preventDefault();
 const form=event.currentTarget,status=$("#rateStatus");
 const revision=sessionRevision,panel=adminPanelRevision;
 const current=()=>revision===sessionRevision&&panel===adminPanelRevision&&$("#adminDialog").open;
 const date=$("#rateDate").value,rate=$("#rateValue").value;
 if(!current()||pendingRate||!form.reportValidity())return;
 if(!window.confirm("¿Verificaste en el BCV la tasa "+rate+" para "+date+"?"))return;
 const lock=pendingRate=lockAdminControls([...form.elements]);
 status.textContent="Registrando la tasa…";
 try{
  await requireAdmin();
  if(!current())return;
  const {error}=await authClient.rpc("filo_record_exchange_rate",{p_date:date,p_rate:rate});
  if(!current())return;
  if(error?.code==="23505"){status.textContent="Ya existe una tasa para esa fecha.";return;}
  if(error)throw error;
  status.textContent="Tasa registrada correctamente.";
  form.reset();
 }catch{
  if(current())status.textContent="No se pudo confirmar el registro. Verifica la tasa antes de reintentar.";
 }finally{
  if(pendingRate===lock){lock();pendingRate=null;}
 }
};

$("#forgotPassword").onclick=async()=>{
 const email=$("#authEmail"),btn=$("#forgotPassword"),status=$("#accountStatus");
 if(!authClient||btn.disabled)return;
 $("#authPassword").value="";
 const request=resetEmailFeedback={};
 if(!email.validity.valid){
  status.textContent=email.validity.valueMissing?"Escribe tu correo para recuperar la contraseña.":"Revisa el formato de tu correo electrónico.";
  email.focus();
  return;
 }
 const address=email.value.trim();
 const current=()=>request===resetEmailFeedback&&$("#accountDialog").open&&email.value.trim()===address;
 btn.disabled=true;
 status.textContent="Solicitando el enlace de recuperación…";
 try{
  const {error}=await bookingRequest(authClient.auth.resetPasswordForEmail(address,{redirectTo:"https://demon-codi.github.io/Filo-app/"}));
  if(current())status.textContent=error?"No se pudo solicitar la recuperación. Espera unos minutos e inténtalo nuevamente.":"Si existe una cuenta con ese correo, recibirás un enlace de recuperación.";
 }catch{
  if(current())status.textContent="No pudimos confirmar el envío. Revisa tu correo antes de volver a intentarlo.";
 }finally{
  if(request===resetEmailFeedback)btn.disabled=false;
 }
};
function beginRecovery(userId){
 const request=recoveryRequest={userId,revision:sessionRevision,opening:true};
 // Supabase may sign out or switch accounts before this callback runs.
 setTimeout(()=>{
  if(!currentRecovery(request))return;
  request.opening=false;
  if($("#accountDialog").open)$("#accountDialog").close();
  $("#recoveryForm").reset();
  $("#recoveryForm").querySelector("button").disabled=false;
  $("#recoveryStatus").textContent="";
  if(!$("#recoveryDialog").open)$("#recoveryDialog").showModal();
 },0);
}
function currentRecovery(request){
 return request&&request===recoveryRequest&&request.revision===sessionRevision&&request.userId===sessionUserId;
}
$("#recoveryForm").onsubmit=async e=>{
 e.preventDefault();
 const btn=e.target.querySelector("button"),status=$("#recoveryStatus"),field=$("#newPassword");
 const request=recoveryRequest;
 const active=()=>currentRecovery(request)&&!request.opening&&$("#recoveryDialog").open;
 const password=field.value;
 field.value="";
 if(btn.disabled||!active())return;
 const problem=passwordProblem(password);
 if(problem){status.textContent=problem;return;}
 btn.disabled=true;
 let sent=false,uncertain=false;
 const unknown=()=>{
  uncertain=true;
  status.textContent="No pudimos confirmar el cambio. Vuelve a Mi cuenta, cierra sesión y prueba la nueva contraseña. Si no funciona, solicita otro enlace.";
 };
 try{
  status.textContent="Verificando tu cuenta…";
  const user=await bookingRequest(authClient.auth.getUser());
  if(!active())return;
  if(user.error?.name==="AuthRetryableFetchError")throw user.error;
  if(user.error||user.data?.user?.id!==request.userId){
   status.textContent="No se pudo verificar la cuenta. Solicita otro enlace de recuperación.";
   return;
  }
  if(!await checkNewPassword(password,status,active)||!active())return;
  // The SDK can still complete the write after the UI deadline. Never replay it.
  status.textContent="Guardando la contraseña…";
  sent=true;
  const {data,error}=await bookingRequest(authClient.auth.updateUser({password}));
  if(!active())return;
  if(error){
   const rejection=passwordRejection(error);
   if(rejection)status.textContent=rejection;
   else if(error.status>=400&&error.status<500&&error.status!==408)
    status.textContent="No se pudo cambiar la contraseña. Solicita otro enlace si ha vencido.";
   else unknown();
   return;
  }
  if(data?.user?.id!==request.userId){unknown();return;}
  $("#recoveryDialog").close();
  await openAccount();
  if(request.revision===sessionRevision&&request.userId===sessionUserId&&$("#accountDialog").open)
   $("#accountStatus").textContent="Contraseña actualizada correctamente.";
 }catch{
  if(!active())return;
  if(sent)unknown();
  else status.textContent="No se pudo verificar la cuenta. No se envió el cambio. Revisa la conexión y vuelve a intentarlo.";
 }finally{
  if(active()&&!uncertain)btn.disabled=false;
 }
};

let blocksRevision=0;
async function loadBlocks(){const rev=++blocksRevision,b=$("#hoursBarber").value,out=$("#blocksList"),status=$("#blocksStatus");out.replaceChildren();status.textContent="";if(!b)return;try{const {data,error}=await authClient.from("barber_blocks").select("id,starts_at,ends_at,reason").eq("barber_id",b).gt("ends_at",new Date().toISOString()).order("starts_at").limit(100);if(rev!==blocksRevision)return;if(error)throw error;for(const x of data){const card=document.createElement("div");card.className="empty";const p=document.createElement("p");const fmt=t=>new Date(t).toLocaleString("es-VE",{timeZone:"America/Caracas",dateStyle:"short",timeStyle:"short"});p.textContent=x.reason+" · "+fmt(x.starts_at)+" — "+fmt(x.ends_at);const btn=document.createElement("button");btn.type="button";btn.className="primary-button";btn.textContent="Quitar bloqueo";btn.onclick=async()=>{if(!confirm("¿Volver a habilitar este horario?"))return;btn.disabled=true;try{const {data,error}=await authClient.from("barber_blocks").delete().eq("id",x.id).eq("barber_id",b).select("id");if(rev!==blocksRevision)return;if(error||data.length!==1)throw Error();await loadBlocks();}catch{if(rev!==blocksRevision)return;status.textContent="No se pudo quitar el bloqueo.";btn.disabled=false;}};card.append(p,btn);out.append(card);}if(!data.length)out.textContent="Sin bloqueos próximos.";}catch{if(rev===blocksRevision)status.textContent="No se pudieron consultar los bloqueos.";}}
$("#blocksForm").onsubmit=async e=>{e.preventDefault();const form=e.currentTarget,b=$("#hoursBarber").value,start=$("#blockStart").value,end=$("#blockEnd").value,status=$("#blocksStatus"),btn=form.querySelector("button");const revision=scheduleRevision;
 if(btn.disabled)return;
 if(!b||!start||!end||end<=start||new Date(end+"-04:00")<=new Date()){status.textContent="Selecciona un barbero y un intervalo válido.";return;}btn.disabled=true;try{const {error}=await authClient.from("barber_blocks").insert({barber_id:b,starts_at:new Date(start+"-04:00").toISOString(),ends_at:new Date(end+"-04:00").toISOString(),reason:$("#blockReason").value.trim()||"No disponible"});
 if(revision!==scheduleRevision)return;
 if(error){status.textContent=error.code==="23P01"||error.message==="Bloqueo incompatible con la agenda"?"El intervalo coincide con una cita o bloqueo existente.":"No se pudo bloquear el horario.";return;}form.reset();await loadBlocks();
 if(revision===scheduleRevision)status.textContent="Horario bloqueado.";
 }catch{if(revision===scheduleRevision)status.textContent="No se pudo confirmar el bloqueo.";}
 finally{if(revision===scheduleRevision)btn.disabled=false;}
};

 // Public VAPID key will be configured only when the sending service is ready.
const FILO_PUSH_PUBLIC_KEY="BJPgeTjHvaGn3Hy8tODFM9K9IH5xdp4R0OUlGy2ciljrYzqWEfMxofOxtJsHc79LTEZ4tDaTqYQuUBax14xnxsE";
let pushUser=null,pushBusy=false;
const pushStatus=$("#pushStatus");
function updatePushButtons(){
 $("#pushEnable").disabled=pushBusy||!pushUser||!FILO_PUSH_PUBLIC_KEY;
 $("#pushDisable").disabled=pushBusy;
}
function setPushUser(userId){
 pushUser=userId;
 updatePushButtons();
}
setPushUser(null);
pushStatus.textContent="";

async function deviceRegistration(){
 if(!("serviceWorker" in navigator))return null;
 const scope=new URL("./",location.href).href;
 const reg=await navigator.serviceWorker.getRegistration(scope);
 return reg?.scope===scope?reg:null;
}
async function deviceSubscription(){
 const reg=await deviceRegistration();
 return reg?.pushManager?.getSubscription();
}
// Dismiss only system notices from this registration. Never change inbox receipts.
async function dismissDeviceNotices(){
 const revision=sessionRevision,user=sessionUserId;
 try{
  const reg=await deviceRegistration();
  if(!reg?.getNotifications||revision!==sessionRevision||user!==sessionUserId)return;
  const notices=await reg.getNotifications();
  if(revision!==sessionRevision||user!==sessionUserId)return;
  for(const notice of notices){
   try{notice.close();}catch{/* A notice may already have been dismissed. */}
  }
 }catch{/* Unsupported or denied access must not block logout or revocation. */}
}
async function disableDevicePush(){
 dismissDeviceNotices();
 const revision=sessionRevision;
 let sub;
 try{sub=await deviceSubscription();}
 catch{throw Error("No se pudo consultar el permiso de avisos de este dispositivo.");}
 if(!sub||revision!==sessionRevision)return;
 // Revoke locally even when Auth or the server cannot be reached.
 const endpoint=sub.endpoint;
 let local=false,remote=false;
 try{local=await sub.unsubscribe();}catch{}
 try{
  const {data,error}=await authClient.auth.getUser();
  if(!error&&data.user&&revision===sessionRevision){
   const result=await authClient.from("push_subscriptions").delete()
    .eq("endpoint",endpoint).eq("user_id",data.user.id);
   remote=!result.error;
  }
 }catch{}
 if(!local)throw Error("Revisa el permiso de notificaciones en los ajustes del dispositivo.");
 if(!remote)throw Error("Avisos desactivados en el dispositivo. No se pudo confirmar la baja en el servidor.");
}
$("#pushDisable").onclick=async()=>{
 if(pushBusy)return;
 const revision=sessionRevision;
 pushBusy=true;updatePushButtons();
 try{
  await disableDevicePush();
  if(revision===sessionRevision)pushStatus.textContent="Avisos desactivados en este dispositivo.";
 }catch(error){
  if(revision===sessionRevision)pushStatus.textContent=error.message;
 }finally{pushBusy=false;updatePushButtons();}
};
$("#pushEnable").onclick=async()=>{
 if(!pushUser||pushBusy||!FILO_PUSH_PUBLIC_KEY)return;
 if(!("serviceWorker" in navigator)||!("PushManager" in window)||!("Notification" in window)){
  pushStatus.textContent="Instala FILO en la pantalla de inicio o usa un navegador compatible.";
  return;
 }
 const revision=sessionRevision,userId=pushUser;
 const current=()=>revision===sessionRevision;
 let sub;
 pushBusy=true;updatePushButtons();
 try{
  // Safari requires a direct gesture. Do not await a network call before this prompt.
  const permission=await Notification.requestPermission();
  if(!current())return;
  if(permission!=="granted"){pushStatus.textContent="Permiso no concedido.";return;}
  const {data,error}=await authClient.auth.getUser();
  if(!current())return;
  if(error||data.user?.id!==userId)throw Error();
  await navigator.serviceWorker.register("./sw.js");
  let timer;
  const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error()),15000);});
  const reg=await Promise.race([navigator.serviceWorker.ready,timeout]).finally(()=>clearTimeout(timer));
  if(!current())return;
  if(!reg?.active||reg.scope!==new URL("./",location.href).href)throw Error();
  sub=await reg.pushManager.getSubscription();
  if(!current())return;
  if(!sub){
   const raw=FILO_PUSH_PUBLIC_KEY.replace(/-/g,"+").replace(/_/g,"/");
   const key=Uint8Array.from(atob(raw.padEnd(Math.ceil(raw.length/4)*4,"=")),c=>c.charCodeAt(0));
   sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
  }
  if(!current())throw Error();
  const j=sub.toJSON();
  const subscriptions=()=>authClient.from("push_subscriptions");
  const {data:existing,error:lookupError}=await subscriptions().select("id")
   .eq("endpoint",j.endpoint).eq("user_id",userId).maybeSingle();
  if(lookupError||!current())throw Error();
  const keys={p256dh:j.keys.p256dh,auth_key:j.keys.auth};
  const change=existing?subscriptions().update(keys).eq("id",existing.id).eq("user_id",userId)
   :subscriptions().insert({endpoint:j.endpoint,...keys});
  const result=await change.select("id").single();
  if(!current()||result.error||!result.data?.id)throw Error();
  pushStatus.textContent="Avisos activados en este dispositivo.";
 }catch{
  // A subscription that cannot be linked to this account may belong to a previous session.
  if(sub)await sub.unsubscribe().catch(()=>{});
  if(current())pushStatus.textContent="No se pudo confirmar la activación. Revisa la conexión y el permiso de notificaciones.";
 }finally{pushBusy=false;updatePushButtons();}
};

function focusShopProfile(id){
  const replacement=Array.from(document.querySelectorAll("#shopList [data-profile-id]"))
   .find(button=>button.dataset.profileId===id);
  (replacement||$("#shopSearch"))?.focus();
}
let shopProfileRevision=0;
async function openShopProfile(shop,opener){
 const dialog=$("#shopProfileDialog"),out=$("#shopProfileContent"),status=$("#shopProfileStatus"),book=$("#shopProfileBook"),rev=++shopProfileRevision;
 // A delayed catalog filter can replace the opener before native focus restoration.
 const restoreFocus=document.activeElement===opener;
 dialog.onclose=()=>{
  if(!restoreFocus||dialog.open||opener.isConnected||$("dialog[open]"))return;
  if(document.activeElement!==document.body&&!dialog.contains(document.activeElement))return;
  focusShopProfile(opener.dataset.profileId);
 };
 $("#shopProfileTitle").textContent=shop.name;out.replaceChildren();status.textContent="Cargando…";book.disabled=true;dialog.showModal();
 book.onclick=()=>{dialog.close();startBooking(shop);};
 const sections=["Servicios","Profesionales","Reseñas","Información"];
 const panels=sections.map(()=>document.createElement("section"));
 const [menu,team,reviews,info]=panels;
 const switcher=tabs(out,sections,index=>panels.forEach((el,i)=>el.hidden=i!==index));
 out.append(...panels);
 switcher.firstChild.click();
 const add=(parent,tag,value)=>{
  const el=document.createElement(tag);el.textContent=value;parent.append(el);return el;
 };
 const reserve=(parent,label,preferred)=>{
  const button=add(parent,"button",label);
  button.type="button";button.className="choose";
  button.onclick=()=>{dialog.close();startBooking(shop,preferred);};
 };
 try{
 const [services,barbers]=await Promise.all([authClient.from("services").select("id,name,price,duration_minutes").eq("barbershop_id",shop.id).eq("active",true).order("name"),authClient.from("barbers").select("id,name,barber_hours(weekday,opens,closes)").eq("barbershop_id",shop.id).eq("active",true).order("name")]);
 if(rev!==shopProfileRevision||!dialog.open)return;if(services.error||barbers.error)throw Error();
 const gallery=document.createElement("section");const galleryButton=document.createElement("button");galleryButton.type="button";galleryButton.textContent="Ver fotografías";gallery.append(galleryButton);info.append(gallery);
 galleryButton.onclick=()=>{galleryButton.remove();let remaining=5,loaded=0;const notice=document.createElement("p");notice.textContent="Cargando fotografías…";gallery.append(notice);for(const slot of ["logo","photo1","photo2","photo3","photo4"]){const img=document.createElement("img");img.alt=slot==="logo"?"Logotipo de "+shop.name:"Fotografía de "+shop.name;img.decoding="async";img.style.cssText="width:100%;max-height:240px;object-fit:contain;border-radius:12px;display:none";const done=()=>{if(--remaining===0)notice.textContent=loaded?"":"No hay fotografías disponibles.";};img.onload=()=>{loaded++;img.style.display="block";done();};img.onerror=()=>{img.remove();done();};gallery.append(img);img.src=authClient.storage.from("filo-shop-images").getPublicUrl(shop.id+"/"+slot+".jpg").data.publicUrl;}};
 const cover=document.createElement("div");
 cover.className="cover";shopLogo(cover,shop);
 out.prepend(cover);
 const address=document.createElement("p");address.textContent=shop.address||shop.city||"Dirección no indicada";
 cover.after(address);
 if(shop.description)add(info,"p",shop.description);
 add(menu,"h3","Servicios y precios de referencia");
 for(const x of services.data){
  const row=add(menu,"div","");row.className="service-row";
  add(row,"span",servicePrice(x));
  if(barbers.data.length)reserve(row,"Elegir",{service:x.id});
 }
 if(!services.data.length)add(menu,"p","Sin servicios disponibles.");
 add(team,"h3","Barberos y horarios habituales");
 for(const x of barbers.data){
  const row=add(team,"div","");row.className="service-row";
  add(row,"strong",x.name);
  if(services.data.length)reserve(row,"Elegir",{barber:x.id});
  const hours=(x.barber_hours||[]).sort((a,b)=>a.weekday-b.weekday||a.opens.localeCompare(b.opens));
  for(const h of hours)add(team,"p",weekdays[h.weekday]+" · "+h.opens.slice(0,5)+" – "+h.closes.slice(0,5));
  if(!hours.length)add(team,"p","Horario no publicado.");
 }
 if(!barbers.data.length)add(team,"p","Sin barberos disponibles.");
 loadShopReviews(shop.id,reviews);
 status.textContent="Horarios habituales, sujetos a disponibilidad. Pago directamente en la barbería.";book.disabled=!services.data.length||!barbers.data.length;
 }catch{if(rev===shopProfileRevision)status.textContent="No se pudo cargar el perfil. Intenta nuevamente.";}
}
if($("#shopProfileClose"))$("#shopProfileClose").onclick=()=>{shopProfileRevision++;$("#shopProfileDialog").close();};

async function compressShopImage(file){
 if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>20000000)throw Error("Selecciona una imagen JPEG, PNG o WebP de hasta 20 MB.");
 const url=URL.createObjectURL(file);try{const img=new Image();img.src=url;await img.decode();const scale=Math.min(1,1200/Math.max(img.width,img.height));const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));const ctx=canvas.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);let blob;for(const quality of [0.82,0.68,0.52]){blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",quality));if(blob&&blob.size<=512000)return blob;}if(!blob||blob.size>2097152)throw Error("No se pudo reducir la imagen a 2 MB.");return blob;}finally{URL.revokeObjectURL(url);}
}
if($("#shopImageUpload")){const upload=$("#shopImageUpload"),remove=$("#shopImageDelete"),status=$("#shopImageStatus");
 async function manageImage(deleting){const revision=businessOpenRevision,shop=$("#businessShop").value,slot=$("#shopImageSlot").value,file=$("#shopImageFile").files[0];if(!shop||!["logo","photo1","photo2","photo3","photo4"].includes(slot))return;if(!deleting&&!file){status.textContent="Selecciona una imagen.";return;}if(deleting&&!confirm("¿Eliminar esta imagen pública?"))return;upload.disabled=remove.disabled=true;status.textContent="Procesando…";try{const bucket=authClient.storage.from("filo-shop-images"),path=shop+"/"+slot+".jpg";if(deleting){const {error}=await bucket.remove([path]);if(error)throw error;}else{const blob=await compressShopImage(file);if(revision!==businessOpenRevision)return;const {error}=await bucket.upload(path,blob,{contentType:"image/jpeg",cacheControl:"60",upsert:false});if(revision!==businessOpenRevision)return;if(error)throw error;$("#shopImageFile").value="";}if(revision!==businessOpenRevision)return;status.textContent=deleting?"Solicitud de eliminación completada.":"Imagen publicada.";}catch(e){if(revision===businessOpenRevision)status.textContent="No se pudo guardar el cambio. Si ya existe una imagen, elimínala antes de subir otra.";}finally{if(revision===businessOpenRevision)upload.disabled=remove.disabled=false;}}
 upload.onclick=()=>manageImage(false);remove.onclick=()=>manageImage(true);
}

function openReview(booking){
 const dialog=$("#reviewDialog");if(!dialog)return;$("#messageDialog").close();$("#reviewForm").reset();$("#reviewStatus").textContent="";$("#reviewTitle").textContent="Valorar "+(booking.barbershops?.name||"barbería");dialog.showModal();
 $("#reviewForm").onsubmit=async e=>{e.preventDefault();const button=$("#reviewSubmit");button.disabled=true;try{const {error}=await authClient.from("shop_reviews").insert({booking_id:booking.id,barbershop_id:booking.barbershop_id,rating:Number($("#reviewRating").value),comment:$("#reviewComment").value.trim()});if(error){$("#reviewStatus").textContent=error.code==="23505"?"Ya existe una reseña para esta cita.":"No se pudo publicar la reseña.";return;}dialog.close();showMessage("Gracias","Tu valoración fue publicada.");}catch{$("#reviewStatus").textContent="Error de conexión.";}finally{button.disabled=false;}};
}
if($("#reviewClose"))$("#reviewClose").onclick=()=>{$("#reviewDialog").close();loadBookings();};
async function loadShopReviews(shop,area){
 const heading=document.createElement("h3");heading.textContent="Opiniones verificadas";area.append(heading);const status=document.createElement("p");status.textContent="Cargando opiniones…";area.append(status);
 try{const {data,error,count}=await authClient.from("shop_reviews").select("id,rating,comment,created_at",{count:"exact"}).eq("barbershop_id",shop).eq("hidden",false).order("created_at",{ascending:false}).limit(20);if(error)throw error;status.textContent=count?count+" valoraciones · "+(count>20?"Últimas 20":"Todas las valoraciones"):"Todavía no hay valoraciones.";try{const summary=await authClient.rpc("filo_review_summary",{p_shop:shop});const row=summary.data?.[0];if(!summary.error&&row&&Number(row.review_count)>0)status.textContent="★ "+Number(row.average_rating).toFixed(1)+" / 5 · "+row.review_count+" valoraciones"+(count>20?" · Últimas 20":"");}catch{}for(const review of data){const p=document.createElement("p");p.textContent="★".repeat(review.rating)+"☆".repeat(5-review.rating)+(review.comment?" · "+review.comment:"");area.append(p);const report=document.createElement("button");report.type="button";report.textContent="Denunciar reseña";report.onclick=()=>reportReview(review.id,report);area.append(report);}}catch{status.textContent="No se pudieron cargar las opiniones.";}
}

async function toggleFavorite(shop,button){
 const revision=sessionRevision,user=sessionUserId;
 const current=()=>revision===sessionRevision&&user===sessionUserId;
 if(button.disabled)return;
 button.disabled=true;
 try{
  const {data:u,error:ue}=await authClient.auth.getUser();
  if(!current())return;
  if(ue||!u.user||u.user.id!==user){await openAccount();return;}
  const table=()=>authClient.from("shop_favorites");
  const {data,error}=await table().select("barbershop_id").eq("user_id",user).eq("barbershop_id",shop).maybeSingle();
  if(!current())return;
  if(error)throw error;
  if(data){
   const {error}=await table().delete().eq("user_id",user).eq("barbershop_id",shop);
   if(!current())return;
   if(error)throw error;
   catalogSnapshot?.saved.delete(shop);
  }else{
   const {error}=await table().insert({barbershop_id:shop});
   if(!current())return;
   if(error&&error.code!=="23505")throw error;
   catalogSnapshot?.saved.add(shop);
  }
  if(catalogSnapshot){
   for(const control of document.querySelectorAll("#shopList .heart")){
    if(control.dataset.favoriteId===shop)paintFavorite(control,catalogSnapshot);
   }
   showFavorites(catalogSnapshot);
  }
 }catch{if(current())alert("No se pudo actualizar el favorito.");}
 finally{button.disabled=false;}
}
let favoritesRevision=0;
async function loadFavorites(){
 const revision=++favoritesRevision;
 return customerList("Mis favoritas",id=>authClient.from("shop_favorites")
  .select("barbershop_id,barbershops(id,name,address,description,active)")
  .eq("user_id",id).order("created_at",{ascending:false}),(data,id,out)=>{
 for(const item of data){const shop=item.barbershops;const card=document.createElement("div");card.style.cssText="display:grid;gap:8px;margin-bottom:16px";const name=document.createElement("strong");name.textContent=shop?.name||"Barbería no disponible";card.append(name);if(shop?.active){const book=document.createElement("button");book.textContent="Reservar";book.onclick=()=>{$("#messageDialog").close();startBooking(shop);};card.append(book);}const remove=document.createElement("button");remove.textContent="Quitar de favoritas";remove.onclick=async()=>{if(revision!==favoritesRevision||!card.isConnected||!$("#messageDialog").open)return;remove.disabled=true;const {error}=await authClient.from("shop_favorites").delete().eq("user_id",id).eq("barbershop_id",item.barbershop_id);if(revision!==favoritesRevision||!card.isConnected||!$("#messageDialog").open)return;if(error){remove.disabled=false;alert("No se pudo quitar.");return;}card.remove();loadCatalog();if(!out.children.length)out.textContent="Todavía no tienes favoritas.";};card.append(remove);out.append(card);}if(!data.length)out.textContent="Todavía no tienes favoritas.";
 },"No se pudo cargar tu lista.");
}

const connectionNotice=document.createElement("p");connectionNotice.setAttribute("role","status");connectionNotice.style.cssText="padding:10px 16px;background:#352c12;color:#fff;text-align:center;margin:0";document.querySelector("main").prepend(connectionNotice);
function updateConnectionNotice(){connectionNotice.hidden=navigator.onLine&&!!authClient;connectionNotice.textContent=connectionNotice.hidden?"":"Conexión no disponible. Necesitas Internet para consultar disponibilidad y confirmar reservas.";}
function connectionChanged(event){
 // The network can change again before the queued event reaches this page.
 if((event.type==="online")!==navigator.onLine)return;
 updateConnectionNotice();
 // A selected time may have been taken. Never replay a reservation on reconnect.
 if($("#bookingDialog").open){
  // A quick reconnect may have superseded the queued offline event.
  if(bookingAttempt&&!bookingAttempt.customer){
   resetBookingAttempt();
   $("#dialogDescription").textContent="No se envió la reserva.";
  }
  if(!bookingAttempt)refreshSlots({announce:true});
  else if(!navigator.onLine||bookingAttempt.waitingForNetwork)verifyAttempt();
 }
 if(navigator.onLine&&authClient){
  loadCatalog();
  refreshUnread();
  if($("#notificationsDialog").open)loadNotifications();
 }
}
window.addEventListener("offline",connectionChanged);
window.addEventListener("online",connectionChanged);
updateConnectionNotice();

const privacyButton=$("#privacyAction");
privacyButton.setAttribute("aria-label","Privacidad y eliminación de cuenta");
$("#accountSaved").onclick=loadFavorites;
$("#accountHelp").onclick=()=>showMessage("Ayuda","En Buscar, elige una barbería y consulta sus servicios. Selecciona profesional, fecha y hora. Confirma la reserva y paga en la barbería. Para revisar o cancelar una reserva, abre Mis citas. Para consultas de privacidad y reclamos, escribe a filoappoficial@gmail.com.");
privacyButton.onclick=async()=>{
 const current=accountPanelCheck(),user=sessionUserId;
 if(privacyButton.disabled||!current())return;
 if(!user){alert("Inicia sesión primero.");return;}
 privacyButton.disabled=true;
 try{
  const {data:u,error:ue}=await authClient.auth.getUser();
  if(!current())return;
  if(ue||u?.user?.id!==user){alert("Inicia sesión primero.");return;}
  const requests=()=>authClient.from("account_deletion_requests");
  const {data,error}=await requests().select("requested_at").eq("user_id",user).maybeSingle();
  if(!current())return;
  if(error)throw error;
  if(data){
   if(!confirm("Existe una solicitud pendiente. ¿Quieres retirarla?")||!current())return;
   // Only withdraw the request that was shown, even if another tab replaced it.
   const result=await requests().delete().eq("user_id",user).eq("requested_at",data.requested_at).select("user_id");
   if(!current())return;
   if(result.error)throw result.error;
   alert(result.data?.length===1?"Solicitud retirada.":"La solicitud cambió. Vuelve a consultar su estado.");
  }else{
   if(!confirm("¿Solicitar la eliminación de tu cuenta? No se eliminará inmediatamente. Tus citas y obligaciones pendientes deberán revisarse.")||!current())return;
   const result=await requests().insert({user_id:user});
   if(!current())return;
   if(result.error)throw result.error;
   alert("Solicitud registrada. Pendiente de revisión.");
  }
 }catch{if(current())alert("No se pudo confirmar la operación. Vuelve a consultar el estado de la solicitud.");}
 finally{if(current())privacyButton.disabled=false;}
};
const privacyQueueButton=document.createElement("button");privacyQueueButton.type="button";privacyQueueButton.textContent="Consultar solicitudes de eliminación";const privacyQueue=document.createElement("div");$("#adminRefresh").after(privacyQueueButton,privacyQueue);
function deletionSummary(item){
 const reasons={
  active_booking:"Cita activa",business_or_staff:"Vínculo con una barbería o función interna",
  linked_review:"Reseña vinculada",manual_review:"Archivos o denuncias",
  linked_records:"Otros registros vinculados",technical_review:"Error técnico"
 };
 const format=date=>new Date(date).toLocaleString("es-VE",{timeZone:"America/Caracas"});
 const remaining=Date.parse(item.respond_by)-Date.now();
 const priority=remaining<=0?"Plazo vencido · ":remaining<=72*3600000?"Prioritaria · ":"";
 const stage=item.review_reason?(reasons[item.review_reason]||"Revisión necesaria"):
  !item.automatic_v1?"Solicitud manual":
  Date.now()<Date.parse(item.requested_at)+168*3600000?"Puede retirarse":"Pendiente de procesamiento";
 return priority+stage+" · "+item.user_id+" · Recibida "+format(item.requested_at)+" · Responder antes del "+format(item.respond_by)+" (Venezuela)";
}
privacyQueueButton.onclick=async()=>{
 const rev=++privatePanelRevision;
 privacyQueueButton.disabled=true;
 privacyQueue.textContent="Cargando…";
 try{
  await requireAdmin();
  const {data,error}=await authClient.from("account_deletion_requests")
   .select("user_id,requested_at,automatic_v1,review_reason,respond_by").order("respond_by").limit(100);
  if(rev!==privatePanelRevision||!$("#adminDialog").open)return;
  if(error)throw error;
  privacyQueue.replaceChildren();
  if(!data.length)privacyQueue.textContent="No hay solicitudes pendientes.";
  for(const item of data){
   const p=document.createElement("p");
   p.textContent=deletionSummary(item);
   privacyQueue.append(p);
  }
 }catch{if(rev===privatePanelRevision)privacyQueue.textContent="No se pudo consultar.";}
 finally{if(rev===privatePanelRevision)privacyQueueButton.disabled=false;}
};

async function reportReview(id,button){const revision=sessionRevision,user=sessionUserId;
 const current=()=>revision===sessionRevision&&user===sessionUserId;
 const reasons=["abuse","spam","privacy","fraud","other"];const choice=prompt("Motivo de denuncia: 1. Abuso  2. Spam  3. Privacidad  4. Fraude  5. Otro");if(choice===null)return;const reason=reasons[Number(choice)-1];if(!reason){alert("Motivo inválido.");return;}button.disabled=true;try{const {data:u,error:ue}=await authClient.auth.getUser();if(!current())return;
 if(ue||!u.user||u.user.id!==user){alert("Inicia sesión para denunciar.");return;}const {error}=await authClient.from("review_reports").insert({review_id:id,reason});
 if(!current())return;
 if(error){alert(error.code==="23505"?"Ya denunciaste esta reseña.":"No se pudo registrar la denuncia.");return;}alert("Denuncia registrada para revisión.");}catch{if(current())alert("Error de conexión.");}finally{button.disabled=false;}}
const moderationButton=document.createElement("button");moderationButton.type="button";moderationButton.textContent="Moderación de reseñas";const moderationArea=document.createElement("div");$("#adminRefresh").after(moderationButton,moderationArea);
moderationButton.onclick=async()=>{const rev=++moderationRevision;moderationButton.disabled=true;moderationArea.textContent="Cargando…";try{await requireAdmin();const {data,error}=await authClient.from("review_reports").select("review_id,reason,created_at").order("created_at",{ascending:false}).limit(100);if(rev!==moderationRevision||!$("#adminDialog").open)return;if(error)throw error;moderationArea.replaceChildren();if(!data.length)moderationArea.textContent="Sin denuncias.";for(const id of [...new Set(data.map(x=>x.review_id))]){const {data:review,error:e}=await authClient.from("shop_reviews").select("id,rating,comment,hidden").eq("id",id).single();if(rev!==moderationRevision||!$("#adminDialog").open)return;if(e)continue;const p=document.createElement("p");p.textContent=review.rating+" / 5 · "+review.comment+" · Motivos: "+data.filter(x=>x.review_id===id).map(x=>x.reason).join(", ");moderationArea.append(p);const b=document.createElement("button");b.type="button";b.textContent=review.hidden?"Restaurar":"Ocultar";b.onclick=async()=>{if(rev!==moderationRevision||!$("#adminDialog").open)return;const reason=prompt("Motivo de la decisión (obligatorio)");if(!reason?.trim()||reason.trim().length>500)return;b.disabled=true;try{await requireAdmin();const {error}=await authClient.rpc("filo_moderate_review",{p_review:id,p_hidden:!review.hidden,p_reason:reason.trim()});if(error)throw error;if(rev===moderationRevision&&$("#adminDialog").open)await moderationButton.onclick();}catch{alert("No se pudo moderar.");}finally{b.disabled=false;}};moderationArea.append(b);}}catch{if(rev===moderationRevision)moderationArea.textContent="No se pudo consultar la moderación.";}finally{if(rev===moderationRevision)moderationButton.disabled=false;}};

async function verifyAdminFactor(current){
 const m=authClient.auth.mfa;
 const {data,error}=await m.getAuthenticatorAssuranceLevel();
 if(!current())return false;
 if(error||!data)throw Error();
 if(data.currentLevel==="aal2")return true;
 if(data.currentLevel!=="aal1"||data.nextLevel!=="aal2"){
  $("#accountStatus").textContent="Configura la verificación en dos pasos antes de abrir FILO ADMIN.";
  return false;
 }
 const factors=await m.listFactors();
 if(!current())return false;
 if(factors.error)throw factors.error;
 const factor=factors.data.totp.find(x=>x.status==="verified");
 if(!factor)throw Error("No TOTP factor");
 const code=prompt("Introduce el código de 6 dígitos de tu autenticador.");
 if(code===null)return false;
 if(!/^\d{6}$/.test(code)){alert("Código inválido.");return false;}
 const result=await m.challengeAndVerify({factorId:factor.id,code});
 if(!current())return false;
 if(result.error){alert("No se pudo verificar el código.");return false;}
 const verified=await m.getAuthenticatorAssuranceLevel();
 if(!current())return false;
 if(verified.error||verified.data?.currentLevel!=="aal2")throw Error();
 return true;
}
const mfaButton=$("#adminMfaSetup");
mfaButton.onclick=async()=>{
 const current=accountPanelCheck(),session=sessionRevision,m=authClient.auth.mfa;
 if(mfaButton.disabled||mfaButton.hidden||!current())return;
 mfaButton.disabled=true;
 let pending=null;
 try{
  await requireAdminRole(current);
  const list=await m.listFactors();
  if(!current())return;
  if(list.error)throw list.error;
  if(list.data.totp.some(x=>x.status==="verified")){alert("Ya tienes un autenticador vinculado.");return;}
  if(!confirm("Vincula un autenticador TOTP. Guarda el código de configuración en un lugar seguro."))return;
  const enrollment=await m.enroll({factorType:"totp",friendlyName:"FILO "+Date.now()});
  if(enrollment.error)throw enrollment.error;
  pending=enrollment.data.id;
  if(!current())return;
  const code=prompt("Agrega una cuenta manualmente en tu autenticador usando esta clave: "+enrollment.data.totp.secret+" . Después introduce el código de 6 dígitos generado.");
  if(!code||!/^\d{6}$/.test(code))return;
  const result=await m.challengeAndVerify({factorId:pending,code});
  if(result.error)throw result.error;
  pending=null;
  if(current())$("#accountStatus").textContent="Autenticador vinculado correctamente.";
 }catch{if(current())$("#accountStatus").textContent="No se pudo completar la vinculación.";}
 finally{
  if(pending&&session===sessionRevision)try{await m.unenroll({factorId:pending});}catch{}
  mfaButton.disabled=false;
 }
};

let privatePanelRevision=0,moderationRevision=0;
function clearPrivateAdminPanels(){privatePanelRevision++;moderationRevision++;privacyQueue.replaceChildren();moderationArea.replaceChildren();privacyQueueButton.disabled=false;moderationButton.disabled=false;}
$("#adminDialog").addEventListener("close",()=>{if($("#adminDialog").open)return;adminPanelRevision++;clearAdminOperations();resetAdminDrafts();clearPrivateAdminPanels();queueRequest++;adminRequest++;for(const id of ["applicationQueue","adminPayments","adminDetails","adminEvents"])$("#"+id)?.replaceChildren();});
// Also invalidate requests in flight when a shared device changes accounts.
function clearSessionView(){
 recoveryRequest=null;
 setPushUser(null);pushStatus.textContent="";
 sessionRevision++;
 dismissDeviceNotices();
 // Session expiry or a sign-out from another tab can bypass the logout button.
 const ended=sessionRevision;
 deviceSubscription().then(async sub=>{
  if(sub&&ended===sessionRevision)await sub.unsubscribe();
 }).catch(()=>{});
 favoritesRevision++;bookingsRevision++;unreadRevision++;
 queueRequest++;notificationRevision++;adminRequest++;applicationsRevision++;
 $("#applyShopForm").querySelector("button").disabled=false;
 catalogSearchRevision++;catalogSnapshot=null;catalogLoading=false;slotRequest++;selectedShop=null;resetBookingAttempt();
 showFavorites(null);
 clearTimeout(searchTimer);
 clearBusinessPanel();
 clearAdminOperations();
 clearPrivateAdminPanels();
 for(const dialog of document.querySelectorAll("dialog[open]:not(#accountDialog)"))dialog.close();
 for(const form of document.forms)form.reset();
 for(const id of ["messageBody","myApplications","applicationQueue","notificationsList",
  "adminPayments","adminDetails","adminEvents","adminShop","timeSelect","shopList",
  "applyShopStatus","notificationsStatus","reviewStatus","adminStatus","recoveryStatus"]){
  $("#"+id).replaceChildren();
 }
 $("#agendaStatus").value="all";
 $("#agendaDay").value="";
 $("#reviewTitle").textContent="Valorar servicio";
 bell();
 $("#notificationsBtn").setAttribute("aria-label","Notificaciones");
 accountState(null);
 // Keep Supabase calls outside the auth event callback.
 setTimeout(loadCatalog,0);
}
let sessionUserId=null,noticeSessionReady=false,pendingNotice=null;
const receivedClicks=new Set();
if(authClient)authClient.auth.onAuthStateChange((event,session)=>{
 const next=session?.user?.id;
 const firstSignIn=!sessionUserId&&next&&event==="SIGNED_IN";
 const changed=event==="SIGNED_OUT"||(sessionUserId&&next&&sessionUserId!==next);
 sessionUserId=next;
 if(changed){pendingNotice=null;clearSessionView();}
 if(event==="INITIAL_SESSION"||event==="SIGNED_IN"||event==="SIGNED_OUT"){
  noticeSessionReady=true;
  setTimeout(flushNotice,0);
 }
 const name=customerName(session?.user);
 $("#greeting").textContent=next&&name?"Hola, "+name.trim().split(/\s+/)[0]:"Hola";
 if(firstSignIn)setTimeout(()=>{if(sessionUserId===next)loadCatalog();},0);
 if(event==="PASSWORD_RECOVERY"&&next)beginRecovery(next);
});

// Resolve the worker's opaque tag only among this session's own notification IDs.
async function findNotice(tag,user,current){
 for(let offset=0;current();offset+=100){
  const {data,error}=await bookingRequest(authClient.from("notifications")
   .select("id").eq("recipient_id",user).order("created_at",{ascending:false})
   .order("id").range(offset,offset+99));
  if(error||!current()||!Array.isArray(data))return null;
  const matches=await Promise.all(data.map(async row=>{
   const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(row.id));
   return "filo-"+Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,"0")).join("")===tag;
  }));
  const index=matches.indexOf(true);
  if(index>=0)return data[index].id;
  if(data.length<100)return null;
 }
}
async function openNotice(tag){
 if(!/^filo-[a-f0-9]{64}$/.test(tag)||!authClient)return;
 const session=sessionRevision,user=sessionUserId;
 const dialog=$("#messageDialog"),out=$("#messageBody"),progress=document.createElement("span");
 showMessage("Notificación","");
 progress.textContent="Consultando…";
 progress.setAttribute("role","status");
 out.replaceChildren(progress);
 const current=()=>session===sessionRevision&&user===sessionUserId&&dialog.open&&progress.parentNode===out;
 try{
  if(!navigator.onLine)throw Error();
  const identity=await bookingRequest(authClient.auth.getUser());
  if(!current())return;
  if(!user||identity.error||identity.data?.user?.id!==user){
   progress.textContent="Inicia sesión en FILO para consultar tus avisos.";
   return;
  }
  const id=await findNotice(tag,user,current);
  if(!current())return;
  if(!id)throw Error();
  // Re-read the live booking, membership and recipient under RLS, even for old alerts.
  const [role,result]=await Promise.all([accountRole(user),bookingRequest(authClient.from("notifications")
   .select("id,recipient_id,kind,booking_id,bookings(id,customer_id,barbershop_id,appointment_at,status,barbershops(id,name,owner_id),services(name),barbers(name))")
   .eq("recipient_id",user).eq("id",id).single())]);
  if(!current())return;
  const n=result.data,b=n?.bookings;
  if(result.error||n?.id!==id||n.recipient_id!==user)throw Error();
  if(!n.booking_id){
   dialog.close();
   $("#notificationsBtn").click();
   return;
  }
  if(!b||b.id!==n.booking_id||!role)throw Error();
  const customer=b.customer_id===user&&["confirmed","cancelled","appointment_reminder","completed"].includes(n.kind);
  const owner=role==="owner"&&b.barbershops?.owner_id===user&&b.barbershops.id===b.barbershop_id&&
   ["new_booking","cancelled"].includes(n.kind);
  if(!customer&&!owner)throw Error();
  const state=({pending:"Pendiente",confirmed:"Confirmada",cancelled:"Cancelada",completed:"Completada"})[b.status];
  if(!state)throw Error();
  $("#messageTitle").textContent="Detalles de la reserva";
  const card=document.createElement("article");
  card.className="booking-card";
  for(const value of [b.barbershops?.name,state,b.services?.name,b.barbers?.name,appointmentTime(b.appointment_at)+" (Venezuela)"]){
   if(!value)continue;
   const line=document.createElement("span");
   line.textContent=value;
   card.append(line);
  }
  out.replaceChildren(card);
 }catch{
  if(current())progress.textContent="No se pudo abrir este aviso. Consulta tus notificaciones en FILO.";
 }
}
// Accept the click before Auth finishes. Never persist it or bypass openNotice.
function flushNotice(){
 if(!pendingNotice||!noticeSessionReady||document.hidden)return;
 const tag=pendingNotice;
 pendingNotice=null;
 openNotice(tag);
}
function queueNotice(tag,click){
 if(click){
  if(receivedClicks.has(click))return;
  receivedClicks.add(click);
  setTimeout(()=>receivedClicks.delete(click),60000);
 }
 pendingNotice=tag;
 flushNotice();
}
function resumeNotice(){
 const match=/^#aviso=(filo-[a-f0-9]{64})(?:&click=([a-f0-9-]{36}))?$/.exec(location.hash);
 if(match){
  history.replaceState(history.state,"",location.pathname+location.search);
  queueNotice(match[1],match[2]);
 }else flushNotice();
}
navigator.serviceWorker?.addEventListener?.("message",async event=>{
 if(event.origin!==location.origin||!event.source||event.data?.type!=="filo:open-notice"||
    !/^filo-[a-f0-9]{64}$/.test(event.data.tag))return;
 if(event.source!==navigator.serviceWorker.controller){
  try{if(event.source!==(await deviceRegistration())?.active)return;}catch{return;}
 }
 queueNotice(event.data.tag,event.data.click);
 event.ports?.[0]?.postMessage("accepted");
});
for(const name of ["pageshow","focus","hashchange"])window.addEventListener(name,resumeNotice);
document.addEventListener("visibilitychange",resumeNotice);
resumeNotice();
