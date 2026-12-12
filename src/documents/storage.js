import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { randomToken, sha256 } from '../security/crypto.js';
import { safeDocumentName } from './policy.js';
const ALLOWED=new Map([
 ['application/pdf',b=>b.subarray(0,5).toString()==='%PDF-'],
 ['image/png',b=>b.length>=8&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))],
 ['image/jpeg',b=>b.length>=3&&b[0]===0xff&&b[1]===0xd8&&b[2]===0xff]
]);
export async function storeProtectedDocument({buffer,originalName,mimeType,root,maxBytes=8*1024*1024}){
  if(!Buffer.isBuffer(buffer))throw Object.assign(new Error('invalid_file'),{status:422});
  if(buffer.length<1||buffer.length>maxBytes)throw Object.assign(new Error('invalid_file_size'),{status:413});
  const valid=ALLOWED.get(mimeType);if(!valid||!valid(buffer))throw Object.assign(new Error('unsupported_file_type'),{status:415});
  const ext=mimeType==='application/pdf'?'.pdf':mimeType==='image/png'?'.png':'.jpg';
  const storageKey=`${randomToken(24)}${ext}`;await fs.mkdir(root,{recursive:true,mode:0o700});const target=path.join(root,storageKey);
  await fs.writeFile(target,buffer,{mode:0o600,flag:'wx'});
  return{storageKey,originalName:safeDocumentName(originalName),mimeType,sizeBytes:buffer.length,sha256:sha256(buffer.toString('base64'))};
}
export async function readProtectedDocument({root,storageKey}){
  if(!/^[A-Za-z0-9_-]{20,}\.(pdf|png|jpg)$/.test(String(storageKey)))throw Object.assign(new Error('invalid_storage_key'),{status:400});
  const full=path.resolve(root,storageKey),base=path.resolve(root)+path.sep;if(!full.startsWith(base))throw Object.assign(new Error('forbidden'),{status:403});return fs.readFile(full);
}
export async function removeProtectedDocument({root,storageKey}){const full=path.resolve(root,storageKey),base=path.resolve(root)+path.sep;if(!full.startsWith(base))throw Object.assign(new Error('forbidden'),{status:403});await fs.rm(full,{force:true});}
