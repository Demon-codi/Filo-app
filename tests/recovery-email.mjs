import assert from 'node:assert/strict';

export async function checkRecoveryEmail(page){
  const email=page.locator('#authEmail'),forgot=page.locator('#forgotPassword');
  const status=page.locator('#accountStatus');
  await page.evaluate(()=>{
    const auth=authClient.auth,original=auth.resetPasswordForEmail;
    window.resetProbe={pending:[],restore(){auth.resetPasswordForEmail=original;}};
    auth.resetPasswordForEmail=()=>new Promise(resolve=>window.resetProbe.pending.push(resolve));
  });
  try{
    await forgot.click();
    assert.match(await status.innerText(),/escribe tu correo/i);
    assert.ok(await email.evaluate(el=>document.activeElement===el));
    await email.fill('incompleto');
    await forgot.click();
    assert.match(await status.innerText(),/formato/i);
    assert.equal(await page.evaluate(()=>window.resetProbe.pending.length),0);

    await email.fill('first@example.com');
    await forgot.click();
    assert.ok(await forgot.isDisabled());
    await email.fill('second@example.com');
    assert.doesNotMatch(await status.innerText(),/solicitando/i);
    await forgot.click();
    await page.evaluate(()=>window.resetProbe.pending[0]({error:null}));
    assert.match(await status.innerText(),/solicitando/i);
    assert.ok(await forgot.isDisabled(),'El primer envío no debe desbloquear el segundo');
    await page.evaluate(()=>window.resetProbe.pending[1]({error:{code:'over_email_send_rate_limit'}}));
    await status.getByText(/Espera unos minutos/).waitFor();
    assert.ok(await forgot.isEnabled());

    // Closing the dialog on a shared device invalidates the pending response.
    await forgot.click();
    await page.locator('#accountClose').click();
    await page.locator('[data-view="account"]').click();
    await email.fill('second@example.com');
    await page.evaluate(()=>window.resetProbe.pending[2]({error:null}));
    assert.doesNotMatch(await status.innerText(),/recibirás un enlace/);
    assert.ok(await forgot.isEnabled());
  }finally{
    await page.evaluate(()=>{window.resetProbe.restore();delete window.resetProbe;});
  }
}

export async function checkInterruptedRecovery(page){
  const result=await page.evaluate(async()=>{
    const auth=authClient.auth,{getUser,updateUser}=auth,original=bookingRequest;
    const form=document.querySelector('#recoveryForm'),button=form.querySelector('button');
    const field=document.querySelector('#newPassword'),status=document.querySelector('#recoveryStatus');
    const link=async(staleClose=false)=>{
      await auth.resetPasswordForEmail('test@example.com',{redirectTo:'https://demon-codi.github.io/Filo-app/'});
      window.testOpenRecoveryLink();
      // Deliver the previous dialog's queued close before the new opening task.
      if(staleClose)document.querySelector('#recoveryDialog').dispatchEvent(new Event('close'));
      await new Promise(resolve=>setTimeout(resolve,0));
    };
    const submit=()=>{
      field.value='unsent-test-password';
      return form.onsubmit({target:form,preventDefault(){}});
    };
    let writes=0,releaseUser,releaseUpdate;
    const slow=new Set();
    bookingRequest=(query,ms)=>original(query,slow.has(query)?60:ms);
    try{
      await link(true);
      if(!document.querySelector('#recoveryDialog').open)throw Error('Previous close discarded a new recovery link');
      const user=await getUser.call(auth);
      const lookup=new Promise(resolve=>{releaseUser=resolve;});
      const update=new Promise(resolve=>{releaseUpdate=resolve;});
      slow.add(lookup);
      slow.add(update);
      auth.getUser=()=>lookup;
      auth.updateUser=()=>{writes++;return update;};
      await submit();
      releaseUser(user);
      await new Promise(resolve=>setTimeout(resolve,0));
      const before=[writes,button.disabled,field.value,status.textContent];
      auth.getUser=async()=>({data:{user:null},error:{name:'AuthRetryableFetchError'}});
      await submit();
      const offline=[writes,button.disabled,field.value,status.textContent];
      auth.getUser=getUser;
      const pending=submit();
      await submit();
      await pending;
      await submit();
      const after=[writes,button.disabled,field.value,status.textContent];
      await link();
      releaseUpdate(user);
      await new Promise(resolve=>setTimeout(resolve,0));
      const fresh=[writes,button.disabled,field.value,status.textContent,document.querySelector('#recoveryDialog').open];
      auth.updateUser=async()=>({data:{user:{id:'other'}},error:null});
      await submit();
      return {before,offline,after,fresh,unverified:status.textContent};
    }finally{
      auth.getUser=getUser;
      auth.updateUser=updateUser;
      bookingRequest=original;
      window.testExternalSignOut();
    }
  });
  assert.deepEqual(result.before.slice(0,3),[0,false,'']);
  assert.match(result.before[3],/No se envió el cambio/);
  assert.deepEqual(result.offline,result.before);
  assert.deepEqual(result.after.slice(0,3),[1,true,'']);
  assert.match(result.after[3],/No pudimos confirmar el cambio/);
  assert.deepEqual(result.fresh,[1,false,'','',true]);
  assert.match(result.unverified,/No pudimos confirmar el cambio/);
}

export async function checkEmailLinkErrors(page,enableSdk){
  const base='http://127.0.0.1:8765/';
  const dialog=page.locator('#messageDialog');
  const writes=[];
  const record=req=>{if(req.method()!=='GET')writes.push(req.method());};
  page.on('request',record);
  enableSdk(true);
  try{
    for(const [prefix,code,title] of [
      ['#','otp_expired','Enlace vencido o ya utilizado'],
      ['?','otp_expired','Enlace vencido o ya utilizado'],
      ['#','unexpected_failure','No se pudo abrir el enlace']
    ]){
      await page.goto(base+'?test=email');
      await page.goto(base+prefix+'error=access_denied&error_code='+code+'&error_description=PRIVATE_TEST_DETAIL');
      await dialog.getByRole('heading',{name:title}).waitFor();
      assert.equal(page.url(),base);
      assert.doesNotMatch(await page.locator('body').textContent(),/PRIVATE_TEST_DETAIL/);
      assert.match(await dialog.innerText(),/Olvidaste tu contraseña/);
      assert.equal(await page.locator('#recoveryDialog[open]').count(),0);
      await page.locator('#messageOk').click();
      await page.reload();
      await page.locator('.shop-card').first().waitFor();
      assert.ok(await dialog.isHidden());
    }
    await page.goto(base+'?test=email');
    await page.goto(base+'#barberias');
    assert.equal(page.url(),base+'#barberias');
    assert.ok(await dialog.isHidden());
    assert.deepEqual(writes,[]);
  }finally{
    page.off('request',record);
    enableSdk(false);
  }
}
