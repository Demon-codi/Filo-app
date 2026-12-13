const $=s=>document.querySelector(s);
let deferredInstall=null;
function showMessage(title,body){$("#messageTitle").textContent=title;$("#messageBody").textContent=body;$("#messageDialog").showModal();}
async function loadCatalog(){
 const list=$("#shopList");list.textContent="Cargando barberías…";
 try{
 if(!authClient)throw Error("offline");
 const {data,error}=await authClient.from("barbershops").select("id,name,address,description").eq("active",true).order("name");
 if(error)throw error;
 list.replaceChildren();$("#shopCount").textContent=data.length+" lugares";
 if(!data.length){list.textContent="Todavía no hay barberías disponibles.";return;}
 for(const shop of data){
 const card=document.createElement("article");card.className="shop-card";
 const content=document.createElement("div");content.className="shop-content";
 for(const [tag,cls,value] of [["h3","shop-title",shop.name],["p","shop-meta",shop.address],["p","muted",shop.description]]){
 const el=document.createElement(tag);el.className=cls;el.textContent=value||"";content.append(el);}
 const btn=document.createElement("button");btn.className="primary-button";btn.textContent="Reservar";btn.onclick=()=>startBooking(shop);
 content.append(btn);card.append(content);list.append(card);
 }
 }catch{list.textContent="No se pudo cargar el catálogo. Intenta nuevamente.";$("#shopCount").textContent="—";const retry=document.createElement("button");retry.textContent="Reintentar";retry.onclick=loadCatalog;list.append(retry);}
}
$("#bookingClose").onclick=()=>$("#bookingDialog").close();

$("#messageClose").onclick=()=>$("#messageDialog").close();
$("#messageOk").onclick=()=>$("#messageDialog").close();
document.querySelectorAll(".nav-item").forEach(b=>b.addEventListener("click",()=>{
 if(b.dataset.view==="home"){window.scrollTo({top:0,behavior:"smooth"});return;}
 if(b.dataset.view==="bookings")loadBookings();
 else openAccount();
}));
window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();deferredInstall=e;$("#installBtn").hidden=false});
$("#installBtn").addEventListener("click",async()=>{if(!deferredInstall)return;deferredInstall.prompt();await deferredInstall.userChoice;deferredInstall=null;$("#installBtn").hidden=true});
if("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("./sw.js").catch(()=>{});


const authClient=window.supabase?.createClient("https://rmpwhiwcmbgmkarunlwc.supabase.co","sb_publishable_glnIAw66nBRg6aDrL-l3Kg_vR0z38ip");
function accountState(user){
 $("#authForm").hidden=!!user;
 $("#logoutBtn").hidden=!user;
 $("#accountStatus").textContent=user?"Sesión iniciada: "+user.email:"Accede con tu correo electrónico.";
}
async function openAccount(){
 $("#accountDialog").showModal();
 if(!authClient){$("#accountStatus").textContent="Conexión no disponible.";return;}
 try{const {data,error}=await authClient.auth.getUser();accountState(error?null:data.user);}catch{$("#accountStatus").textContent="No se pudo conectar.";}
}
$("#accountClose").onclick=()=>$("#accountDialog").close();
$("#authForm").addEventListener("submit",async e=>{
 e.preventDefault();
 if(!authClient)return;
 const buttons=e.currentTarget.querySelectorAll("button");
 buttons.forEach(b=>b.disabled=true);
 const credentials={email:$("#authEmail").value.trim(),password:$("#authPassword").value};
 try{
 const signup=e.submitter?.value==="signup";
 const {data,error}=signup?await authClient.auth.signUp(credentials):await authClient.auth.signInWithPassword(credentials);
 if(error){$("#accountStatus").textContent="No se pudo completar la solicitud. Revisa tus datos e inténtalo nuevamente.";return;}
 accountState(data.session?.user||null);
 if(signup&&!data.session)$("#accountStatus").textContent="Revisa tu correo para confirmar tu cuenta.";
 }catch{$("#accountStatus").textContent="Error de conexión.";}
 finally{$("#authPassword").value="";buttons.forEach(b=>b.disabled=false);}
});
$("#logoutBtn").onclick=async()=>{try{const {error}=await authClient.auth.signOut();if(error)throw error;accountState(null);}catch{$("#accountStatus").textContent="No se pudo cerrar la sesión."; }};

loadCatalog();

let selectedShop=null, slotRequest=0;
const formatTime=t=>new Intl.DateTimeFormat("es-VE",{timeZone:"America/Caracas",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(t));
const todayVE=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Caracas",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
function options(el,rows){el.replaceChildren(...rows.map(([v,t])=>new Option(t,v)));}
async function startBooking(shop){
 try{
 const {data:u,error:ue}=await authClient.auth.getUser();
 if(ue||!u.user){await openAccount();return;}
 const [s,b]=await Promise.all([authClient.from("services").select("id,name,price,currency,duration_minutes").eq("barbershop_id",shop.id).eq("active",true),authClient.from("barbers").select("id,name").eq("barbershop_id",shop.id).eq("active",true)]);
 if(s.error||b.error)throw Error();
 if(!s.data.length||!b.data.length){showMessage(shop.name,"No hay servicios o barberos disponibles.");return;}
 selectedShop=shop;
 $("#dialogShopName").textContent=shop.name;
 options($("#serviceSelect"),s.data.map(x=>[x.id,x.name+" · "+x.currency+" "+x.price+" · "+x.duration_minutes+" min"]));
 options($("#barberSelect"),b.data.map(x=>[x.id,x.name]));
 $("#dateInput").min=todayVE();$("#dateInput").value=todayVE();
 $("#bookingDialog").showModal();await refreshSlots();
 }catch{showMessage("Error","No se pudo abrir la reserva.");}
}
async function refreshSlots(){
 const req=++slotRequest;
 const el=$("#timeSelect");options(el,[["","Cargando…"]]);el.disabled=true;
 try{
 const {data,error}=await authClient.rpc("filo_available_slots",{p_barber:$("#barberSelect").value,p_service:$("#serviceSelect").value,p_day:$("#dateInput").value});
 if(req!==slotRequest)return;
 if(error)throw error;
 options(el,[["",data.length?"Selecciona hora":"Sin horarios disponibles"],...data.map(x=>[x.slot,formatTime(x.slot)])]);
 }catch{if(req===slotRequest)options(el,[["","Error al consultar horarios"]]);}
 finally{if(req===slotRequest)el.disabled=false;}
}
for(const id of ["#serviceSelect","#barberSelect","#dateInput"])$(id).addEventListener("change",refreshSlots);
$("#bookingForm").addEventListener("submit",async e=>{
 e.preventDefault();if(!selectedShop||!$("#timeSelect").value||$("#timeSelect").disabled)return;
 const btn=e.currentTarget.querySelector('[type="submit"]');btn.disabled=true;
 try{
 const {data:u,error:ue}=await authClient.auth.getUser();if(ue||!u.user)throw Error();
 const {error}=await authClient.from("bookings").insert({barbershop_id:selectedShop.id,customer_id:u.user.id,barber_id:$("#barberSelect").value,service_id:$("#serviceSelect").value,appointment_at:$("#timeSelect").value,payment_method:"at_shop"});
 if(error){$("#dialogDescription").textContent=error.code==="23P01"?"Ese turno acaba de ocuparse. Elige otro.":"No se pudo reservar. Revisa tu cuenta y el horario.";await refreshSlots();return;}
 $("#bookingDialog").close();showMessage("Solicitud registrada","Tu cita está pendiente de confirmación. Pagarás en la barbería.");
 }catch{$("#dialogDescription").textContent="No se pudo completar la solicitud.";}finally{btn.disabled=false;}
});
async function loadBookings(){
 try{const {data:u,error:ue}=await authClient.auth.getUser();if(ue||!u.user){await openAccount();return;}
 const {data,error}=await authClient.from("bookings").select("appointment_at,status,price,currency,barbershops(name)").eq("customer_id",u.user.id).order("appointment_at",{ascending:false});
 if(error)throw error;
 showMessage("Mis citas",data.length?data.map(x=>(x.barbershops?.name||"Barbería")+" · "+new Date(x.appointment_at).toLocaleString("es-VE",{timeZone:"America/Caracas"})+" · "+({pending:"Pendiente",confirmed:"Confirmada",cancelled:"Cancelada",completed:"Completada"}[x.status]||x.status)+" · "+x.currency+" "+x.price).join("\n"):"Todavía no tienes citas.");
 }catch{showMessage("Error","No se pudieron consultar tus citas.");}
}
