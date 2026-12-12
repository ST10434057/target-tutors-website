import assert from 'node:assert/strict';
import {createApp} from '../src/http/server.js';
import {MemoryStore} from '../src/store/memory.js';
import {passwordHash} from '../src/security/crypto.js';

const store=new MemoryStore();
await store.createUser({id:'parent-1',role:'parent',email:'parent@example.test',passwordHash:passwordHash('VeryStrongPass!123'),status:'active'});
const env={NODE_ENV:'test',APP_BASE_URL:'http://127.0.0.1:0'};
const {server}=await createApp({env,store});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${server.address().port}`;
try{
  let r=await fetch(`${base}/health`);assert.equal(r.status,200);
  r=await fetch(`${base}/portal/`);assert.equal(r.status,200);assert.match(await r.text(),/Client Portal launching soon/);
  r=await fetch(`${base}/api/auth/login`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'parent@example.test',password:'VeryStrongPass!123'})});assert.equal(r.status,200);
  const setCookie=r.headers.get('set-cookie')||'';assert.match(setCookie,/tt_session=/);const body=await r.json();assert.equal(body.role,'parent');assert(body.csrfToken);
  const sessionPair=(setCookie.match(/tt_session=[^;]+/)||[])[0];
  r=await fetch(`${base}/api/dashboard`,{headers:{cookie:sessionPair}});assert.equal(r.status,200);
  r=await fetch(`${base}/api/auth/logout`,{method:'POST',headers:{cookie:sessionPair,'x-csrf-token':'wrong','origin':base}});assert.equal(r.status,403);
  r=await fetch(`${base}/api/auth/login`,{method:'POST',headers:{'content-type':'application/json','origin':'https://evil.example'},body:'{}'});assert.equal(r.status,403);
  console.log('SMOKE: PASS');
} finally {await new Promise(resolve=>server.close(resolve));}
