import test from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../src/http/server.js';
import {MemoryStore} from '../src/store/memory.js';
import {passwordHash} from '../src/security/crypto.js';
import {createSessionRecord,SESSION_COOKIE_NAME} from '../src/security/session-service.js';
import {generateAvailabilitySlots,validateWeeklyRule} from '../src/scheduling/availability.js';

async function withApp(fn){const store=new MemoryStore();const env={NODE_ENV:'test',APP_BASE_URL:'http://127.0.0.1',DB_DRIVER:'file',BUSINESS_TIMEZONE_OFFSET_MINUTES:'120',PROTECTED_DOCUMENT_ROOT:'/tmp/tt-calendar-docs'};const {server}=await createApp({env,store,mfaSender:async()=>{}});await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;try{await fn({store,base});}finally{await new Promise(r=>server.close(r));}}
async function session(store,user){const x=createSessionRecord({userId:user.id,role:user.role,now:Date.now(),trusted:true});if(user.role==='hq')x.record.mfaVerifiedAt=Date.now();await store.saveSession(x.record);return{cookie:`${SESSION_COOKIE_NAME}=${x.token}`,csrf:x.csrf};}
async function call(base,s,path,{method='GET',body}={}){const headers={cookie:s.cookie};if(method!=='GET'&&method!=='HEAD')headers['x-csrf-token']=s.csrf;if(body!==undefined)headers['content-type']='application/json';const r=await fetch(base+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});const data=await r.json().catch(()=>({}));return{r,data};}

test('availability slot engine marks booked and blocked windows without leaking details',()=>{
  const rules=[{dayOfWeek:1,startTime:'14:00',endTime:'18:00',slotMinutes:60,active:true}];
  const lessons=[{startAt:'2026-09-14T13:00:00.000Z',endAt:'2026-09-14T14:00:00.000Z',status:'scheduled',learnerId:'secret-child'}];
  const blocks=[{startAt:'2026-09-14T15:00:00.000Z',endAt:'2026-09-14T16:00:00.000Z',reason:'private reason'}];
  const slots=generateAvailabilitySlots({rules,lessons,blocks,from:'2026-09-14T10:00:00.000Z',to:'2026-09-14T17:00:00.000Z',durationMinutes:60,offsetMinutes:120});
  assert.equal(slots.find(x=>x.startAt==='2026-09-14T13:00:00.000Z').status,'busy');
  assert.equal(slots.find(x=>x.startAt==='2026-09-14T15:00:00.000Z').busyReason,'blocked');
  assert.throws(()=>validateWeeklyRule({dayOfWeek:1,startTime:'18:00',endTime:'14:00'}),/invalid_availability_window/);
});

test('parent request is privacy-safe, held pending, and appears on calendars only after HQ approval',async()=>withApp(async({store,base})=>{
  const hq=await store.createUser({id:'hq1',role:'hq',email:'hq@example.test',passwordHash:passwordHash('StrongPass!123'),status:'active'});
  const p1=await store.createUser({id:'p1',role:'parent',email:'p1@example.test',passwordHash:passwordHash('StrongPass!123'),status:'active'});
  const p2=await store.createUser({id:'p2',role:'parent',email:'p2@example.test',passwordHash:passwordHash('StrongPass!123'),status:'active'});
  const tutor=await store.createUser({id:'t1',role:'tutor',email:'tutor@example.test',passwordHash:passwordHash('StrongPass!123'),status:'active',displayName:'Tutor One'});
  const student=await store.createUser({id:'s1',role:'student',email:'student@example.test',passwordHash:passwordHash('StrongPass!123'),status:'active'});
  const l1=await store.createLearner({id:'l1',parentUserId:p1.id,studentUserId:student.id,firstName:'Alice',lastName:'One',grade:'9'});
  const l2=await store.createLearner({id:'l2',parentUserId:p2.id,firstName:'Private',lastName:'Learner',grade:'10'});
  await store.createAssignment({id:'a1',tutorUserId:tutor.id,learnerId:l1.id,subject:'Mathematics'});
  await store.createAssignment({id:'a2',tutorUserId:tutor.id,learnerId:l2.id,subject:'Mathematics'});
  await store.saveAvailabilityRule({id:'r1',tutorUserId:tutor.id,dayOfWeek:1,startTime:'14:00',endTime:'18:00',slotMinutes:60});
  await store.createLesson({id:'private-booking',learnerId:l2.id,tutorUserId:tutor.id,subject:'Mathematics',startAt:'2026-09-14T13:00:00.000Z',endAt:'2026-09-14T14:00:00.000Z',status:'scheduled'});
  const ps=await session(store,p1),ss=await session(store,student),hs=await session(store,hq);
  let x=await call(base,ps,'/api/booking/tutors?learnerId=l1');assert.equal(x.r.status,200);assert.deepEqual(x.data.tutors.map(t=>t.tutorUserId),['t1']);
  x=await call(base,ps,'/api/booking/availability?learnerId=l1&tutorUserId=t1&from=2026-09-14T10%3A00%3A00.000Z&to=2026-09-14T17%3A00%3A00.000Z&duration=60');assert.equal(x.r.status,200);const busy=x.data.slots.find(s=>s.startAt==='2026-09-14T13:00:00.000Z');assert.equal(busy.status,'busy');assert.equal(busy.available,false);assert.equal('learnerId' in busy,false);assert.equal('subject' in busy,false);assert.equal(JSON.stringify(x.data).includes('Private'),false);
  const free=x.data.slots.find(s=>s.available&&s.startAt==='2026-09-14T14:00:00.000Z');assert.ok(free);
  x=await call(base,ps,'/api/bookings',{method:'POST',body:{learnerId:'l1',tutorUserId:'t1',subject:'Mathematics',startAt:free.startAt,durationMinutes:60,mode:'online'}});assert.equal(x.r.status,201);assert.equal(x.data.request.status,'pending');const requestId=x.data.request.id;
  x=await call(base,ss,'/api/calendar?from=2026-09-14T10%3A00%3A00.000Z&to=2026-09-15T17%3A00%3A00.000Z');assert.equal(x.r.status,200);assert.equal(x.data.events.some(e=>e.learnerId==='l1'),false);
  x=await call(base,ps,'/api/booking/availability?learnerId=l1&tutorUserId=t1&from=2026-09-14T10%3A00%3A00.000Z&to=2026-09-14T17%3A00%3A00.000Z&duration=60');const held=x.data.slots.find(s=>s.startAt===free.startAt);assert.equal(held.available,false);assert.equal(JSON.stringify(x.data).includes('Alice'),false);
  x=await call(base,ps,'/api/bookings',{method:'POST',body:{learnerId:'l1',tutorUserId:'t1',subject:'Mathematics',startAt:free.startAt,durationMinutes:60}});assert.equal(x.r.status,409);
  x=await call(base,hs,'/api/hq/booking-requests');assert.equal(x.r.status,200);assert.equal(x.data.requests.some(r=>r.id===requestId&&r.status==='pending'),true);
  x=await call(base,hs,`/api/hq/booking-requests/${requestId}/decision`,{method:'POST',body:{approved:true}});assert.equal(x.r.status,200);assert.equal(x.data.request.status,'approved');assert.equal(x.data.lesson.bookingSource,'parent');
  x=await call(base,ss,'/api/calendar?from=2026-09-14T10%3A00%3A00.000Z&to=2026-09-15T17%3A00%3A00.000Z');assert.equal(x.r.status,200);assert.equal(x.data.events.some(e=>e.learnerId==='l1'&&e.status==='scheduled'),true);assert.equal(x.data.events.some(e=>e.learnerId==='l2'),false);
  x=await call(base,ps,'/api/tutor/availability/rules',{method:'POST',body:{dayOfWeek:2,startTime:'14:00',endTime:'18:00',slotMinutes:60}});assert.equal(x.r.status,403);
}));

test('recurring tutor scheduling validates the whole series before creating any lesson',async()=>withApp(async({store,base})=>{
  const p=await store.createUser({id:'rp',role:'parent',email:'rp@example.test',passwordHash:passwordHash('StrongPass!123'),status:'active'});
  const tutor=await store.createUser({id:'rt',role:'tutor',email:'rt@example.test',passwordHash:passwordHash('StrongPass!123'),status:'active'});
  const l=await store.createLearner({id:'rl',parentUserId:p.id,firstName:'Repeat',lastName:'Learner',grade:'8'});
  await store.createAssignment({id:'ra',tutorUserId:tutor.id,learnerId:l.id,subject:'English'});
  await store.createLesson({id:'existing-week-two',learnerId:l.id,tutorUserId:tutor.id,subject:'English',startAt:'2026-09-21T14:00:00.000Z',endAt:'2026-09-21T15:00:00.000Z',status:'scheduled'});
  const ts=await session(store,tutor);
  const before=store.lessons.length;
  const x=await call(base,ts,'/api/lessons',{method:'POST',body:{learnerId:l.id,subject:'English',startAt:'2026-09-14T14:00:00.000Z',endAt:'2026-09-14T15:00:00.000Z',repeatWeeks:4}});
  assert.equal(x.r.status,409);assert.equal(store.lessons.length,before);
}));
