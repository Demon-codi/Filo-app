import { randomBytes, createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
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
const random = () => randomBytes(32).toString('hex');
const secrets = {LAB_DB: random(), LAB_AUTH: random(), LAB_REST: random(), LAB_JWT: random(), LAB_PASS: random()};
const project = 'filo-test-' + random().slice(0, 12);
function compose(args, input, capture=false) {
  const result = spawnSync('docker', ['compose', '--env-file', '/dev/null', '-f', 'compose.yaml', '-p', project, ...args], {
    cwd: dir, env: {...process.env, ...secrets}, encoding: 'utf8', input, timeout: 300000
  });
  if (capture==='fingerprint') {
    if (result.error || result.status !== 0) throw Error('Restore comparison failed');
    return result.stdout.trim();
  }
  if (capture) {
    if (result.error || result.status !== 0) throw Error('Local browser relay failed');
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
try {
  compose(['up','-d','--wait','db','runner']);
  db("\\set auth_password '"+secrets.LAB_AUTH+"'\n\\set rest_password '"+secrets.LAB_REST+"'\n"+read('bootstrap.sql'));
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
  console.log('FILO schema loaded into the temporary database');
  compose(['up','-d','rest']);
  try { test(wait + "\nawait ready('http://rest:3000/barbershops?select=id');"); }
  catch (error) { compose(['logs','--tail=4','rest']); throw error; }
  test(read('signup.mjs'));
  db("UPDATE public.profiles SET role='admin' WHERE id=(SELECT id FROM auth.users WHERE email='admin@filo.example');");
  test(read('flows.mjs'));
  if (sdk) test('globalThis.self=globalThis;\n'+sdk+'\n'+read('sdk.mjs'));
  if (process.argv[4]==='--browser') {
    if (!sdk) throw Error('Browser mode requires the verified SDK');
    const {checkBrowser}=await import('./browser.mjs');
    const localFetch=read('local-fetch.mjs');
    const relay=request=>compose(['exec','-T','runner','node','--input-type=module','-e',localFetch],
      JSON.stringify(request),true);
    await checkBrowser({sdk,relay,password:secrets.LAB_PASS});
  }
  if (process.argv.includes('--restore')) checkRestore(compose);
} finally {
  compose(['down','--volumes','--timeout','5']);
  console.log('Removed ephemeral lab ' + project);
}
