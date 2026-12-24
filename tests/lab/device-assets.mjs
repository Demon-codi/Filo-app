import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const read=name=>readFileSync(new URL('../../'+name,import.meta.url));
const source=name=>read(name).toString();
export const scope='/filo-lab/';

// Build in memory only. Never serve the checkout, credentials or a production fallback.
export function deviceAssets(sdk,sessionKey,publicKey,paired=false) {
  const files=new Map();
  const worker=source('sw.js');
  const assets=JSON.parse(worker.match(/const ASSETS=(\[[^;]+\]);/)[1]);
  const manifest=JSON.parse(source('manifest.webmanifest'));
  const name='FILO Lab';
  if(publicKey)assert.ok(/^[A-Za-z0-9_-]{87}$/.test(publicKey));
  const remote=publicKey?`<section class="lab remote">
    <strong>${paired?'Dos teléfonos · Clientes A y B':'Prueba de aviso remoto · v2'}</strong>
    <p>Elige un perfil ficticio en Cuenta. El servidor enviará un aviso a este teléfono en 30 segundos mediante Apple o Google. La suscripción se usa en memoria y no se guarda en la base de datos.</p>
    ${paired?'<p>Antes de reservar o cancelar, activa los avisos de A en un teléfono y de B en el otro. Espera el primer aviso antes de hacer otra operación.</p>':''}
    <button id="remoteStart" type="button" ${paired?'hidden ':''}disabled data-key="${publicKey}">Programar aviso en 30 s</button>
    <button id="remoteWatch" type="button" disabled>Avisarme al reservar o cancelar</button>
    <p>Esta opción espera hasta 3 minutos. Tu próxima reserva o cancelación en esta sesión activa un solo aviso 30 segundos después. Desactivar detiene la prueba.</p>
    <button id="remoteStop" type="button">Desactivar</button>
    <p id="remoteResult" role="status"></p>
  </section>`:'';
  const html=source('index.html').replaceAll('href="https://www.bcv.org.ve/"','')
    .replace(/https:\/\/cdn\.jsdelivr\.net\/[^"]+supabase\.js/,'./sdk.js')
    .replace('<title>FILO | Barberías</title>', '<title>FILO Lab</title>')
    .replace('TU ESTILO. TU TIEMPO.', 'LABORATORIO · DATOS FICTICIOS')
    .replace('<form id="authForm">',`<form id="authForm">
      <p>Elige un perfil ficticio. No ingreses información personal.</p>
      <button class="primary-button" type="button" data-demo="customer">Probar como cliente${paired?" A":""}</button>
      <button class="primary-button" type="button" data-demo="${paired?"second":"owner"}">Probar como ${paired?"cliente B":"propietario"}</button>`)
    .replace('<main>',`<main>${remote}<section class="lab">
      <strong>FILO Lab · Prueba privada</strong>
      <p>En Cuenta elige un perfil de prueba. ${paired?'Si ya tienes una reserva de prueba, consulta Mis citas para cancelarla.':'Reserva en FILO Laboratorio para una fecha próxima. En FILO Business consulta esa fecha para cancelar la cita.'}</p>
      <button type="button" id="localAlert">Probar aviso local</button>
      <p id="localResult" role="status">Solo en este dispositivo. Sin envío push.</p>
    </section>`);
  let app=source('app.js')
    .replace('const passwordRange="https://api.pwnedpasswords.com/range/";','const passwordRange="";')
    .replace(/const FILO_WHATSAPP="[^"]*";/,'const FILO_WHATSAPP="";')
    .replace('const WHATSAPP_BASE="https://wa.me/";','const WHATSAPP_BASE="";')
    .replace(/createClient\("[^"]+","[^"]+"\)/,`createClient(location.origin+"${scope.slice(0,-1)}","lab",{
      auth:{storageKey:"filo-demo-${sessionKey}",detectSessionInUrl:false},
      global:{fetch:labFetch}})`)
    .replace(/https:\/\/demon-codi\.github\.io\/Filo-app\//g,scope)
    .replace(/const FILO_PUSH_PUBLIC_KEY="[^"]+";/,'const FILO_PUSH_PUBLIC_KEY="";')
    .replace('Accede con tu correo electrónico.', 'Elige una cuenta de laboratorio.');
  if(publicKey){
    // Return only the new booking ID so the lab can verify the matching RLS-visible notice.
    const insert='.from("bookings").insert({...booking,customer_id:u.user.id})';
    assert.ok(app.includes(insert));
    app=app.replace(insert,insert+'.select("id")');
  }
  const sw=worker.replace(/const SDK="[^"]+";/,'const SDK=new URL("./sdk.js",self.registration.scope).href;')
    .replaceAll('filo-pwa-',publicKey?'filo-device-lab-remote-':'filo-device-lab-');
  assert.ok(html.includes(paired?'data-demo="second"':'data-demo="owner"') && html.includes('id="localAlert"'));
  assert.ok(app.includes('global:{fetch:labFetch}') && app.includes('const FILO_PUSH_PUBLIC_KEY="";'));
  assert.ok(!/https?:\/\/|sb_publishable_/i.test(html+sw+app),'External reference in device build');
  files.set('index.html',html);
  files.set('',html);
  files.set('app.js',app+'\n'+source('tests/lab/device-ui.js')+(publicKey?'\n'+source('tests/lab/push/client.js'):''));
  files.set('sw.js',sw);
  files.set('sdk.js',sdk);
  files.set('manifest.webmanifest',JSON.stringify({...manifest,name,short_name:name,scope:'./',id:'./'}));
  files.set('styles.css',source('styles.css')+`
    #accountStatus a{display:block;text-align:center;margin-top:12px}
    .lab button{border-radius:12px;background:#222;color:#fff;border:1px solid #555;font:inherit}
    #remoteStart[hidden]{display:none}
    #remoteStart:enabled,#remoteStart[hidden]+#remoteWatch:enabled{background:#d7ff45;color:#090909;font-weight:700}
    #remoteStart:disabled{opacity:.6}
    .lab{padding:16px;margin:14px 12px;border:1px solid #555;border-radius:16px;line-height:1.45}
    .lab strong{color:#d5ff47}.lab p{margin:8px 0}.lab button{min-height:44px;padding:10px}
    #authForm>label,#authForm>input,#authForm>button:not([data-demo]),#pushEnable,#pushDisable,
    #applyShopBtn,#businessDialog details:has(#shopImageFile),#businessDialog details:has(#ownerBarbers){display:none!important}
  `);
  files.set('legal.css',source('legal.css'));
  for(const name of ['privacidad.html','condiciones.html']){
    files.set(name,'<!doctype html><html lang="es"><title>FILO Lab</title><p>Documento de prueba</p><a href="./">Volver</a></html>');
  }
  for(const asset of assets){
    const path=asset.slice(2).split('?')[0];
    if(files.has(path))continue;
    assert.match(path,/^(?:icons\/[\w-]+\.png|fonts\/[\w-]+\.woff2|filo-icon\.svg)$/);
    files.set(path,read(path));
  }
  return files;
}
