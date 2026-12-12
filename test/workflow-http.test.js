import test from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../src/http/server.js';
import {MemoryStore} from '../src/store/memory.js';
import {passwordHash} from '../src/security/crypto.js';
import {createSessionRecord,SESSION_COOKIE_NAME} from '../src/security/session-service.js';

async function withApp(fn){const store=new MemoryStore();const env={NODE_ENV:'test',APP_BASE_URL:'http://127.0.0.1',PROTECTED_DOCUMENT_ROOT:'/tmp/tt-workflow-docs',PAYFAST_MERCHANT_ID:'test',PAYFAST_MERCHANT_KEY:'test'};const {server}=await createApp({env,store});await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;try{await fn({store,base});}finally{await new Promise(r=>server.close(r));}}
async function session(store,user,{mfa=true}={}){const x=createSessionRecord({userId:user.id,role:user.role,now:Date.now(),trusted:true});if(user.role==='hq'&&mfa)x.record.mfaVerifiedAt=Date.now();await store.saveSession(x.record);return{cookie:`${SESSION_COOKIE_NAME}=${x.token}`,csrf:x.csrf};}
async function call(base,s,path,{method='GET',body,headers={}}={}){const h={cookie:s.cookie,...headers};if(method!=='GET'&&method!=='HEAD')h['x-csrf-token']=s.csrf;if(body!==undefined)h['content-type']='application/json';const r=await fetch(base+path,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body)});const ct=r.headers.get('content-type')||'';return{r,data:ct.includes('json')?await r.json():Buffer.from(await r.arrayBuffer())};}

test('full role workflow enforces ownership and financial idempotency over HTTP',async()=>withApp(async({store,base})=>{
  const hq=await store.createUser({id:'hq1',role:'hq',email:'hq@example.test',passwordHash:passwordHash('VeryStrongPass!123'),status:'active'});
  const p1=await store.createUser({id:'p1',role:'parent',email:'p1@example.test',passwordHash:passwordHash('VeryStrongPass!123'),status:'active'});
  const p2=await store.createUser({id:'p2',role:'parent',email:'p2@example.test',passwordHash:passwordHash('VeryStrongPass!123'),status:'active'});
  const tutor=await store.createUser({id:'t1',role:'tutor',email:'t1@example.test',passwordHash:passwordHash('VeryStrongPass!123'),status:'active'});
  const hs=await session(store,hq),ps=await session(store,p1),p2s=await session(store,p2),ts=await session(store,tutor);
  let x=await call(base,hs,'/api/hq/learners',{method:'POST',body:{parentUserId:'p1',firstName:'Learner',lastName:'One',grade:'7'}});assert.equal(x.r.status,201);const learner=x.data.learner;
  x=await call(base,hs,'/api/hq/assignments',{method:'POST',body:{tutorUserId:'t1',learnerId:learner.id,subject:'Mathematics'}});assert.equal(x.r.status,201);
  x=await call(base,hs,'/api/hq/packages',{method:'POST',body:{code:'TEN',name:'10 hour package',hours:10,price:350}});assert.equal(x.r.status,201);const pack=x.data.package;
  x=await call(base,hs,'/api/hq/payments/manual',{method:'POST',body:{parentUserId:'p1',packageId:pack.id,provider:'eft',reference:'EFT-001'}});assert.equal(x.r.status,201);
  x=await call(base,hs,'/api/hq/payments/manual',{method:'POST',body:{parentUserId:'p1',packageId:pack.id,provider:'eft',reference:'EFT-001'}});assert.equal(x.r.status,200);assert.equal(x.data.duplicate,true);
  x=await call(base,ps,'/api/hours');assert.equal(x.data.balance,10);
  x=await call(base,hs,'/api/lessons',{method:'POST',body:{learnerId:learner.id,tutorUserId:'t1',subject:'Mathematics',startAt:'2026-09-11T10:00:00Z',endAt:'2026-09-11T11:00:00Z'}});assert.equal(x.r.status,201);const lesson=x.data.lesson;
  x=await call(base,ts,`/api/lessons/${lesson.id}/attendance`,{method:'POST',body:{attendance:'present',notes:'Strong session',effort:4,understanding:5}});assert.equal(x.r.status,200);
  x=await call(base,ps,'/api/hours');assert.equal(x.data.balance,9);
  x=await call(base,hs,'/api/hq/highlights',{method:'POST',body:{clientUserId:'p1',page:'/progress',comment:'Please clarify the progress chart.'}});assert.equal(x.r.status,201);const hid=x.data.highlight.id;
  x=await call(base,p2s,`/api/highlights/${hid}/remake`,{method:'POST',body:{reason:'I should not be able to access this client item.'}});assert.equal(x.r.status,404);
  x=await call(base,hs,`/api/hq/highlights/${hid}/complete`,{method:'POST',body:{}});assert.equal(x.r.status,200);
  x=await call(base,ps,`/api/highlights/${hid}/remake`,{method:'POST',body:{reason:'The chart still does not clearly show the learner trend.'}});assert.equal(x.r.status,200);
  x=await call(base,hs,`/api/hq/highlights/${hid}/remake-decision`,{method:'POST',body:{approved:true}});assert.equal(x.data.highlight.remake.noCharge,true);
  x=await call(base,ts,'/api/assessments',{method:'POST',body:{learnerId:learner.id,subject:'Mathematics',title:'Fractions',percentage:86,assessedAt:'2026-09-11T11:00:00Z'}});assert.equal(x.r.status,201);
  x=await call(base,ts,'/api/reports',{method:'POST',body:{learnerId:learner.id,periodStart:'2026-09-01',periodEnd:'2026-09-30',summary:'Good progress'}});assert.equal(x.r.status,201);const report=x.data.report;
  x=await call(base,ps,'/api/reports');assert.equal(x.data.reports.length,0);
  x=await call(base,ts,`/api/reports/${report.id}/submit`,{method:'POST',body:{}});assert.equal(x.r.status,200);
  x=await call(base,hs,`/api/hq/reports/${report.id}/decision`,{method:'POST',body:{approved:true}});assert.equal(x.r.status,200);
  x=await call(base,ps,'/api/reports');assert.equal(x.data.reports.length,1);
  x=await call(base,hs,'/api/hq/agreements',{method:'POST',body:{ownerUserId:'p1',version:'2026-09',documentSha256:'a'.repeat(64)}});assert.equal(x.r.status,201);const ag=x.data.agreement;
  x=await call(base,hs,`/api/agreements/${ag.id}/sign`,{method:'POST',body:{typedName:'HQ',consent:true}});assert.equal(x.r.status,404);
  x=await call(base,ps,`/api/agreements/${ag.id}/sign`,{method:'POST',body:{typedName:'Parent One',consent:true}});assert.equal(x.r.status,200);
  x=await call(base,p2s,'/api/learners');assert.equal(x.data.learners.length,0);
}));
