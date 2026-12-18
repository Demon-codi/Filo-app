import {createHmac} from 'node:crypto';

// RFC 6238 for the newly enrolled local test factor only.
export function totp(secret) {
  const bits = Array.from(secret.replace(/=+$/,''), c => {
    const n = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c);
    if(n<0)throw Error('Invalid lab factor');
    return n.toString(2).padStart(5,'0');
  }).join('');
  const key = Buffer.from(bits.match(/.{8}/g).map(byte=>parseInt(byte,2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
  const hash = createHmac('sha1',key).update(counter).digest();
  const number = hash.readUInt32BE(hash[19] & 15) & 0x7fffffff;
  return String(number % 1000000).padStart(6,'0');
}
