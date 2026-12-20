import { randomBytes, createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import {storageSettings} from './storage.mjs';
import {checkRestore} from './restore.mjs';

const dir = fileURLToPath(new URL('.', import.meta.url));
const read = name => readFileSync(resolve(dir, name), 'utf8');
const schema = readFileSync(resolve(process.argv[2] || '../filo-lab-schema.sql'), 'utf8');
if (createHash('sha256').update(schema).digest('hex') !== '599f6de7d22e8196a8fbd80d519b654e0e05e6bbe81b5e40e24d988d70d4dcd2')
  throw Error('Use the reviewed, data-free FILO lab snapshot. No containers started.');
const sdk = process.argv[3] && readFileSync(resolve(process.argv[3]),'utf8');
if (process.argv[3] && createHash('sha384').update(sdk).digest('base64') !==
    'K0oxqktRvaThvYgGL4G+OK2Ih6VS6Uyu7j3+7WJgp/uWM0Yv6Xi4YEiw0BB+mPfi')
  throw Error('Unexpected SDK digest. No containers started.');
const catalogRest=process.argv.includes('--catalog-rest');
if(catalogRest&&(!sdk||process.argv.length!==5))throw Error('Use --catalog-rest alone with schema and SDK');
const cluster=process.argv.includes('--restore-cluster');
if(cluster&&(!sdk||process.argv.slice(4).some(x=>!['--restore-cluster','--least-privilege'].includes(x))))
  throw Error('Use --restore-cluster with schema, SDK and optionally --least-privilege');
const devices=process.argv.includes('--devices');
const watchBrowser=process.argv.includes('--watch-browser');
if(watchBrowser&&(!sdk||process.argv.includes('--browser')))throw Error('Use --watch-browser with the verified SDK and without --browser');
const pushBrowser=process.argv.includes('--push-browser');
if(pushBrowser&&!sdk)throw Error('Push browser mode requires the verified SDK');
if(devices&&(!sdk||process.argv.length!==5))throw Error('Use --devices alone with schema and SDK');
const random = () => randomBytes(32).toString('hex');
const secrets = {LAB_DB: random(), LAB_AUTH: random(), LAB_REST: random(), LAB_JWT: random(), LAB_PASS: random()};
const storageOption=process.argv.slice(4).find(arg=>arg.startsWith('--storage='));
const storage=storageOption && storageSettings(storageOption.slice('--storage='.length),secrets.LAB_JWT);
const files=['-f','compose.yaml'];
if (storage) {
  Object.assign(secrets,storage.keys,{LAB_STORAGE_DB:random()});
  files.push('-f','storage.yaml');
}
const project = 'filo-test-' + random().slice(0, 12);
function compose(args, input, capture=false) {
  const result = spawnSync('docker', ['compose', '--env-file', '/dev/null', ...files, '-p', project, ...args], {
    cwd: dir, env: {...process.env, ...secrets}, encoding: 'utf8', input, timeout: 300000
  });
  if (capture==='plans') {
    // Never print raw database logs, even when Docker fails.
    if (result.error || result.status !== 0) throw Error('Cannot read local catalog plans');
    return result.stdout;
  }
  if (capture==='fingerprint') {
    if (result.error || result.status !== 0) throw Error('Restore comparison failed');
    return result.stdout.trim();
  }
  if (capture) {
    if (result.error || result.status !== 0) throw Error(catalogRest?'Local catalog request failed':'Local browser relay failed');
    return JSON.parse(result.stdout);
  }
  let output = (result.stdout + result.stderr).trim();
  for (const secret of Object.values(secrets)) output = output.replaceAll(secret, '[redacted]');
  if (result.error || result.status !== 0) throw Error(args[0] + ' failed: ' + output.slice(-1200));
  if (args[0] === 'exec' && output) console.log(output);
  if (args[0] === 'logs') console.error(output.slice(-1300));
}
function db(sql) {
  compose(['exec','-T','db','psql','-X','-q','-v','ON_ERROR_STOP=1','-U','postgres','-d','postgres'], sql);
}
function test(script) {
  compose(['exec','-T','runner','node','--input-type=module','-'], script);
}
async function runLab() {
  if(devices)console.log('Starting ephemeral device lab '+project);
  compose(['up','-d','--wait','db','runner']);
  db("\\set auth_password '"+secrets.LAB_AUTH+"'\n\\set rest_password '"+secrets.LAB_REST+"'\n"+read('roles.sql')+read('bootstrap.sql'));
  compose(['up','-d','auth']);
  const wait = read('wait.mjs');
  try { test(wait + "\nawait ready('http://auth:9999/health');"); }
  catch (error) { compose(['logs','--tail=4','auth']); throw error; }
  // PostgREST 14 puts the claims in one JSON setting, not the legacy individual fields.
  db(`CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS
      $$ SELECT nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
      CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
      $$ SELECT (auth.jwt()->>'sub')::uuid $$;`);
  db(schema);
  db(read('private-access.sql'));
  console.log('Private tables have RLS and no client table or column grants');
  console.log('FILO schema loaded into the temporary database');
  if(catalogRest){
    const {enableLocalPlans}=await import('./catalog.mjs');
    enableLocalPlans(db);
  }
  compose(['up','-d','rest']);
  try { test(wait + "\nawait ready('http://rest:3000/barbershops?select=id');"); }
  catch (error) { compose(['logs','--tail=4','rest']); throw error; }
  if (storage) {
    db("\\set storage_password '"+secrets.LAB_STORAGE_DB+"'\n"+read('storage-bootstrap.sql'));
    compose(['up','-d','storage']);
    try { test(wait + "\nawait ready('http://storage:5000/status');"); }
    catch (error) { compose(['logs','--tail=4','storage']); throw error; }
    db(storage.sql);
    // Only the internal Storage process reads the lab bucket with this role.
    // Limit its metadata access to the fixture instead of granting global privileges.
    db(`CREATE POLICY lab_bucket_lookup ON storage.buckets FOR SELECT TO service_role
        USING (id='filo-shop-images');
        -- SELECT FOR SHARE during an upload needs an UPDATE policy as well.
        CREATE POLICY lab_bucket_lock ON storage.buckets FOR UPDATE TO service_role
        USING (id='filo-shop-images') WITH CHECK (false);
        CREATE POLICY lab_gallery_internal ON storage.objects FOR ALL TO service_role
        USING (bucket_id='filo-shop-images');`);
  }
  const mailbox=read('mailbox.mjs');
  test(mailbox+read('signup.mjs'));
  // Optional rehearsal only in this run's ephemeral Compose database.
  if(process.argv.includes('--least-privilege')){
    db(`BEGIN;
      DO $$ BEGIN
        IF current_database() <> 'postgres' OR (SELECT count(*) FROM auth.users) <> 5
           OR (SELECT count(*) FROM auth.users WHERE email IN
             ('alice@filo.example','bob@filo.example','admin@filo.example','owner@filo.example','owner2@filo.example')) <> 5
           OR EXISTS (SELECT FROM public.barbershops) THEN
          RAISE EXCEPTION 'Expected fresh synthetic users and empty catalog';
        END IF;
      END $$;
      REVOKE MAINTAIN, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
      DO $$ BEGIN
        IF EXISTS (
          SELECT FROM pg_class c JOIN pg_namespace n ON c.relnamespace=n.oid
          CROSS JOIN pg_roles r
          WHERE n.nspname='public' AND c.relkind IN ('r','p')
            AND r.rolname IN ('anon','authenticated')
            AND (has_table_privilege(r.oid,c.oid,'MAINTAIN,REFERENCES,TRIGGER,TRUNCATE')
                 OR has_any_column_privilege(r.oid,c.oid,'REFERENCES'))
        ) THEN RAISE EXCEPTION 'Unexpected structural privileges in test roles'; END IF;
      END $$;
      COMMIT;`);
    console.log('Lab client roles have no maintenance, trigger, reference or truncate privileges');
  }
  if(catalogRest){
    const {checkRestCatalog}=await import('./catalog.mjs');
    return checkRestCatalog({db,compose,
      waitForRest:()=>test(wait+"\nawait ready('http://rest:3000/barbershops?select=id&limit=1');"),
      script:'globalThis.self=globalThis;\n'+sdk+'\n'+read('catalog-rest.mjs')});
  }
  if (process.argv.includes('--catalog')) {
    const {checkCatalog}=await import('./catalog.mjs');
    checkCatalog(compose);
  }
  db("UPDATE public.profiles SET role='admin' WHERE id=(SELECT id FROM auth.users WHERE email='admin@filo.example');");
  let flows=read('totp.mjs')+'\n'+read('flows.mjs');
  if (storage) {
    const jpeg=readFileSync(resolve(dir,'filo.jpg')).toString('base64');
    flows+="\nconst imageBytes=Buffer.from('"+jpeg+"','base64');\n"+read('images.mjs');
  }
  if(!devices)flows+='\n'+read('rates.mjs');
  test(flows);
  if(pushBrowser){
    const {checkPushBrowser}=await import('./push/browser.mjs');
    await checkPushBrowser({sdk,compose});
  }else if(!devices){
    db(read('booking-push.sql'));
    console.log('Booking push routing, device removal and duplicate cancellation passed');
    db(read('reminders.sql'));
    console.log('Reminder timing, deduplication, recipient and device isolation passed');
  }
  if (sdk) test('globalThis.self=globalThis;\n'+sdk+'\n'+read('sdk.mjs'));
  if (devices||watchBrowser||process.argv.includes('--browser')) {
    if (!sdk) throw Error('Browser mode requires the verified SDK');
    const localFetch=read('local-fetch.mjs');
    const relay=request=>compose(['exec','-T','runner','node','--input-type=module','-e',localFetch],
      JSON.stringify(request),true);
    if(watchBrowser){
      const {checkWatchBrowser}=await import('./push/watch-browser.mjs');
      await checkWatchBrowser({sdk,relay,compose,password:secrets.LAB_PASS});
    }else if(devices){
      const {serveDevices}=await import('./devices.mjs');
      // Offer the same morning slots every day, only in the disposable database.
      db(`INSERT INTO public.barber_hours (barber_id,weekday,opens,closes)
        SELECT b.id,d,'09:00','13:00' FROM public.barbers b CROSS JOIN generate_series(0,6) d
        WHERE NOT EXISTS (SELECT FROM public.barber_hours h WHERE h.barber_id=b.id AND h.weekday=d)`);
      // Paired push checks also make synchronous calls to the relay.
      if(process.env.FILO_LAB_PUSH==='1'){
        await serveDevices({sdk,relay,compose,password:secrets.LAB_PASS});
      }else{
        const {deviceRelay}=await import('./device-relay.mjs');
        const child=spawn('docker',['compose','--env-file','/dev/null',...files,'-p',project,
          'exec','-T','runner','node','--input-type=module','-e',localFetch,'device-stream'],
          {cwd:dir,env:{...process.env,...secrets},stdio:['pipe','pipe','ignore']});
        const channel=deviceRelay(child);
        try{await serveDevices({sdk,relay:channel.relay,compose,password:secrets.LAB_PASS});}
        finally{channel.close();}
      }
    }else{
      const {checkBrowser}=await import('./browser.mjs');
      // Only the host runner checks aggregate delivery state, without exposing rows to the page.
      function checkPush(expected){
        const target={
          customer:"n.kind='confirmed' AND s.user_id=b.customer_id AND b.status='confirmed'",
          owner:"n.kind='cancelled' AND s.user_id=shop.owner_id AND b.status='cancelled'"
        }[expected];
        if(!target&&expected!=='empty')throw Error('Unknown push checkpoint');
        const check=target ? `
          SELECT (SELECT count(*) FROM public.push_subscriptions)=1
            AND (SELECT count(*) FROM filo_private.push_outbox)=1
            AND EXISTS (
              SELECT FROM filo_private.push_outbox o
              JOIN public.notifications n ON n.id=o.notification_id
              JOIN public.push_subscriptions s ON s.id=o.device_id
              JOIN public.bookings b ON b.id=n.booking_id
              JOIN public.barbershops shop ON shop.id=b.barbershop_id
              WHERE n.recipient_id=s.user_id AND o.state='pending' AND o.attempts=0
                AND ${target})` : `
          SELECT NOT EXISTS(SELECT FROM public.push_subscriptions)
            AND NOT EXISTS(SELECT FROM filo_private.push_outbox)`;
        db(`DO $$ BEGIN IF (${check}) IS NOT TRUE THEN
          RAISE EXCEPTION 'Unexpected push subscription or outbox state';
        END IF; END $$;`);
      }
      const {readDeviceRoutes}=await import('./push/account-switch.mjs');
      // Capture only in memory. The recovery fragment must never go to the test log.
      const recover=()=>compose(['exec','-T','runner','node','--input-type=module','-'],
        mailbox+read('local-recovery.mjs')+'\nprocess.stdout.write(JSON.stringify(recoveredFragment));',true);
      // Only after all customer checks. This runner operates on its own fresh
      // Compose database, without a remote connection or a hosted service key.
      async function withLabAdmin(check){
        db("UPDATE public.profiles SET role='admin' WHERE role='customer' AND id=(SELECT id FROM auth.users WHERE email='bob@filo.example');");
        try{await check();}
        finally{db("UPDATE public.profiles SET role='customer' WHERE id=(SELECT id FROM auth.users WHERE email='bob@filo.example');");}
      }
      await checkBrowser({sdk,relay,recover,withLabAdmin,password:secrets.LAB_PASS,storage:!!storage,checkPush,
        routes:()=>readDeviceRoutes(compose)});
    }
  }
  if (process.argv.includes('--restore')) checkRestore(compose);
  if(cluster){
    // Retain the synthetic source for comparison. No external network or ports.
    compose(['rm','--stop','--force','auth','rest']);
    for(const key of ['AUTH','REST','JWT'])secrets['RECOVERY_'+key]=random();
    files.push('-f','restore-cluster.yaml');
    compose(['exec','-T','-u','postgres','db','sh','-ec',`
      umask 077
      dest="$PGDATA/recovery-cluster"
      initdb -D "$dest" -U postgres --auth-local=peer --auth-host=reject >/dev/null
      printf '%s\n' 'local all postgres peer' 'host filo_restore auth_admin,authenticator all scram-sha-256' > "$dest/pg_hba.conf"
      pg_ctl -D "$dest" -o "-p 5433 -c listen_addresses=* -c shared_buffers=16MB" -l "$dest/server.log" -w start
    `]);
    compose(['exec','-T','-u','postgres','db','psql','-p','5433','-X','-q','-v','ON_ERROR_STOP=1','-U','postgres','-d','postgres'],
      "\\set auth_password '"+secrets.RECOVERY_AUTH+"'\n\\set rest_password '"+secrets.RECOVERY_REST+"'\n"+read('roles.sql'));
    checkRestore(compose,true);
    compose(['up','-d','--force-recreate','auth','rest']);
    test(wait+"\nawait ready('http://auth:9999/health');await ready('http://rest:3000/barbershops?select=id');");
    test('globalThis.self=globalThis;\n'+sdk+'\n'+read('sdk.mjs'));
    test(mailbox+read('local-recovery.mjs')+'\n'+read('restore-password.mjs'));
    console.log('Fresh PostgreSQL cluster, rebuilt roles and restored Auth and PostgREST passed');
  }
}
try {
  await runLab();
} finally {
  compose(['down','--volumes','--timeout','5']);
  console.log('Removed ephemeral lab ' + project);
}
