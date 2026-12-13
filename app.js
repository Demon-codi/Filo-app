const shops = [
 {id:1,name:"Distrito Barber",kind:"Moderna",rating:"4.9",reviews:42,area:"Centro · Maturín",from:5,tag:"CORTE CONTEMPORÁNEO",services:[["Corte clásico",5],["Degradado / fade",7],["Corte + barba",10]],barbers:["Andrés","Luis"]},
 {id:2,name:"Blackline Studio",kind:"Moderna",rating:"4.8",reviews:31,area:"Las Avenidas · Maturín",from:6,tag:"DETALLE EN CADA CORTE",services:[["Corte clásico",6],["Degradado / fade",8],["Barba",4]],barbers:["Miguel","Daniel"]},
 {id:3,name:"La Navaja",kind:"Clásica",rating:"4.7",reviews:26,area:"Boquerón · Maturín",from:4,tag:"ESTILO DE SIEMPRE",services:[["Corte clásico",4],["Corte + barba",8],["Afeitado",5]],barbers:["José","Carlos"]}
];
const $ = s => document.querySelector(s);
let activeShop = null;
let deferredInstall = null;
const money = n => `$${n.toFixed(2)}`;
function renderShops(filter="Todas"){
 const filtered=shops.filter(s=>filter==="Todas"||s.kind===filter);
 $("#shopCount").textContent=`${String(filtered.length).padStart(2,"0")} lugares`;
 $("#shopList").innerHTML=filtered.map(s=>`
 <article class="shop-card">
  <div class="shop-art"><span class="shop-tag">${s.tag}</span><span class="shop-number">0${s.id}</span></div>
  <div class="shop-content">
   <div class="shop-title-row"><div class="shop-title">${s.name}</div><span class="rating">★ ${s.rating} <span style="color:#777">(${s.reviews})</span></span></div>
   <p class="shop-meta">${s.kind} · ${s.area}</p>
   <div class="shop-bottom"><div class="price-from">Servicios desde<strong>${money(s.from)}</strong></div><button class="primary-button" data-book="${s.id}">Ver horarios</button></div>
  </div>
 </article>`).join("");
 document.querySelectorAll("[data-book]").forEach(b=>b.addEventListener("click",()=>openBooking(Number(b.dataset.book))));
}
function openBooking(id){
 activeShop=shops.find(s=>s.id===id);
 $("#dialogShopName").textContent=activeShop.name;
 $("#dialogDescription").textContent=`${activeShop.area} · Precios de demostración en USD`;
 $("#serviceSelect").innerHTML=activeShop.services.map((s,i)=>`<option value="${i}">${s[0]} · ${money(s[1])}</option>`).join("");
 $("#barberSelect").innerHTML=activeShop.barbers.map(b=>`<option>${b}</option>`).join("");
 const d=new Date(); d.setMinutes(d.getMinutes()-d.getTimezoneOffset());
 $("#dateInput").min=d.toISOString().slice(0,10);
 $("#dateInput").value=d.toISOString().slice(0,10);
 $("#bookingDialog").showModal();
}
$("#bookingClose").onclick=()=>$("#bookingDialog").close();
$("#bookingForm").addEventListener("submit",e=>{
 e.preventDefault();
 const service=activeShop.services[Number($("#serviceSelect").value)];
 const booking={shop:activeShop.name,service:service[0],price:money(service[1]),barber:$("#barberSelect").value,date:$("#dateInput").value,time:$("#timeSelect").value,payment:new FormData(e.currentTarget).get("payment")};
 const saved=JSON.parse(localStorage.getItem("filo_demo_bookings")||"[]");
 saved.push(booking); localStorage.setItem("filo_demo_bookings",JSON.stringify(saved));
 $("#bookingDialog").close();
 showMessage("Reserva de prueba creada",`${booking.service} en ${booking.shop}, con ${booking.barber}, el ${booking.date} a las ${booking.time}. Pago: ${booking.payment}. Esta reserva solo está guardada en este dispositivo.`);
});
function showMessage(title,body){$("#messageTitle").textContent=title;$("#messageBody").textContent=body;$("#messageDialog").showModal()}
$("#messageClose").onclick=()=>$("#messageDialog").close();
$("#messageOk").onclick=()=>$("#messageDialog").close();
document.querySelectorAll(".filter").forEach(b=>b.addEventListener("click",()=>{
 document.querySelectorAll(".filter").forEach(x=>x.classList.remove("active"));b.classList.add("active");renderShops(b.dataset.filter);
}));
document.querySelectorAll(".nav-item").forEach(b=>b.addEventListener("click",()=>{
 document.querySelectorAll(".nav-item").forEach(x=>x.classList.remove("selected"));b.classList.add("selected");
 const view=b.dataset.view;
 if(view==="home"){window.scrollTo({top:0,behavior:"smooth"});return}
 if(view==="bookings"){
  const list=JSON.parse(localStorage.getItem("filo_demo_bookings")||"[]");
  showMessage("Mis citas",list.length?list.map((x,i)=>`${i+1}. ${x.shop} · ${x.service} · ${x.date} ${x.time}`).join("\n"):"Todavía no tienes reservas de prueba en este dispositivo.");
 } else openAccount();
}));
window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();deferredInstall=e;$("#installBtn").hidden=false});
$("#installBtn").addEventListener("click",async()=>{if(!deferredInstall)return;deferredInstall.prompt();await deferredInstall.userChoice;deferredInstall=null;$("#installBtn").hidden=true});
if("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("./sw.js").catch(()=>{});
renderShops();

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
