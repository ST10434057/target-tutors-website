import crypto from 'node:crypto';
const VERSION=1;
function derive(master){if(!master||String(master).length<32)throw new Error('encryption_key_too_short');return crypto.createHash('sha256').update(String(master)).digest();}
export function encryptField(value,master){const key=derive(master);const iv=crypto.randomBytes(12);const cipher=crypto.createCipheriv('aes-256-gcm',key,iv);const plain=Buffer.from(JSON.stringify(value),'utf8');const ct=Buffer.concat([cipher.update(plain),cipher.final()]);const tag=cipher.getAuthTag();return Buffer.concat([Buffer.from([VERSION]),iv,tag,ct]);}
export function decryptField(blob,master){const b=Buffer.from(blob);if(b.length<30||b[0]!==VERSION)throw new Error('invalid_encrypted_field');const key=derive(master),iv=b.subarray(1,13),tag=b.subarray(13,29),ct=b.subarray(29);const decipher=crypto.createDecipheriv('aes-256-gcm',key,iv);decipher.setAuthTag(tag);const plain=Buffer.concat([decipher.update(ct),decipher.final()]);return JSON.parse(plain.toString('utf8'));}
export const lookupHash=(value,master)=>crypto.createHmac('sha256',derive(master)).update(String(value).trim().toLowerCase()).digest('hex');
