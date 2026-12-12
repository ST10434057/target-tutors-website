import fs from 'node:fs';
import crypto from 'node:crypto';

function graphConfigured(env){
  return ['MS_GRAPH_TENANT_ID','MS_GRAPH_CLIENT_ID','MS_GRAPH_CLIENT_SECRET','MS_GRAPH_SENDER'].every(k=>String(env[k]||'').trim());
}
function smtpConfigured(env){
  return ['SMTP_HOST','SMTP_PORT','SMTP_USER','SMTP_PASSWORD'].every(k=>String(env[k]||'').trim());
}
function googleRelayConfigured(env){
  return String(env.GOOGLE_RELAY_FROM||env.MAIL_FROM||'').trim().endsWith('@timeshiftdigital.co.za');
}
function gmailApiConfigured(env){
  const hasCredential=Boolean(String(env.GOOGLE_SERVICE_ACCOUNT_FILE||'').trim()||String(env.GOOGLE_SERVICE_ACCOUNT_JSON_B64||'').trim());
  return hasCredential&&['GOOGLE_GMAIL_IMPERSONATE_USER','GOOGLE_GMAIL_FROM'].every(k=>String(env[k]||'').trim());
}
function selectedTransport(env){
  const explicit=String(env.MAIL_TRANSPORT||'').trim().toLowerCase();
  if(explicit==='gmail-api'){
    if(!gmailApiConfigured(env))throw new Error('missing_gmail_api_config');
    return 'gmail-api';
  }
  if(explicit==='graph'){
    if(!graphConfigured(env))throw new Error('missing_microsoft_graph_config');
    return 'graph';
  }
  if(explicit==='smtp'){
    if(!smtpConfigured(env))throw new Error('missing_smtp_config');
    return 'smtp';
  }
  if(explicit==='google-relay'){
    if(!googleRelayConfigured(env))throw new Error('missing_google_relay_config');
    return 'google-relay';
  }
  if(gmailApiConfigured(env))return 'gmail-api';
  if(graphConfigured(env))return 'graph';
  if(smtpConfigured(env))return 'smtp';
  throw new Error('missing_email_transport_config');
}
export function hasEmailTransportConfig(env=process.env){
  try{selectedTransport(env);return true}catch{return false}
}

function recipients(to){
  const list=Array.isArray(to)?to:String(to||'').split(/[;,]/);
  return list.map(x=>String(x||'').trim()).filter(Boolean).map(address=>({emailAddress:{address}}));
}
function graphAttachment(a){
  const content=Buffer.isBuffer(a.content)?a.content:Buffer.from(a.content||'');
  return {'@odata.type':'#microsoft.graph.fileAttachment',name:String(a.filename||'attachment.bin'),contentType:String(a.contentType||'application/octet-stream'),contentBytes:content.toString('base64')};
}
function safeGraphErrorPayload(text){
  try{const j=JSON.parse(text);return String(j?.error?.code||j?.error?.message||'graph_request_failed').slice(0,240)}catch{return 'graph_request_failed'}
}
function safeGmailErrorPayload(text){
  try{const j=JSON.parse(text);return String(j?.error?.message||j?.error?.status||'gmail_api_request_failed').replace(/\s+/g,' ').slice(0,240)}catch{return 'gmail_api_request_failed'}
}
function base64url(value){
  const b=Buffer.isBuffer(value)?value:Buffer.from(String(value));
  return b.toString('base64').replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
}
function loadGoogleServiceAccount(env){
  let raw='';
  const file=String(env.GOOGLE_SERVICE_ACCOUNT_FILE||'').trim();
  const encoded=String(env.GOOGLE_SERVICE_ACCOUNT_JSON_B64||'').trim();
  if(file){
    const stat=fs.statSync(file);
    if(!stat.isFile())throw new Error('google_service_account_file_not_file');
    raw=fs.readFileSync(file,'utf8');
  }else if(encoded){
    try{raw=Buffer.from(encoded,'base64').toString('utf8')}catch{throw new Error('invalid_google_service_account_b64')}
  }else throw new Error('missing_google_service_account_credential');
  let json;
  try{json=JSON.parse(raw)}catch{throw new Error('invalid_google_service_account_json')}
  if(!json?.client_email||!json?.private_key)throw new Error('invalid_google_service_account_json');
  return {clientEmail:String(json.client_email),privateKey:String(json.private_key),tokenUri:String(json.token_uri||'https://oauth2.googleapis.com/token')};
}
function createServiceAccountAssertion({clientEmail,privateKey,tokenUri,subject,now=Math.floor(Date.now()/1000)}){
  const header=base64url(JSON.stringify({alg:'RS256',typ:'JWT'}));
  const payload=base64url(JSON.stringify({iss:clientEmail,sub:subject,scope:'https://www.googleapis.com/auth/gmail.send',aud:tokenUri,iat:now,exp:now+3600}));
  const signingInput=`${header}.${payload}`;
  let signature;
  try{signature=crypto.sign('RSA-SHA256',Buffer.from(signingInput),privateKey)}catch{throw new Error('google_service_account_private_key_invalid')}
  return `${signingInput}.${base64url(signature)}`;
}

export async function createGmailApiTransportFromEnv(env=process.env,{fetchImpl=globalThis.fetch,nodemailerModule}={}){
  if(!gmailApiConfigured(env))throw new Error('missing_gmail_api_config');
  if(typeof fetchImpl!=='function')throw new Error('fetch_unavailable');
  const creds=loadGoogleServiceAccount(env);
  const impersonateUser=String(env.GOOGLE_GMAIL_IMPERSONATE_USER).trim();
  const fromAddress=String(env.GOOGLE_GMAIL_FROM).trim();
  const fromName=String(env.MAIL_FROM_NAME||'Target Tutors via TimeShift Digital').trim();
  const replyTo=String(env.MAIL_REPLY_TO||'').trim()||undefined;
  const timeoutMs=Math.min(30000,Math.max(3000,Number(env.GOOGLE_GMAIL_TIMEOUT_MS||15000)));
  const nodemailer=nodemailerModule||await import('nodemailer');
  const mimeTransport=nodemailer.createTransport({streamTransport:true,buffer:true,newline:'unix'});
  let tokenCache=null;

  async function request(url,options){
    const ac=new AbortController();const timer=setTimeout(()=>ac.abort(),timeoutMs);
    try{return await fetchImpl(url,{...options,signal:ac.signal})}finally{clearTimeout(timer)}
  }
  async function token(force=false){
    if(!force&&tokenCache&&Date.now()<tokenCache.expiresAt-60000)return tokenCache.accessToken;
    const assertion=createServiceAccountAssertion({clientEmail:creds.clientEmail,privateKey:creds.privateKey,tokenUri:creds.tokenUri,subject:impersonateUser});
    const body=new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion});
    const r=await request(creds.tokenUri,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body});
    const text=await r.text();
    if(!r.ok)throw new Error(`gmail_api_token_failed_${r.status}_${safeGmailErrorPayload(text)}`);
    let j;try{j=JSON.parse(text)}catch{throw new Error('gmail_api_token_invalid_response')}
    if(!j.access_token)throw new Error('gmail_api_token_missing');
    tokenCache={accessToken:String(j.access_token),expiresAt:Date.now()+Math.max(60,Number(j.expires_in||3600))*1000};
    return tokenCache.accessToken;
  }
  async function buildRaw(mail){
    const info=await mimeTransport.sendMail({from:`${fromName} <${fromAddress}>`,replyTo,...mail});
    const message=Buffer.isBuffer(info.message)?info.message:Buffer.from(info.message||'');
    if(!message.length)throw new Error('gmail_api_mime_generation_failed');
    return base64url(message);
  }
  async function sendOnce(mail,forceToken=false){
    const accessToken=await token(forceToken);
    const raw=await buildRaw(mail);
    const r=await request('https://gmail.googleapis.com/gmail/v1/users/me/messages/send',{method:'POST',headers:{authorization:`Bearer ${accessToken}`,'content-type':'application/json','accept':'application/json'},body:JSON.stringify({raw})});
    if(r.status===401&&!forceToken){tokenCache=null;return sendOnce(mail,true)}
    const text=await r.text();
    if(!r.ok)throw new Error(`gmail_api_send_failed_${r.status}_${safeGmailErrorPayload(text)}`);
    let j={};if(text)try{j=JSON.parse(text)}catch{}
    const accepted=(Array.isArray(mail.to)?mail.to:String(mail.to||'').split(/[;,]/)).map(x=>String(x).trim()).filter(Boolean);
    return {accepted,transport:'gmail-api',messageId:j.id||null};
  }
  return {sendMail:mail=>sendOnce(mail,false),verify:async()=>{await token(false);return true},kind:'gmail-api',sender:fromAddress,impersonateUser};
}

export function createGraphTransportFromEnv(env=process.env,{fetchImpl=globalThis.fetch}={}){
  if(!graphConfigured(env))throw new Error('missing_microsoft_graph_config');
  if(typeof fetchImpl!=='function')throw new Error('fetch_unavailable');
  const tenant=String(env.MS_GRAPH_TENANT_ID).trim();
  const clientId=String(env.MS_GRAPH_CLIENT_ID).trim();
  const clientSecret=String(env.MS_GRAPH_CLIENT_SECRET).trim();
  const sender=String(env.MS_GRAPH_SENDER).trim();
  const timeoutMs=Math.min(30000,Math.max(3000,Number(env.MS_GRAPH_TIMEOUT_MS||15000)));
  let tokenCache=null;

  async function request(url,options){
    const ac=new AbortController();const timer=setTimeout(()=>ac.abort(),timeoutMs);
    try{return await fetchImpl(url,{...options,signal:ac.signal})}finally{clearTimeout(timer)}
  }
  async function token(force=false){
    if(!force&&tokenCache&&Date.now()<tokenCache.expiresAt-60000)return tokenCache.accessToken;
    const body=new URLSearchParams({client_id:clientId,client_secret:clientSecret,scope:'https://graph.microsoft.com/.default',grant_type:'client_credentials'});
    const r=await request(`https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0/token`,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body});
    const text=await r.text();
    if(!r.ok)throw new Error(`microsoft_graph_token_failed_${r.status}`);
    let j;try{j=JSON.parse(text)}catch{throw new Error('microsoft_graph_token_invalid_response')}
    if(!j.access_token)throw new Error('microsoft_graph_token_missing');
    tokenCache={accessToken:String(j.access_token),expiresAt:Date.now()+Math.max(60,Number(j.expires_in||3600))*1000};
    return tokenCache.accessToken;
  }
  async function sendOnce(mail,forceToken=false){
    const accessToken=await token(forceToken);
    const payload={message:{subject:String(mail.subject||'Target Tutors'),body:{contentType:'Text',content:String(mail.text||'')},toRecipients:recipients(mail.to)},saveToSentItems:true};
    if(Array.isArray(mail.attachments)&&mail.attachments.length)payload.message.attachments=mail.attachments.map(graphAttachment);
    const r=await request(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(sender)}/sendMail`,{method:'POST',headers:{authorization:`Bearer ${accessToken}`,'content-type':'application/json'},body:JSON.stringify(payload)});
    if(r.status===401&&!forceToken){tokenCache=null;return sendOnce(mail,true)}
    if(!r.ok){const text=await r.text();throw new Error(`microsoft_graph_send_failed_${r.status}_${safeGraphErrorPayload(text)}`)}
    return {accepted:recipients(mail.to).map(x=>x.emailAddress.address),transport:'microsoft-graph'};
  }
  return {sendMail:mail=>sendOnce(mail,false),verify:async()=>{await token(false);return true},kind:'microsoft-graph',sender};
}

export async function createGoogleRelayTransportFromEnv(env=process.env,{nodemailerModule}={}){
  if(!googleRelayConfigured(env))throw new Error('missing_google_relay_config');
  const nodemailer=nodemailerModule||await import('nodemailer');
  const host=String(env.GOOGLE_RELAY_HOST||'smtp-relay.gmail.com').trim();
  const port=Number(env.GOOGLE_RELAY_PORT||587);
  const fromAddress=String(env.GOOGLE_RELAY_FROM||env.MAIL_FROM).trim();
  const fromName=String(env.MAIL_FROM_NAME||'Target Tutors via TimeShift Digital').trim();
  const replyTo=String(env.MAIL_REPLY_TO||'').trim()||undefined;
  const helo=String(env.GOOGLE_RELAY_HELO||'timeshiftdigital.co.za').trim();
  const transport=nodemailer.createTransport({host,port,secure:false,requireTLS:true,name:helo,pool:true,maxConnections:3,maxMessages:100});
  return {
    sendMail:mail=>transport.sendMail({from:`${fromName} <${fromAddress}>`,replyTo,...mail}),
    verify:()=>transport.verify(),
    kind:'google-relay',
    sender:fromAddress
  };
}

export async function createSmtpTransportFromEnv(env=process.env,{nodemailerModule}={}){
  if(!smtpConfigured(env))throw new Error('missing_smtp_config');
  const nodemailer=nodemailerModule||await import('nodemailer');
  const host=String(env.SMTP_HOST).trim();
  const port=Number(env.SMTP_PORT);
  const secure=String(env.SMTP_SECURE||'false').toLowerCase()==='true';
  const smtpUser=String(env.SMTP_USER).trim();
  const fromName=String(env.MAIL_FROM_NAME||'Target Tutors via TimeShift Digital').trim();
  const fromAddress=smtpUser;
  const formattedFrom=`${fromName} <${fromAddress}>`;
  const replyTo=String(env.MAIL_REPLY_TO||'').trim()||undefined;
  const helo=String(env.SMTP_HELO||'timeshiftdigital.co.za').trim();
  const transportOptions={
    host,
    port,
    secure,
    auth:{user:smtpUser,pass:env.SMTP_PASSWORD},
    name:helo,
    pool:true,
    maxConnections:3,
    maxMessages:100
  };
  if(!secure)transportOptions.requireTLS=String(env.SMTP_REQUIRE_TLS||'true').toLowerCase()!=='false';
  const transport=nodemailer.createTransport(transportOptions);
  return {
    sendMail:mail=>transport.sendMail({...mail,from:formattedFrom,replyTo}),
    verify:()=>transport.verify(),
    kind:'smtp',
    sender:formattedFrom
  };
}
export async function createMailTransportFromEnv(env=process.env,options={}){
  const selected=selectedTransport(env);
  if(selected==='gmail-api')return createGmailApiTransportFromEnv(env,options);
  if(selected==='graph')return createGraphTransportFromEnv(env,options);
  if(selected==='google-relay')return createGoogleRelayTransportFromEnv(env,options);
  return createSmtpTransportFromEnv(env,options);
}

export async function createSmtpSenderFromEnv(env=process.env,options={}){
  const transport=await createMailTransportFromEnv(env,options);
  return async({to,code})=>{await transport.sendMail({to,subject:'Your Target Tutors HQ verification code',text:`Your Target Tutors verification code is ${code}. It expires in 10 minutes. If you did not request this code, do not share it.`});};
}

export async function createAgreementMailerFromEnv(env=process.env,options={}){
  const transport=await createMailTransportFromEnv(env,options);
  const adminEmail=env.AGREEMENT_ADMIN_EMAIL||'admin@targettutors.co.za';
  return async({clientEmail,parentName,childName,pdf,filename})=>{
    const subject=`Signed Target Tutors 2026 Agreement - ${childName}`;
    const attachment={filename,content:pdf,contentType:'application/pdf'};
    const adminText=`A new Target Tutors 2026 Parent and Student Agreement has been electronically signed.\n\nParent / Guardian: ${parentName}\nLearner: ${childName}\nClient email: ${clientEmail}\n\nThe flattened, tamper-evident signed PDF is attached for Target Tutors records.`;
    await transport.sendMail({to:adminEmail,subject:`OWNER COPY - ${subject}`,text:adminText,attachments:[attachment]});
    const text=`Dear ${parentName},\n\nThank you for completing the Target Tutors 2026 Parent and Student Agreement. Your signed copy is attached for your records.\n\nA separate copy has been sent to Target Tutors administration.\n\nKind regards\nTarget Tutors`;
    await transport.sendMail({to:clientEmail,subject,text,attachments:[attachment]});
  };
}

export async function createApplicationMailerFromEnv(env=process.env,options={}){
  const transport=await createMailTransportFromEnv(env,options);
  const adminEmail=env.APPLICATION_ADMIN_EMAIL||env.AGREEMENT_ADMIN_EMAIL||'admin@targettutors.co.za';
  return async({kind,applicantName,applicationId,pdf,xlsx,pdfFilename,xlsxFilename})=>{
    const label=kind==='tutor'?'Tutor Application':'Student Application';
    const subject=`New Target Tutors ${label} - ${applicantName}`;
    const text=`A new ${label.toLowerCase()} has been submitted through the Target Tutors website.\n\nApplicant: ${applicantName}\nApplication ID: ${applicationId}\n\nThe completed application is attached as both PDF and Excel for your records.\n\nTarget Tutors Website`;
    await transport.sendMail({to:adminEmail,subject,text,attachments:[{filename:pdfFilename,content:pdf,contentType:'application/pdf'},{filename:xlsxFilename,content:xlsx,contentType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}]});
  };
}
