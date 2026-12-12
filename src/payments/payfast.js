import crypto from 'node:crypto';
const enc=v=>encodeURIComponent(String(v).trim()).replace(/%20/g,'+');

// For checkout/ITN signatures, preserve the submitted field order. PayFast warns that
// changing variable order can invalidate the signature. Pass an explicit order when
// constructing outbound checkout fields so the ordering is deterministic.
export function canonicalPayFastString(fields,passphrase='',{order}={}){
  const keys=(order || Object.keys(fields)).filter(k=>k!=='signature'&&fields[k]!==''&&fields[k]!=null);
  const seen=new Set();
  const base=keys.filter(k=>!seen.has(k)&&seen.add(k)).map(k=>`${k}=${enc(fields[k])}`).join('&');
  return passphrase?`${base}&passphrase=${enc(passphrase)}`:base;
}
export const signPayFast=(f,p='',opts={})=>crypto.createHash('md5').update(canonicalPayFastString(f,p,opts)).digest('hex');
export function verifyPayFastSignature(fields,passphrase='',opts={}){const got=String(fields.signature||'').toLowerCase(),expected=signPayFast(fields,passphrase,opts);const a=Buffer.from(got),b=Buffer.from(expected);return a.length===b.length&&crypto.timingSafeEqual(a,b);}
export const validateAmount=(a,b)=>Number.isFinite(Number(a))&&Number.isFinite(Number(b))&&Math.abs(Number(a)-Number(b))<0.01;
export function idempotencyKey({pf_payment_id,m_payment_id}){const id=pf_payment_id||m_payment_id;if(!id)throw new Error('missing_payment_reference');return`payfast:${id}`;}
export function validateItnCore(fields,{passphrase,expectedAmount,merchantId,knownPaymentIds=new Set()}={}){
  if(!verifyPayFastSignature(fields,passphrase))return{ok:false,reason:'invalid_signature'};
  if(merchantId&&String(fields.merchant_id)!==String(merchantId))return{ok:false,reason:'merchant_mismatch'};
  if(String(fields.payment_status||'').toUpperCase()!=='COMPLETE')return{ok:false,reason:'not_complete'};
  if(!validateAmount(fields.amount_gross??fields.amount,expectedAmount))return{ok:false,reason:'amount_mismatch'};
  const key=idempotencyKey(fields); if(knownPaymentIds.has(key))return{ok:true,duplicate:true,key};
  return{ok:true,duplicate:false,key};
}
