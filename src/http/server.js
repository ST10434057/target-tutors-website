import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { passwordVerify, sha256 } from '../security/crypto.js';
import { createSessionRecord, validateSessionRecord, sessionCookie, csrfCookie, clearSessionCookies, SESSION_COOKIE_NAME, CSRF_COOKIE_NAME } from '../security/session-service.js';
import { parseCookies, securityHeaders, isSameOrigin, readJson, json, requestIp } from '../security/http.js';
import { SlidingWindowLimiter } from '../security/rate-limit.js';
import { createMfaChallenge, verifyMfaChallenge } from '../auth/mfa.js';
import { MemoryStore } from '../store/memory.js';
import { MariaDbStore } from '../store/mariadb.js';
import { createBusinessRouter } from './business-routes.js';
import { createSmtpSenderFromEnv, createAgreementMailerFromEnv } from '../notifications/smtp.js';
import { createSignedPublicAgreement } from '../agreements/public-service.js';
import { AGREEMENT_VERSION, AGREEMENT_DOCUMENT_SHA256, AGREEMENT_SOURCE_TEXT } from '../agreements/template.js';
import { readProtectedDocument } from '../documents/storage.js';

const here=path.dirname(fileURLToPath(import.meta.url));
const publicRoot=path.resolve(here,'../../public');
const siteRoot=path.join(publicRoot,'site');
const portalRoot=path.join(publicRoot,'portal');

function clientKey(req){return String(req.socket.remoteAddress||'unknown');}
function setBaseHeaders(res,production,frameAncestors=[]){for(const [k,v] of Object.entries(securityHeaders({production,frameAncestors})))res.setHeader(k,v);}
function safeFile(root,relative){const full=path.resolve(root,relative.replace(/^\/+/,''));return full===root||full.startsWith(root+path.sep)?full:null;}
function sendPdf(res,buffer,filename){res.writeHead(200,{'content-type':'application/pdf','content-disposition':`attachment; filename=\"${String(filename).replace(/[^A-Za-z0-9._-]/g,'-')}\"`,'content-length':buffer.length,'cache-control':'no-store','x-content-type-options':'nosniff'});res.end(buffer);}
function sendFile(res,file,cache='no-cache'){
  if(!file||!file.startsWith(publicRoot))return json(res,403,{error:'forbidden'});
  if(!fs.existsSync(file)||!fs.statSync(file).isFile())return json(res,404,{error:'not_found'});
  const ext=path.extname(file).toLowerCase();const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.ico':'image/x-icon'};
  const stat=fs.statSync(file);res.writeHead(200,{'content-type':types[ext]||'application/octet-stream','cache-control':cache,'content-length':stat.size});fs.createReadStream(file).pipe(res);
}


export async function createApp({env=process.env,store,mfaSender}={}){
  const production=env.NODE_ENV==='production';
  const base=env.APP_BASE_URL||'http://127.0.0.1:3000';
  const configuredFrameAncestors=String(env.FRAME_ANCESTORS||'').trim();
  const frameAncestors=configuredFrameAncestors ? configuredFrameAncestors.split(/[\s,]+/).filter(Boolean) : [];
  if(!mfaSender)mfaSender=production?await createSmtpSenderFromEnv(env):async()=>{};
  let db=store;
  if(!db){
    const driver=String(env.DB_DRIVER||(production?'sqlite':'memory')).toLowerCase();
    if(driver==='mariadb')db=await MariaDbStore.fromEnv(env);
    else if(driver==='sqlite'){const {SqliteStore}=await import('../store/sqlite.js');db=SqliteStore.fromEnv(env);}
    else if(driver==='memory')db=new MemoryStore();
    else throw new Error('unsupported_db_driver');
  }
  const hasSmtp=['SMTP_HOST','SMTP_PORT','SMTP_USER','SMTP_PASSWORD'].every(k=>env[k]);
  const agreementMailer=hasSmtp?await createAgreementMailerFromEnv(env):null;
  const documentRoot=env.PROTECTED_DOCUMENT_ROOT||path.resolve(process.cwd(),'private','target-tutors-documents');
  const trustedProxyIps=String(env.TRUSTED_PROXY_IPS||'127.0.0.1,::1').split(',').map(x=>x.trim()).filter(Boolean);
  const loginLimiter=new SlidingWindowLimiter({windowMs:15*60*1000,max:30});
  const mfaLimiter=new SlidingWindowLimiter({windowMs:10*60*1000,max:8});
  const publicLimiter=new SlidingWindowLimiter({windowMs:10*60*1000,max:50});

  async function auth(req,{csrf=false,roles}={}){
    const c=parseCookies(req.headers.cookie);const token=c[SESSION_COOKIE_NAME]; if(!token)throw Object.assign(new Error('unauthorized'),{status:401});
    const s=await db.getSession(sha256(token));const v=validateSessionRecord(s,{token,csrf:req.headers['x-csrf-token']||c[CSRF_COOKIE_NAME],requireCsrf:csrf});if(!v.valid)throw Object.assign(new Error(v.reason),{status:v.reason==='csrf'?403:401});
    if(roles&&!roles.includes(s.role))throw Object.assign(new Error('forbidden'),{status:403});
    if(v.shouldTouch){s.lastSeenAt=Date.now();await db.saveSession(s);}return{userId:s.userId,role:s.role,session:s};
  }

  const business=createBusinessRouter({store:db,auth,env,appBaseUrl:base,publicLimiter});

  const server=http.createServer(async(req,res)=>{
    try{
      setBaseHeaders(res,production,frameAncestors); const u=new URL(req.url,base); const pathname=decodeURIComponent(u.pathname);
      if(req.method==='GET'&&pathname==='/health')return json(res,200,{ok:true,service:'target-tutors',version:'6.0.15',storage:db.storageKind||'memory'});
      if(req.method==='GET'&&pathname==='/api/public/config')return json(res,200,{preview:false,brand:'Target Tutors'});
      if(req.method==='GET'&&pathname==='/api/public/agreement-template')return json(res,200,{version:AGREEMENT_VERSION,documentSha256:AGREEMENT_DOCUMENT_SHA256,title:'Target Tutors Parent and Student Agreement 2026',sourceText:AGREEMENT_SOURCE_TEXT});
      if(req.method==='POST'&&pathname==='/api/public/agreements/sign'){
        const lim=publicLimiter.hit(`agreement:${clientKey(req)}`);if(!lim.allowed)return json(res,429,{error:'too_many_attempts'},{'retry-after':String(Math.ceil(lim.retryAfterMs/1000))});
        if(!isSameOrigin(req,base))return json(res,403,{error:'origin'});
        const body=await readJson(req,{limit:256*1024});if(String(body.website||'').trim())return json(res,202,{ok:true});
        const ip=requestIp(req,{trustedProxyIps});const created=await createSignedPublicAgreement({body,ipHash:sha256(`${env.SESSION_SECRET||'preview'}|${ip}`),userAgentHash:sha256(req.headers['user-agent']||''),storageRoot:documentRoot});
        await db.createWebsiteAgreement(created.record);let emailStatus='not_configured';
        if(agreementMailer){try{await agreementMailer({clientEmail:created.record.details.email,parentName:created.record.details.parentName,childName:`${created.record.details.childName} ${created.record.details.childSurname}`,pdf:created.pdf,filename:`Target-Tutors-2026-Agreement-${created.record.details.childName}-${created.record.details.childSurname}.pdf`});emailStatus='sent';await db.updateWebsiteAgreement(created.record.id,{emailStatus:'sent',emailError:null});}catch(mailErr){emailStatus='failed';await db.updateWebsiteAgreement(created.record.id,{emailStatus:'failed',emailError:String(mailErr?.message||mailErr).slice(0,500)});console.error('Agreement email failed',mailErr);}}
        return json(res,201,{ok:true,agreementId:created.record.id,signedAt:created.record.signedAt,emailStatus,downloadUrl:`/api/public/agreements/download/${created.downloadToken}`});
      }
      let agreementDownload=pathname.match(/^\/api\/public\/agreements\/download\/([A-Za-z0-9_-]{30,})$/);if(req.method==='GET'&&agreementDownload){const record=await db.findWebsiteAgreementByDownloadTokenHash(sha256(agreementDownload[1]));if(!record||Date.now()>Number(record.downloadExpiresAt))return json(res,404,{error:'not_found'});const pdf=await readProtectedDocument({root:documentRoot,storageKey:record.pdfStorageKey});return sendPdf(res,pdf,`Target-Tutors-2026-Agreement-${record.details.childName}-${record.details.childSurname}.pdf`);}


      // Public Target Tutors website.
      if(req.method==='GET'&&pathname==='/index.html'){res.writeHead(308,{location:'/','cache-control':'no-store'});return res.end();}
      if(req.method==='GET'&&pathname==='/')return sendFile(res,path.join(siteRoot,'index.html'));
      if(req.method==='GET'&&/^\/(about|tutors|how-it-works|packages|student-application|become-a-tutor|resources|contact|agreement)\.html$/.test(pathname))return sendFile(res,safeFile(siteRoot,pathname));
      if(req.method==='GET'&&pathname.startsWith('/assets/'))return sendFile(res,safeFile(siteRoot,pathname), 'public, max-age=86400');

      // Role portals all use one secure shell; content changes by authenticated role.
      if(req.method==='GET'&&['/portal','/portal/','/client','/client/','/tutor','/tutor/','/student','/student/','/hq','/hq/'].includes(pathname)){const portalIndex=path.join(portalRoot,'index.html');return sendFile(res,fs.existsSync(portalIndex)?portalIndex:path.join(siteRoot,'portal-coming-soon.html'));}
      if(req.method==='GET'&&pathname.startsWith('/portal/'))return sendFile(res,safeFile(publicRoot,pathname),pathname.match(/\.(css|js|png|jpg|jpeg|svg|webp)$/)?'public, max-age=3600':'no-cache');

      if(req.method==='POST'&&pathname==='/api/auth/login'){
        const lim=loginLimiter.hit(clientKey(req));if(!lim.allowed)return json(res,429,{error:'too_many_attempts'},{'retry-after':String(Math.ceil(lim.retryAfterMs/1000))});
        if(!isSameOrigin(req,base))return json(res,403,{error:'origin'});
        const b=await readJson(req,{limit:16*1024});const user=await db.findUserByEmail(b.email);if(!user||user.status!=='active'||!passwordVerify(String(b.password||''),user.passwordHash))return json(res,401,{error:'invalid_credentials'});
        const {token,csrf,record}=createSessionRecord({userId:user.id,role:user.role,trusted:!!b.trustDevice});await db.saveSession(record);await db.addAudit({actorUserId:user.id,action:'auth.login.password',entityType:'session',entityId:record.idHash.slice(0,16)});
        const cookies=[sessionCookie(token,user.role,{secure:production,trusted:record.trusted}),csrfCookie(csrf,user.role,{secure:production,trusted:record.trusted})];
        if(user.role==='hq'){const {code,record:challenge}=createMfaChallenge({userId:user.id});await db.saveMfaChallenge(record.idHash,challenge);await mfaSender({to:user.email,code});return json(res,202,{mfaRequired:true},{'set-cookie':cookies});}
        return json(res,200,{ok:true,role:user.role,csrfToken:csrf},{'set-cookie':cookies});
      }
      if(req.method==='POST'&&pathname==='/api/auth/mfa'){
        if(!isSameOrigin(req,base))return json(res,403,{error:'origin'});
        const c=parseCookies(req.headers.cookie);const token=c[SESSION_COOKIE_NAME]||'';const idHash=sha256(token);const s=await db.getSession(idHash);
        if(!s||s.revokedAt||s.role!=='hq'||sha256(token)!==s.idHash||Date.now()>s.absoluteExpiresAt)return json(res,401,{error:'unauthorized'});
        const suppliedCsrf=req.headers['x-csrf-token']||c[CSRF_COOKIE_NAME];if(!suppliedCsrf||sha256(suppliedCsrf)!==s.csrfHash)return json(res,403,{error:'csrf'});
        const lim=mfaLimiter.hit(idHash);if(!lim.allowed)return json(res,429,{error:'too_many_attempts'});
        const body=await readJson(req,{limit:4096});const challenge=await db.getMfaChallenge(idHash);if(!challenge)return json(res,401,{error:'mfa_missing'});
        const v=verifyMfaChallenge(challenge,body.code);if(v.record)await db.saveMfaChallenge(idHash,v.record);if(!v.ok)return json(res,401,{error:`mfa_${v.reason}`});
        s.mfaVerifiedAt=Date.now();await db.saveSession(s);await db.addAudit({actorUserId:s.userId,action:'auth.mfa.success',entityType:'session',entityId:idHash.slice(0,16)});return json(res,200,{ok:true});
      }
      if(req.method==='POST'&&pathname==='/api/auth/logout'){
        const a=await auth(req,{csrf:true});a.session.revokedAt=Date.now();await db.saveSession(a.session);return json(res,200,{ok:true},{'set-cookie':clearSessionCookies({secure:production})});
      }
      if(req.method==='GET'&&pathname==='/api/session'){
        const a=await auth(req);const user=await db.findUserById(a.userId);const hasTutorAssignment=(await db.listAssignments()).some(x=>x.active&&x.tutorUserId===a.userId);const tutorCapable=a.role==='tutor'||user?.isTutor===true||user?.isTutor===1||(a.role==='hq'&&hasTutorAssignment);const roles=[a.role,...(a.role==='hq'&&tutorCapable?['tutor']:[])];return json(res,200,{authenticated:true,role:a.role,roles,tutorCapable,user:{id:user?.id,email:user?.email,displayName:user?.displayName||user?.email,isTutor:tutorCapable},preview:false});
      }
      if(req.method==='GET'&&pathname==='/api/dashboard'){
        const a=await auth(req);return json(res,200,await db.dashboardFor(a));
      }
      if(req.method==='GET'&&pathname==='/api/hq/website-agreements'){await auth(req,{roles:['hq']});const rows=await db.listWebsiteAgreements();return json(res,200,{agreements:rows.map(r=>({id:r.id,status:r.status,version:r.version,signedAt:r.signedAt,emailStatus:r.emailStatus,details:r.details,pdfSha256:r.pdfSha256}))});}
      let hqAgreementPdf=pathname.match(/^\/api\/hq\/website-agreements\/([^/]+)\/pdf$/);if(req.method==='GET'&&hqAgreementPdf){await auth(req,{roles:['hq']});const record=await db.getWebsiteAgreement(hqAgreementPdf[1]);if(!record)return json(res,404,{error:'not_found'});const pdf=await readProtectedDocument({root:documentRoot,storageKey:record.pdfStorageKey});return sendPdf(res,pdf,`Target-Tutors-2026-Agreement-${record.details.childName}-${record.details.childSurname}.pdf`);}
      const handled=await business(req,res,u);if(handled!==false)return;
      return json(res,404,{error:'not_found'});
    }catch(e){const status=Number(e.status)||500;if(status>=500)console.error(e);return json(res,status,{error:status>=500?'internal_error':e.message});}
  });
  return{server,store:db};
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  const {server}=await createApp();const port=Number(process.env.PORT||3000);server.listen(port,()=>console.log(`Target Tutors listening on ${port}`));
}
