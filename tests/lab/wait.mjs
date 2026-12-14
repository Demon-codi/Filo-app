async function ready(url) {
  for(let attempt=0;attempt<10;attempt++){
    try {
      const res=await fetch(url,{signal:AbortSignal.timeout(1500)});
      if(res.ok) return;
    } catch (e) { if(attempt===9)console.error(e.cause?.code || e.name); }
    await new Promise(r=>setTimeout(r,500));
  }
  throw Error('Service not ready: '+new URL(url).hostname);
}
