import test from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../src/http/server.js';
import {MemoryStore} from '../src/store/memory.js';

test('integrated public website and portal are served without demo credentials',async()=>{
  const store=new MemoryStore();const env={NODE_ENV:'test',APP_BASE_URL:'http://127.0.0.1'};const {server}=await createApp({env,store});await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;
  try{
    let r=await fetch(base+'/');assert.equal(r.status,200);const home=await r.text();assert.match(home,/Aiming for success/i);assert.match(home,/Client Portal/i);
    r=await fetch(base+'/portal/');assert.equal(r.status,200);const portal=await r.text();assert.match(portal,/Portal access/i);assert.doesNotMatch(portal,/Password<\/span><strong>1234/i);
    r=await fetch(base+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'admin',password:'1234'})});assert.equal(r.status,401);
  }finally{await new Promise(r=>server.close(r));}
});

test('public site submissions are allow-listed',async()=>{
  const store=new MemoryStore();const env={NODE_ENV:'test',APP_BASE_URL:'http://127.0.0.1'};const {server}=await createApp({env,store});await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;
  try{
    let r=await fetch(base+'/api/contact',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name:'Prospective Parent',email:'parent@example.test',enquiry:'Please send more information.',role:'hq',password:'should-not-store'})});assert.equal(r.status,201);assert.equal(store.contacts.length,1);assert.equal('role' in store.contacts[0],false);assert.equal('password' in store.contacts[0],false);
    r=await fetch(base+'/api/tutor-application',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'tutor@example.test',full_name:'Demo Tutor',subjects:['Mathematics'],identity_number:'sensitive-test',role:'hq'})});assert.equal(r.status,201);assert.equal(store.applications.length,1);assert.equal('role' in store.applications[0].payload,false);assert.equal('identity_number' in store.applications[0].payload,false);
  }finally{await new Promise(r=>server.close(r));}
});
