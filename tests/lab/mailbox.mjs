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
