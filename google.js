// Public client settings. The Google client secret stays in Supabase Auth.
const project="https://rmpwhiwcmbgmkarunlwc.supabase.co";
const publishable="sb_publishable_glnIAw66nBRg6aDrL-l3Kg_vR0z38ip";
const startKey="filo-google-start",pendingKey="filo-google-pending";
const callback="https://demon-codi.github.io/Filo-app/google.html";
const progress=document.getElementById("progress");
function consume(key,limit){
 const stamp=Number(sessionStorage.getItem(key));
 sessionStorage.removeItem(key);
 const age=Date.now()-stamp;
 return stamp>0&&age>=0&&age<limit;
}
async function googleAccess(){
 const params=new URLSearchParams(location.search);
 const returning=!!(location.search||location.hash);
 const denied=params.has("error")||!!location.hash;
 if(returning)history.replaceState(null,"",location.pathname);
 if(location.href!==callback||!crypto.subtle||!navigator.onLine)throw Error();
 if(returning){
  if(!consume(pendingKey,10*60*1000)||denied||!params.get("code")||params.getAll("code").length!==1)throw Error();
 }else if(!consume(startKey,60000))throw Error();

 // Use FILO's normal session store, but bind the PKCE verifier to this tab.
 const store=key=>key.endsWith("-code-verifier")?sessionStorage:localStorage;
 const client=window.supabase.createClient(project,publishable,{auth:{
  flowType:"pkce",detectSessionInUrl:false,autoRefreshToken:false,
  storage:{
   getItem:key=>store(key).getItem(key),
   setItem:(key,value)=>store(key).setItem(key,value),
   removeItem:key=>store(key).removeItem(key)
  }
 }});
 const existing=await client.auth.getSession();
 if(existing.error||existing.data.session)throw Error();
 if(returning){
  progress.textContent="Comprobando tu cuenta…";
  const {data,error}=await client.auth.exchangeCodeForSession(params.get("code"));
  if(error||!data.session?.user?.id)throw Error();
  location.replace("./");
  return;
 }
 const {data,error}=await client.auth.signInWithOAuth({
  provider:"google",options:{redirectTo:callback,skipBrowserRedirect:true,queryParams:{prompt:"select_account"}}
 });
 if(error)throw error;
 const url=new URL(data.url);
 if(url.origin!==project||url.pathname!=="/auth/v1/authorize"||
    url.searchParams.get("provider")!=="google"||url.searchParams.get("redirect_to")!==callback||
    !url.searchParams.get("code_challenge")||url.searchParams.get("code_challenge_method")?.toLowerCase()!=="s256")throw Error();
 sessionStorage.setItem(pendingKey,String(Date.now()));
 location.replace(url.href);
}
googleAccess().catch(()=>{
 progress.textContent="No se completó el acceso. Vuelve a FILO e inténtalo desde Cuenta en el mismo navegador.";
});
