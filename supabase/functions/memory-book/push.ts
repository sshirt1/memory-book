// Notifications about family dates (web push: RFC 8291 + RFC 8292), with this book's own keys and devices.
const enc = new TextEncoder();
const b64u = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const un64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const join = (...p: Uint8Array[]) => { const o = new Uint8Array(p.reduce((t, x) => t + x.length, 0)); let k = 0; for (const x of p) { o.set(x, k); k += x.length; } return o; };
const EC = { name: 'ECDSA', namedCurve: 'P-256' }, DH = { name: 'ECDH', namedCurve: 'P-256' };

async function vapid(endpoint: string, keys: any) {
  const part = (o: unknown) => b64u(enc.encode(JSON.stringify(o)));
  const head = part({ typ: 'JWT', alg: 'ES256' }) + '.' +
    part({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: 'https://sshirt1.github.io/memory-book/' });
  const key = await crypto.subtle.importKey('jwk', { ...keys.private_jwk, ext: true }, EC, false, ['sign']);
  return `vapid t=${head}.${b64u(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(head)))}, k=${keys.public_key}`;
}
async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, bytes: number) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8));
}
async function seal(sub: any, text: string) {
  const ua = un64(sub.p256dh);
  const local = await crypto.subtle.generateKey(DH, true, ['deriveBits']) as CryptoKeyPair;
  const as = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', ua, DH, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, local.privateKey, 256));
  const ikm = await hkdf(un64(sub.auth), shared, join(enc.encode('WebPush: info\0'), ua, as), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const iv = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aes, join(enc.encode(text), new Uint8Array([2]))));
  return join(salt, new Uint8Array([0, 0, 16, 0, as.length]), as, body);
}
// This book's own key pair, made the first time it's needed
export async function pushKeys(db: any) {
  const get = async () => { const r = await db.from('memory_push_key').select('public_key, private_jwk, due_secret').eq('id', 1).single(); if (r.error) throw r.error; return r.data; };
  const k = await get(); if (k.public_key) return k;
  const pair = await crypto.subtle.generateKey(EC, true, ['sign', 'verify']) as CryptoKeyPair;
  await db.from('memory_push_key').update({ public_key: b64u(await crypto.subtle.exportKey('raw', pair.publicKey)), private_jwk: await crypto.subtle.exportKey('jwk', pair.privateKey) }).eq('id', 1).is('public_key', null);
  return await get();
}
// Only the push services browsers really use, so nobody can make this server call other addresses
export const pushHost = (u: string) => { try { const x = new URL(u); return x.protocol === 'https:' && !x.port && /(^|\.)(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/.test(x.hostname); } catch { return false; } };
// Returns how many of these devices took it; forgets the ones that are gone
export async function send(db: any, subs: any[], payload: unknown) {
  if (!subs.length) return 0;
  const keys = await pushKeys(db);
  const done = await Promise.all(subs.map(async (s: any) => {
    try {
      const r = await fetch(s.endpoint, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(10000), body: await seal(s, JSON.stringify(payload)), headers: {
        Authorization: await vapid(s.endpoint, keys), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '43200', Urgency: 'normal' } });
      if (r.status === 404 || r.status === 410) await db.from('memory_devices').delete().eq('endpoint', s.endpoint);
      else if (!r.ok) console.warn('push refused', r.status);
      return r.ok;
    } catch (e) { console.warn('push failed', (e as Error).message); return false; }
  }));
  return done.filter(Boolean).length;
}
