import { randomToken } from '../security/crypto.js';
export class MemoryStore {
  constructor(){this.users=[];this.sessions=[];this.learners=[];this.assignments=[];this.lessons=[];this.highlights=[];this.payments=[];this.ledger=[];this.agreements=[];this.documents=[];this.assessments=[];this.reports=[];this.packages=[];this.applications=[];this.contacts=[];this.availabilityRules=[];this.availabilityBlocks=[];this.bookingRequests=[];this.websiteAgreements=[];this.mfaChallenges=new Map();this.audit=[];}
  async findUserByEmail(email){return this.users.find(u=>u.email.toLowerCase()===String(email).trim().toLowerCase())||null;}
  async findUserById(id){return this.users.find(u=>u.id===id)||null;}
  async listUsers(){return this.users.map(({passwordHash,...u})=>u);}
  async createUser(u){const row={id:u.id||randomToken(12),status:'active',isTutor:u.isTutor??u.role==='tutor',...u}; if(this.users.some(x=>x.email.toLowerCase()===row.email.toLowerCase()))throw Object.assign(new Error('email_exists'),{status:409});this.users.push(row);return row;}
  async saveSession(s){const i=this.sessions.findIndex(x=>x.idHash===s.idHash); if(i>=0)this.sessions[i]={...this.sessions[i],...s};else this.sessions.push({...s}); return s;}
  async getSession(idHash){return this.sessions.find(s=>s.idHash===idHash)||null;}
  async saveMfaChallenge(sessionIdHash,challenge){this.mfaChallenges.set(sessionIdHash,{...challenge});return challenge;}
  async getMfaChallenge(sessionIdHash){return this.mfaChallenges.get(sessionIdHash)||null;}
  async addAudit(e){this.audit.push({id:this.audit.length+1,createdAt:Date.now(),...e});}
  async dashboardFor(actor){return {role:actor.role,upcomingLessons:(await this.listLessons(actor)).filter(l=>l.status==='scheduled').slice(0,20),highlights:await this.listHighlights(actor)};}
  async createLearner(row){const x={id:row.id||randomToken(12),...row,createdAt:Date.now()};this.learners.push(x);return x;}
  async getLearner(id){return this.learners.find(x=>x.id===id)||null;}
  async listLearnersFor(actor){if(actor.role==='hq')return this.learners;if(actor.role==='parent')return this.learners.filter(x=>x.parentUserId===actor.userId);if(actor.role==='student')return this.learners.filter(x=>x.studentUserId===actor.userId);if(actor.role==='tutor'){const ids=new Set(this.assignments.filter(a=>a.tutorUserId===actor.userId&&a.active).map(a=>a.learnerId));return this.learners.filter(x=>ids.has(x.id));}return[];}
  async createAssignment(row){if(this.assignments.some(x=>x.tutorUserId===row.tutorUserId&&x.learnerId===row.learnerId&&x.subject===row.subject&&x.active))throw Object.assign(new Error('assignment_exists'),{status:409});const x={id:row.id||randomToken(12),active:true,...row,createdAt:Date.now()};this.assignments.push(x);return x;}
  async listAssignments(){return this.assignments;}
  async listLessons(actor){if(actor.role==='hq')return this.lessons; if(actor.role==='tutor')return this.lessons.filter(x=>x.tutorUserId===actor.userId);const ids=new Set((await this.listLearnersFor(actor)).map(x=>x.id));return this.lessons.filter(x=>ids.has(x.learnerId));}
  async createLesson(row){const x={id:row.id||randomToken(12),status:'scheduled',...row,createdAt:Date.now()};this.lessons.push(x);return x;}
  async getLesson(id){return this.lessons.find(x=>x.id===id)||null;}
  async updateLesson(id,patch){const i=this.lessons.findIndex(x=>x.id===id);if(i<0)return null;this.lessons[i]={...this.lessons[i],...patch,updatedAt:Date.now()};return this.lessons[i];}
  async listBookingRequests(actor){if(actor.role==='hq')return [...this.bookingRequests].sort((a,b)=>b.requestedAt-a.requestedAt);if(actor.role==='parent')return this.bookingRequests.filter(x=>x.parentUserId===actor.userId).sort((a,b)=>b.requestedAt-a.requestedAt);return[];}
  async getBookingRequest(id){return this.bookingRequests.find(x=>x.id===id)||null;}
  async listPendingBookingRequestsForTutor(tutorUserId,{from,to}={}){return this.bookingRequests.filter(x=>x.tutorUserId===tutorUserId&&x.status==='pending'&&(!from||new Date(x.endAt)>new Date(from))&&(!to||new Date(x.startAt)<new Date(to)));}
  async createBookingRequest(row){const start=new Date(row.startAt),end=new Date(row.endAt);const overlap=(a,b,c,d)=>new Date(a)<new Date(d)&&new Date(c)<new Date(b);const clashLesson=this.lessons.find(x=>x.status==='scheduled'&&(x.tutorUserId===row.tutorUserId||x.learnerId===row.learnerId)&&overlap(row.startAt,row.endAt,x.startAt,x.endAt));const clashRequest=this.bookingRequests.find(x=>x.status==='pending'&&(x.tutorUserId===row.tutorUserId||x.learnerId===row.learnerId)&&overlap(row.startAt,row.endAt,x.startAt,x.endAt));if(clashLesson||clashRequest)throw Object.assign(new Error('slot_not_available'),{status:409});const x={id:row.id||randomToken(12),status:'pending',requestedAt:Date.now(),...row};this.bookingRequests.push(x);return x;}
  async updateBookingRequest(id,patch){const i=this.bookingRequests.findIndex(x=>x.id===id);if(i<0)return null;this.bookingRequests[i]={...this.bookingRequests[i],...patch};return this.bookingRequests[i];}
  async approveBookingRequest(id,{approvedBy}){const req=await this.getBookingRequest(id);if(!req)throw Object.assign(new Error('not_found'),{status:404});if(req.status!=='pending')throw Object.assign(new Error('request_already_decided'),{status:409});const lesson=await this.createLesson({id:randomToken(12),learnerId:req.learnerId,tutorUserId:req.tutorUserId,subject:req.subject,startAt:req.startAt,endAt:req.endAt,status:'scheduled',bookingSource:'parent',mode:req.mode||'online',meetingNote:req.note||''});const request=await this.updateBookingRequest(id,{status:'approved',decidedAt:Date.now(),decidedBy:approvedBy,lessonId:lesson.id});return{request,lesson};}
  async listHighlights(actor){return this.highlights.filter(h=>actor.role==='hq'||h.clientUserId===actor.userId).sort((a,b)=>b.createdAt-a.createdAt);}
  async getHighlight(id){return this.highlights.find(x=>x.id===id)||null;}
  async saveHighlight(h){const i=this.highlights.findIndex(x=>x.id===h.id);if(i<0)this.highlights.push(h);else this.highlights[i]=h;return h;}
  async listPackages(){return this.packages.filter(x=>x.active!==false);}
  async createPackage(row){if(this.packages.some(x=>x.code===row.code))throw Object.assign(new Error('package_code_exists'),{status:409});const x={id:row.id||randomToken(12),active:true,...row,createdAt:Date.now()};this.packages.push(x);return x;}
  async recordPayment(row){const existing=this.payments.find(x=>x.provider===row.provider&&x.providerReference===row.providerReference);if(existing)return{payment:existing,duplicate:true};const x={id:row.id||randomToken(12),...row,createdAt:Date.now()};this.payments.push(x);return{payment:x,duplicate:false};}
  async updatePayment(id,patch){const i=this.payments.findIndex(x=>x.id===id);if(i<0)return null;this.payments[i]={...this.payments[i],...patch};return this.payments[i];}
  async findPayment(provider,ref){return this.payments.find(x=>x.provider===provider&&x.providerReference===ref)||null;}
  async listPayments(actor){return actor.role==='hq'?this.payments:this.payments.filter(x=>x.parentUserId===actor.userId);}
  async getLedger(parentUserId){return this.ledger.filter(x=>x.parentUserId===parentUserId);}
  async replaceLedger(parentUserId,entries){this.ledger=this.ledger.filter(x=>x.parentUserId!==parentUserId).concat(entries.map(x=>({...x,parentUserId})));}
  async createAssessment(row){const x={id:row.id||randomToken(12),...row,createdAt:Date.now()};this.assessments.push(x);return x;}
  async listAssessments(learnerId){return this.assessments.filter(x=>x.learnerId===learnerId);}
  async createReport(row){const x={id:row.id||randomToken(12),status:'draft',...row,createdAt:Date.now(),updatedAt:Date.now()};this.reports.push(x);return x;}
  async getReport(id){return this.reports.find(x=>x.id===id)||null;}
  async updateReport(id,patch){const i=this.reports.findIndex(x=>x.id===id);if(i<0)return null;this.reports[i]={...this.reports[i],...patch,updatedAt:Date.now()};return this.reports[i];}
  async listReports(actor){if(actor.role==='hq')return this.reports;if(actor.role==='tutor')return this.reports.filter(x=>x.tutorUserId===actor.userId);const ids=new Set((await this.listLearnersFor(actor)).map(x=>x.id));return this.reports.filter(x=>ids.has(x.learnerId)&&['approved','published'].includes(x.status));}
  async createAgreement(row){const x={id:row.id||randomToken(12),status:'pending',...row,createdAt:Date.now()};this.agreements.push(x);return x;}
  async getAgreement(id){return this.agreements.find(x=>x.id===id)||null;}
  async saveAgreement(a){const i=this.agreements.findIndex(x=>x.id===a.id);if(i<0)this.agreements.push(a);else this.agreements[i]=a;return a;}
  async listAgreements(actor){return actor.role==='hq'?this.agreements:this.agreements.filter(x=>x.ownerUserId===actor.userId);}
  async createDocument(row){const x={id:row.id||randomToken(12),...row,createdAt:Date.now()};this.documents.push(x);return x;}
  async getDocument(id){return this.documents.find(x=>x.id===id&&!x.deletedAt)||null;}
  async listDocuments(actor){if(actor.role==='hq')return this.documents.filter(x=>!x.deletedAt);const ids=new Set((await this.listLearnersFor(actor)).map(x=>x.id));if(actor.role==='tutor')return this.documents.filter(x=>!x.deletedAt&&x.learnerId&&ids.has(x.learnerId)&&x.visibility==='tutor');if(actor.role==='parent')return this.documents.filter(x=>!x.deletedAt&&(x.ownerUserId===actor.userId||(x.learnerId&&ids.has(x.learnerId)&&['family','student'].includes(x.visibility))));if(actor.role==='student')return this.documents.filter(x=>!x.deletedAt&&x.learnerId&&ids.has(x.learnerId)&&['family','student'].includes(x.visibility));return[];}
  async createApplication(row){const x={id:row.id||randomToken(12),status:'new',...row,createdAt:Date.now()};this.applications.push(x);return x;}
  async listApplications(){return [...this.applications].sort((a,b)=>b.createdAt-a.createdAt);}
  async getApplication(id){return this.applications.find(x=>x.id===id)||null;}
  async updateApplication(id,patch){const i=this.applications.findIndex(x=>x.id===id);if(i<0)return null;this.applications[i]={...this.applications[i],...patch};return this.applications[i];}

  async listAvailabilityRules(tutorUserId){return this.availabilityRules.filter(x=>x.tutorUserId===tutorUserId&&x.active!==false).sort((a,b)=>Number(a.dayOfWeek)-Number(b.dayOfWeek)||String(a.startTime).localeCompare(String(b.startTime)));}
  async saveAvailabilityRule(row){const id=row.id||randomToken(12);const existing=this.availabilityRules.findIndex(x=>x.id===id);const x={id,active:true,...row,updatedAt:Date.now()};if(existing>=0)this.availabilityRules[existing]={...this.availabilityRules[existing],...x};else this.availabilityRules.push(x);return x;}
  async deleteAvailabilityRule(id,tutorUserId){const i=this.availabilityRules.findIndex(x=>x.id===id&&x.tutorUserId===tutorUserId);if(i<0)return false;this.availabilityRules[i].active=false;this.availabilityRules[i].updatedAt=Date.now();return true;}
  async listAvailabilityBlocks(tutorUserId,{from,to}={}){return this.availabilityBlocks.filter(x=>x.tutorUserId===tutorUserId&&(!from||new Date(x.endAt)>new Date(from))&&(!to||new Date(x.startAt)<new Date(to))).sort((a,b)=>new Date(a.startAt)-new Date(b.startAt));}
  async createAvailabilityBlock(row){const x={id:row.id||randomToken(12),...row,createdAt:Date.now()};this.availabilityBlocks.push(x);return x;}
  async deleteAvailabilityBlock(id,tutorUserId){const i=this.availabilityBlocks.findIndex(x=>x.id===id&&x.tutorUserId===tutorUserId);if(i<0)return false;this.availabilityBlocks.splice(i,1);return true;}


  async createWebsiteAgreement(row){const x={...row,createdAt:Date.now()};this.websiteAgreements.push(x);return x;}
  async getWebsiteAgreement(id){return this.websiteAgreements.find(x=>x.id===id)||null;}
  async findWebsiteAgreementByDownloadTokenHash(hash){return this.websiteAgreements.find(x=>x.downloadTokenHash===hash)||null;}
  async updateWebsiteAgreement(id,patch){const i=this.websiteAgreements.findIndex(x=>x.id===id);if(i<0)return null;this.websiteAgreements[i]={...this.websiteAgreements[i],...patch};return this.websiteAgreements[i];}
  async listWebsiteAgreements(){return [...this.websiteAgreements].sort((a,b)=>b.signedAt-a.signedAt);}

  async createContact(row){const x={id:row.id||randomToken(12),status:'new',...row,createdAt:Date.now()};this.contacts.push(x);return x;}
  async listContacts(){return [...this.contacts].sort((a,b)=>b.createdAt-a.createdAt);}
}
