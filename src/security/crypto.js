import crypto from 'node:crypto';
export const randomToken=(bytes=32)=>crypto.randomBytes(bytes).toString('base64url');
export const sha256=v=>crypto.createHash('sha256').update(String(v)).digest('hex');
export function passwordHash(password){if(typeof password!=='string'||password.length<12)throw new Error('password_too_short');const salt=crypto.randomBytes(16);const derived=crypto.scryptSync(password,salt,64,{N:16384,r:8,p:1});return `scrypt$16384$8$1$${salt.toString('base64url')}$${derived.toString('base64url')}`;}
export function passwordVerify(password,encoded){try{const [scheme,N,r,p,saltB64,hashB64]=String(encoded).split('$');if(scheme!=='scrypt')return false;const expected=Buffer.from(hashB64,'base64url');const actual=crypto.scryptSync(password,Buffer.from(saltB64,'base64url'),expected.length,{N:+N,r:+r,p:+p});return crypto.timingSafeEqual(actual,expected);}catch{return false;}}
