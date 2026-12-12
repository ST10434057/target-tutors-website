import {signAgreement} from '../src/agreements/service.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {canonicalPayFastString,signPayFast,verifyPayFastSignature,validateItnCore} from '../src/payments/payfast.js';
import {PayFastSourceVerifier} from '../src/payments/payfast-source.js';
import {createSessionRecord,validateSessionRecord,sessionCookie,csrfCookie} from '../src/security/session-service.js';
import {parseCookies,securityHeaders,isSameOrigin,timingSafeTextEqual} from '../src/security/http.js';
import {SlidingWindowLimiter} from '../src/security/rate-limit.js';

// Regression: alphabetically reordering PayFast fields must not silently validate.
test('PayFast checkout/ITN canonicalisation preserves submitted field order',()=>{
  const fields={merchant_id:'10000100',m_payment_id:'INV-7',amount:'350.00',item_name:'Package'};
  const s=canonicalPayFastString(fields,'pass');
  assert.equal(s,'merchant_id=10000100&m_payment_id=INV-7&amount=350.00&item_name=Package&passphrase=pass');
  const sig=signPayFast(fields,'pass');
  assert(verifyPayFastSignature({...fields,signature:sig},'pass'));
  const reordered={amount:'350.00',merchant_id:'10000100',m_payment_id:'INV-7',item_name:'Package',signature:sig};
  assert.equal(verifyPayFastSignature(reordered,'pass'),false);
});

test('PayFast ITN core requires signature, merchant, COMPLETE and exact amount and detects replay',()=>{
  const body={merchant_id:'10000100',m_payment_id:'INV-8',pf_payment_id:'PF-8',payment_status:'COMPLETE',amount_gross:'350.00'};
  const signed={...body,signature:signPayFast(body,'pp')};
  assert.deepEqual(validateItnCore(signed,{passphrase:'pp',merchantId:'10000100',expectedAmount:350,knownPaymentIds:new Set()}),{ok:true,duplicate:false,key:'payfast:PF-8'});
  assert.equal(validateItnCore({...signed,amount_gross:'1.00'},{passphrase:'pp',merchantId:'10000100',expectedAmount:350}).reason,'invalid_signature');
  assert.equal(validateItnCore({...signed,payment_status:'FAILED',signature:signPayFast({...body,payment_status:'FAILED'},'pp')},{passphrase:'pp',merchantId:'10000100',expectedAmount:350}).reason,'not_complete');
  assert.equal(validateItnCore(signed,{passphrase:'pp',merchantId:'WRONG',expectedAmount:350}).reason,'merchant_mismatch');
  assert.equal(validateItnCore(signed,{passphrase:'pp',merchantId:'10000100',expectedAmount:350,knownPaymentIds:new Set(['payfast:PF-8'])}).duplicate,true);
});

test('PayFast source verifier trusts only resolved official host addresses',async()=>{
  const resolver={resolve4:async host=>host==='www.payfast.co.za'?['197.97.145.144']:[],resolve6:async()=>[]};
  const v=new PayFastSourceVerifier({resolver,ttlMs:1000});
  assert.equal(await v.isTrusted('197.97.145.144',1),true);
  assert.equal(await v.isTrusted('8.8.8.8',1),false);
  assert.equal(await v.isTrusted('not-an-ip',1),false);
});

test('sessions use opaque tokens, secure cookies and CSRF binding',()=>{
  const now=1000000;const {token,csrf,record}=createSessionRecord({userId:'p1',role:'parent',now,trusted:true});
  assert(!JSON.stringify(record).includes(token));
  assert(validateSessionRecord(record,{token,now,csrf,requireCsrf:true}).valid);
  assert.equal(validateSessionRecord(record,{token,now,csrf:'wrong',requireCsrf:true}).reason,'csrf');
  assert.match(sessionCookie(token,'parent',{secure:true}),/HttpOnly/);assert.match(sessionCookie(token,'parent',{secure:true}),/Secure/);assert.match(sessionCookie(token,'parent',{secure:true}),/SameSite=Lax/);
  assert(!csrfCookie(csrf,'parent',{secure:true}).includes('HttpOnly'));
});

test('security headers block framing/object embedding and enforce HSTS in production',()=>{
  const h=securityHeaders({production:true});assert.equal(h['x-frame-options'],'DENY');assert.match(h['content-security-policy'],/frame-ancestors 'none'/);assert.match(h['content-security-policy'],/object-src 'none'/);assert(h['strict-transport-security']);
});

test('origin checks reject attacker origins',()=>{
  assert.equal(isSameOrigin({headers:{origin:'https://targettutors.co.za'}},'https://targettutors.co.za'),true);
  assert.equal(isSameOrigin({headers:{origin:'https://evil.example'}},'https://targettutors.co.za'),false);
});

test('cookie parser does not prototype-pollute and safe equality handles length mismatch',()=>{
  const c=parseCookies('a=1; __proto__=polluted');assert.equal(c.a,'1');assert.equal({}.polluted,undefined);assert.equal(timingSafeTextEqual('abc','abcd'),false);
});

test('rate limiter blocks brute force after limit and recovers after window',()=>{
  const r=new SlidingWindowLimiter({windowMs:1000,max:2});assert(r.hit('x',0).allowed);assert(r.hit('x',1).allowed);assert.equal(r.hit('x',2).allowed,false);assert(r.hit('x',2000).allowed);
});

test('trusted family sessions persist longer than untrusted sessions while HQ trust flag is ignored',()=>{
  const now=10;
  const a=createSessionRecord({userId:'p1',role:'parent',now,trusted:false}).record;
  const b=createSessionRecord({userId:'p1',role:'parent',now,trusted:true}).record;
  const h=createSessionRecord({userId:'h1',role:'hq',now,trusted:true}).record;
  assert(b.absoluteExpiresAt>a.absoluteExpiresAt);
  assert.equal(h.trusted,false);
});

import {encryptField,decryptField,lookupHash} from '../src/security/field-crypto.js';
import {storeProtectedDocument,readProtectedDocument} from '../src/documents/storage.js';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

test('field encryption is randomized, authenticated and searchable only through keyed hash',()=>{
  const key='this-is-a-long-test-master-key-at-least-32';const a=encryptField({name:'Child One'},key),b=encryptField({name:'Child One'},key);assert.notDeepEqual(a,b);assert.deepEqual(decryptField(a,key),{name:'Child One'});const tampered=Buffer.from(a);tampered[tampered.length-1]^=1;assert.throws(()=>decryptField(tampered,key));assert.equal(lookupHash(' Parent@Example.com ',key),lookupHash('parent@example.com',key));
});

test('protected document storage rejects extension spoofing and traversal and stores outside public name',async()=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'tt-docs-'));try{const pdf=Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n');const meta=await storeProtectedDocument({buffer:pdf,originalName:'../../report.pdf',mimeType:'application/pdf',root});assert(!meta.storageKey.includes('report'));assert(!meta.originalName.includes('/'));assert.deepEqual(await readProtectedDocument({root,storageKey:meta.storageKey}),pdf);await assert.rejects(()=>storeProtectedDocument({buffer:Buffer.from('<script>'),originalName:'evil.pdf',mimeType:'application/pdf',root}),e=>e.status===415);await assert.rejects(()=>readProtectedDocument({root,storageKey:'../../etc/passwd'}));}finally{await fs.rm(root,{recursive:true,force:true});}
});

import {confirmPayFastServer} from '../src/payments/payfast-confirm.js';
import {requestIp} from '../src/security/http.js';

test('PayFast server confirmation requires explicit VALID response and no redirects',async()=>{
  const fields={merchant_id:'1',m_payment_id:'x',amount_gross:'5.00'};
  const ok=await confirmPayFastServer(fields,{fetchImpl:async(_u,o)=>({ok:true,text:async()=>o.redirect==='error'?'VALID':'BAD'})});assert.equal(ok,true);
  assert.equal(await confirmPayFastServer(fields,{fetchImpl:async()=>({ok:true,text:async()=>'INVALID'})}),false);
  assert.equal(await confirmPayFastServer(fields,{fetchImpl:async()=>{throw new Error('network')}}),false);
});

test('forwarded client IP is ignored unless immediate proxy is explicitly trusted',()=>{
  const req={socket:{remoteAddress:'203.0.113.5'},headers:{'x-forwarded-for':'197.97.145.144'}};assert.equal(requestIp(req,{trustedProxyIps:['127.0.0.1']}),'203.0.113.5');
  const proxied={socket:{remoteAddress:'127.0.0.1'},headers:{'x-forwarded-for':'197.97.145.144, 127.0.0.1'}};assert.equal(requestIp(proxied,{trustedProxyIps:['127.0.0.1']}),'197.97.145.144');
});

test('HQ cannot sign a client agreement on the client behalf',()=>{const a={id:'ag-client',ownerUserId:'p1',version:'v1'};assert.throws(()=>signAgreement(a,{role:'hq',userId:'hq1'},{typedName:'HQ',consent:true}),e=>e.status===404);});
