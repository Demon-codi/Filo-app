// An in-memory SMTP recipient. No relay, external delivery, file writes or token logging.
import { createServer } from 'node:net';
import { once } from 'node:events';
import assert from 'node:assert/strict';

const mailbox = [];
const smtp = createServer(socket => {
  let data = false, buffer = '', lines = [];
  const send = line => socket.write(line + '\r\n');
  send('220 runner ESMTP');
  socket.setEncoding('utf8');
  socket.on('data', chunk => {
    buffer += chunk;
    while (buffer.includes('\r\n')) {
      const i = buffer.indexOf('\r\n');
      const line = buffer.slice(0, i);
      buffer = buffer.slice(i + 2);
      if (data) {
        if (line !== '.') { lines.push(line); continue; }
        mailbox.push(lines.join('\r\n').replace(/=\r\n/g, '').replace(/=3D/gi, '='));
        data = false;
        lines = [];
        send('250 Received');
      } else if (/^DATA$/i.test(line)) {
        data = true;
        send('354 Continue');
      } else if (/^QUIT$/i.test(line)) {
        socket.end('221 Bye\r\n');
      } else send('250 OK');
    }
  });
});
smtp.listen(2525, '0.0.0.0');
await once(smtp, 'listening');

const auth = async (path, body, expectedError) => {
  const r = await fetch('http://auth:9999/' + path, {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body),
    redirect: 'error', signal: AbortSignal.timeout(10000)
  });
  const result = await r.json();
  if (expectedError) {
    assert.ok(!r.ok && result.error_code===expectedError,'Unexpected registration validation');
    return;
  }
  assert.ok(r.ok, path + ' HTTP ' + r.status + ' ' + (result.error_code || result.code || ''));
  return result;
};

try {
  // A 64-byte random suffix plus four 2-byte characters fits, a fifth does not.
  await auth('signup',{email:'limit@filo.example',password:'á'.repeat(5)+process.env.LAB_PASS},'validation_failed');
  assert.equal(mailbox.length,0);
  for (const name of ['admin', 'owner', 'alice', 'bob', 'owner2']) {
    const email = name + '@filo.example';
    const password=(name==='alice'?'á'.repeat(4):name)+process.env.LAB_PASS;
    const signup = await auth('signup',{email,password});
    assert.ok(!signup.access_token, 'Email confirmation must be required');
    const message = mailbox.shift();
    assert.ok(message?.includes(email), 'Missing confirmation email');
    const token = message.match(/[?&]token=([\w.-]+)/)?.[1];
    assert.ok(token, 'Missing local confirmation token');
    const session = await auth('verify', {token_hash:token, type:'signup'});
    assert.ok(session.access_token && session.user.email === email, 'Confirmation failed');
  }
  console.log('5 synthetic signups and email confirmations passed');
  const email = 'alice@filo.example';
  await auth('recover', {email});
  const recovery = mailbox.shift();
  assert.ok(recovery?.includes(email), 'Missing recovery email');
  const token = recovery.match(/[?&]token=([\w.-]+)/)?.[1];
  assert.ok(token, 'Missing recovery token');
  const session = await auth('verify', {token_hash:token, type:'recovery'});
  assert.ok(session.access_token && session.user.email === email);
  const res = await fetch('http://auth:9999/user', {
    method:'PUT', redirect:'error', signal:AbortSignal.timeout(10000),
    headers:{Authorization:'Bearer '+session.access_token, 'Content-Type':'application/json'},
    body:JSON.stringify({password:'renewed'+process.env.LAB_PASS})
  });
  assert.ok(res.ok, 'Recovery HTTP '+res.status);
  console.log('Local recovery link and password change passed');
} finally {
  smtp.close();
}
