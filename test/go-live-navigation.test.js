import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createWebsiteApp } from '../src/http/website-server.js';
import { MemoryStore } from '../src/store/memory.js';

async function withWebsite(fn){
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'tt-live-'));
  const {server,store}=await createWebsiteApp({
    env:{NODE_ENV:'development',APP_BASE_URL:'http://127.0.0.1:3000',SESSION_SECRET:'s'.repeat(40),PORTAL_ENCRYPTION_KEY:'e'.repeat(40),PROTECTED_DOCUMENT_ROOT:dir},
    store:new MemoryStore()
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base=`http://127.0.0.1:${server.address().port}`;
  try{await fn({base,store});}finally{await new Promise(r=>server.close(r));await fs.rm(dir,{recursive:true,force:true});}
}

function localRefs(html,attr){
  const re=new RegExp(`${attr}=["']([^"']+)["']`,'gi'),out=[];
  for(const m of html.matchAll(re)){
    const ref=m[1];
    if(ref.startsWith('/')&&!ref.startsWith('//'))out.push(ref);
  }
  return out;
}

test('all public website navigation links and static assets resolve',()=>withWebsite(async({base})=>{
  const siteDir=new URL('../public/site/',import.meta.url);
  const pages=(await fs.readdir(siteDir)).filter(x=>x.endsWith('.html')&&x!=='portal-coming-soon.html');
  const hrefs=new Set(['/','/portal/']);
  const assets=new Set();
  for(const name of pages){
    const html=await fs.readFile(new URL(name,siteDir),'utf8');
    for(const ref of localRefs(html,'href')){
      if(ref.startsWith('/assets/') || /\.(?:png|ico|webmanifest)$/i.test(ref)) assets.add(ref);
      else if(!ref.startsWith('/api/')) hrefs.add(ref);
    }
    for(const ref of localRefs(html,'src')) assets.add(ref);
  }
  for(const ref of [...hrefs].sort()){
    const r=await fetch(base+ref);
    assert.equal(r.status,200,`navigation target failed: ${ref}`);
    assert.match(r.headers.get('content-type')||'',/text\/html/i,`navigation target is not HTML: ${ref}`);
  }
  for(const ref of [...assets].sort()){
    const r=await fetch(base+ref);
    assert.equal(r.status,200,`asset failed: ${ref}`);
  }
}));

test('Home compatibility route redirects /index.html to the real root',()=>withWebsite(async({base})=>{
  const r=await fetch(base+'/index.html',{redirect:'manual'});
  assert.equal(r.status,308);
  assert.equal(r.headers.get('location'),'/');
  const home=await fetch(base+'/');
  assert.equal(home.status,200);
  assert.match(await home.text(),/Aiming for success!/i);
}));

test('extensionless page aliases remain safe and usable',()=>withWebsite(async({base})=>{
  for(const name of ['about','tutors','how-it-works','packages','student-application','become-a-tutor','resources','contact','agreement']){
    const r=await fetch(`${base}/${name}`,{redirect:'manual'});
    assert.equal(r.status,308,`alias failed: ${name}`);
    assert.equal(r.headers.get('location'),`/${name}.html`);
  }
}));

test('website returns a branded HTML 404 instead of raw JSON for browser routes',()=>withWebsite(async({base})=>{
  const r=await fetch(base+'/this-page-does-not-exist');
  assert.equal(r.status,404);
  assert.match(r.headers.get('content-type')||'',/text\/html/i);
  const html=await r.text();
  assert.match(html,/Page not found/i);
  assert.match(html,/Return to Home/i);
}));

test('public contact, student and tutor forms accept valid submissions and reject incomplete required data',()=>withWebsite(async({base,store})=>{
  const post=(route,body)=>fetch(base+route,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});

  let r=await post('/api/contact',{name:'Test Parent',email:'parent@example.test',contact_no:'0712345678',enquiry:'Please contact me.'});
  assert.equal(r.status,201);
  r=await post('/api/contact',{name:'',email:'not-an-email',enquiry:''});
  assert.equal(r.status,422);

  r=await post('/api/student-application',{student_name:'Alex',student_surname:'Learner',parent_name:'Jamie',parent_surname:'Parent',parent_email:'jamie@example.test',parent_cell:'0712345678',package_required:'4 Hours'});
  assert.equal(r.status,201);
  r=await post('/api/student-application',{parent_email:'jamie@example.test'});
  assert.equal(r.status,422);

  r=await post('/api/tutor-application',{full_name:'Taylor Tutor',email:'taylor@example.test',cell_no:'0723456789'});
  assert.equal(r.status,201);
  r=await post('/api/tutor-application',{full_name:'Taylor Tutor',email:'bad',cell_no:''});
  assert.equal(r.status,422);

  assert.equal(store.contacts.length,1);
  assert.equal(store.applications.length,2);
}));

test('go-live responses carry baseline security headers and reject malformed paths',()=>withWebsite(async({base})=>{
  let r=await fetch(base+'/');
  assert.equal(r.headers.get('x-content-type-options'),'nosniff');
  assert.equal(r.headers.get('x-frame-options'),'DENY');
  assert.match(r.headers.get('content-security-policy')||'',/default-src 'self'/);
  assert.match(r.headers.get('permissions-policy')||'',/camera=\(\)/);

  r=await fetch(base+'/%E0%A4%A');
  assert.equal(r.status,400);
  assert.deepEqual(await r.json(),{error:'invalid_path'});
}));
