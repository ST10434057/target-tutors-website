import test from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../src/http/server.js';
import {MemoryStore} from '../src/store/memory.js';
import {passwordHash} from '../src/security/crypto.js';
import {createSessionRecord,SESSION_COOKIE_NAME} from '../src/security/session-service.js';

async function withApp(fn){
  const store=new MemoryStore();
  const env={NODE_ENV:'test',APP_BASE_URL:'http://127.0.0.1',DB_DRIVER:'file',PROTECTED_DOCUMENT_ROOT:'/tmp/tt-dual-role-docs'};
  const {server}=await createApp({env,store,mfaSender:async()=>{}});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base=`http://127.0.0.1:${server.address().port}`;
  try{await fn({store,base});}finally{await new Promise(r=>server.close(r));}
}
async function session(store,user){const x=createSessionRecord({userId:user.id,role:user.role,now:Date.now(),trusted:true});if(user.role==='hq')x.record.mfaVerifiedAt=Date.now();await store.saveSession(x.record);return{cookie:`${SESSION_COOKIE_NAME}=${x.token}`,csrf:x.csrf};}
async function call(base,s,path,{method='GET',body}={}){const headers={cookie:s.cookie};if(method!=='GET'&&method!=='HEAD')headers['x-csrf-token']=s.csrf;if(body!==undefined)headers['content-type']='application/json';const r=await fetch(base+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});const data=await r.json().catch(()=>({}));return{r,data};}

test('HQ owner can also tutor only her assigned learners while retaining HQ access',async()=>withApp(async({store,base})=>{
  const hq=await store.createUser({id:'hq-owner',role:'hq',email:'owner@example.test',passwordHash:passwordHash('VeryStrongPass!123'),status:'active',isTutor:true,displayName:'Owner Tutor'});
  const parent=await store.createUser({id:'p1',role:'parent',email:'p1@example.test',passwordHash:passwordHash('VeryStrongPass!123'),status:'active'});
  const tutor=await store.createUser({id:'t1',role:'tutor',email:'t1@example.test',passwordHash:passwordHash('VeryStrongPass!123'),status:'active'});
  const l1=await store.createLearner({id:'l-owner',parentUserId:parent.id,firstName:'Owner',lastName:'Learner',grade:'8'});
  const l2=await store.createLearner({id:'l-other',parentUserId:parent.id,firstName:'Other',lastName:'Learner',grade:'9'});
  await store.createAssignment({id:'a-owner',tutorUserId:hq.id,learnerId:l1.id,subject:'Mathematics'});
  await store.createAssignment({id:'a-other',tutorUserId:tutor.id,learnerId:l2.id,subject:'Mathematics'});
  const hs=await session(store,hq);

  let x=await call(base,hs,'/api/session');assert.equal(x.r.status,200);assert.equal(x.data.role,'hq');assert.equal(x.data.tutorCapable,true);assert.deepEqual(x.data.roles,['hq','tutor']);
  x=await call(base,hs,'/api/hq/my-tutoring');assert.equal(x.r.status,200);assert.deepEqual(x.data.workspace.learners.map(l=>l.id),['l-owner']);assert.deepEqual(x.data.workspace.availableLearners.map(l=>l.id),['l-other']);

  x=await call(base,hs,'/api/hq/my-tutoring/lessons',{method:'POST',body:{learnerId:l1.id,subject:'Mathematics',startAt:'2026-09-14T10:00:00Z',endAt:'2026-09-14T11:00:00Z'}});assert.equal(x.r.status,201);assert.equal(x.data.lesson.tutorUserId,hq.id);
  x=await call(base,hs,'/api/hq/my-tutoring/lessons',{method:'POST',body:{learnerId:l2.id,subject:'Mathematics',startAt:'2026-09-15T10:00:00Z',endAt:'2026-09-15T11:00:00Z'}});assert.equal(x.r.status,404);
  x=await call(base,hs,'/api/hq/my-tutoring/assessments',{method:'POST',body:{learnerId:l1.id,subject:'Mathematics',title:'Algebra check',percentage:84,notes:'Good progress'}});assert.equal(x.r.status,201);assert.equal(x.data.assessment.tutorUserId,hq.id);
  x=await call(base,hs,'/api/hq/my-tutoring/reports',{method:'POST',body:{learnerId:l1.id,periodStart:'2026-09-01',periodEnd:'2026-09-30',summary:'Steady progress'}});assert.equal(x.r.status,201);assert.equal(x.data.report.tutorUserId,hq.id);

  x=await call(base,hs,'/api/hq/assignments',{method:'POST',body:{tutorUserId:parent.id,learnerId:l2.id,subject:'English'}});assert.equal(x.r.status,422);assert.equal(x.data.error,'invalid_tutor');
  x=await call(base,hs,'/api/hq/my-tutoring/assign-self',{method:'POST',body:{learnerId:l2.id,subject:'English'}});assert.equal(x.r.status,201);assert.equal(x.data.assignment.tutorUserId,hq.id);
  x=await call(base,hs,'/api/hq/my-tutoring');assert.deepEqual(new Set(x.data.workspace.learners.map(l=>l.id)),new Set(['l-owner','l-other']));
}));
