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
 const btn=document.createElement("button");btn.className="primary-button";btn.textContent="Ver servicios";btn.onclick=async()=>{
 btn.disabled=true;try{const {data,error}=await authClient.from("services").select("name,price,currency,duration_minutes").eq("barbershop_id",shop.id).eq("active",true).order("name");if(error)throw error;showMessage(shop.name,data.length?data.map(s=>s.name+" · "+s.currency+" "+Number(s.price).toFixed(2)+" · "+s.duration_minutes+" min").join("\n")+"\nReservas próximamente.":"No hay servicios disponibles.");}catch{showMessage("Error","No se pudieron cargar los servicios.");}finally{btn.disabled=false;}};
 content.append(btn);card.append(content);list.append(card);
 }
 }catch{list.textContent="No se pudo cargar el catálogo. Intenta nuevamente.";$("#shopCount").textContent="—";const retry=document.createElement("button");retry.textContent="Reintentar";retry.onclick=loadCatalog;list.append(retry);}
}
$("#bookingClose").onclick=()=>$("#bookingDialog").close();
$("#bookingForm").addEventListener("submit",e=>e.preventDefault());
$("#messageClose").onclick=()=>$("#messageDialog").close();
$("#messageOk").onclick=()=>$("#messageDialog").close();
document.querySelectorAll(".nav-item").forEach(b=>b.addEventListener("click",()=>{
 if(b.dataset.view==="home"){window.scrollTo({top:0,behavior:"smooth"});return;}
 if(b.dataset.view==="bookings")showMessage("Mis citas","Las reservas reales todavía no están habilitadas.");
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
