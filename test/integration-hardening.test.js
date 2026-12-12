import test from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../src/http/server.js';
import {MemoryStore} from '../src/store/memory.js';
import {passwordHash} from '../src/security/crypto.js';
function cookies(headers){return (headers.getSetCookie?.()||[headers.get('set-cookie')||'']).map(x=>x.split(';')[0]).filter(Boolean).join('; ')}

test('production HQ login requires MFA and accepts a single valid code',async()=>{
  const store=new MemoryStore();await store.createUser({id:'hq-prod',role:'hq',email:'hq@example.test',passwordHash:passwordHash('CorrectHorseBattery!123'),status:'active'});let sentCode='';
  const env={NODE_ENV:'production',APP_BASE_URL:'https://targettutors.co.za'};const {server}=await createApp({env,store,mfaSender:async({code})=>{sentCode=code}});await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;
  try{
    let r=await fetch(base+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'hq@example.test',password:'CorrectHorseBattery!123'})});assert.equal(r.status,202);const b=await r.json();assert.equal(b.mfaRequired,true);assert.match(sentCode,/^\d{6}$/);const c=cookies(r.headers);const csrf=decodeURIComponent((c.match(/tt_csrf=([^;]+)/)||[])[1]||'');assert(csrf);
    r=await fetch(base+'/api/auth/mfa',{method:'POST',headers:{cookie:c,'content-type':'application/json','x-csrf-token':csrf},body:JSON.stringify({code:sentCode})});assert.equal(r.status,200);
    r=await fetch(base+'/api/auth/mfa',{method:'POST',headers:{cookie:c,'content-type':'application/json','x-csrf-token':csrf},body:JSON.stringify({code:sentCode})});assert.equal(r.status,401);
  }finally{await new Promise(r=>server.close(r));}
});

test('integrated server blocks public path traversal and malformed bodies',async()=>{
  const store=new MemoryStore();const env={NODE_ENV:'test',APP_BASE_URL:'http://127.0.0.1'};const {server}=await createApp({env,store});await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;
  try{
    let r=await fetch(base+'/assets/%2e%2e/%2e%2e/package.json');assert([403,404].includes(r.status));
    r=await fetch(base+'/api/contact',{method:'POST',headers:{'content-type':'application/json'},body:'{bad json'});assert.equal(r.status,400);
    r=await fetch(base+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'nobody@example.test',password:'wrong'})});assert.equal(r.status,401);assert.deepEqual(await r.json(),{error:'invalid_credentials'});
  }finally{await new Promise(r=>server.close(r));}
});
