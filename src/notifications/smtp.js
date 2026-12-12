function graphConfigured(env){
  return ['MS_GRAPH_TENANT_ID','MS_GRAPH_CLIENT_ID','MS_GRAPH_CLIENT_SECRET','MS_GRAPH_SENDER'].every(k=>String(env[k]||'').trim());
}
function smtpConfigured(env){
  return ['SMTP_HOST','SMTP_PORT','SMTP_USER','SMTP_PASSWORD','SMTP_FROM'].every(k=>String(env[k]||'').trim());
}
function googleRelayConfigured(env){
  return String(env.GOOGLE_RELAY_FROM||env.MAIL_FROM||'').trim().endsWith('@timeshiftdigital.co.za');
}
function selectedTransport(env){
  const explicit=String(env.MAIL_TRANSPORT||'').trim().toLowerCase();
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

async function createSmtpTransportFromEnv(env=process.env){
  if(!smtpConfigured(env))throw new Error('missing_smtp_config');
  const nodemailer=await import('nodemailer');
  const transport=nodemailer.createTransport({host:env.SMTP_HOST,port:Number(env.SMTP_PORT),secure:String(env.SMTP_SECURE||'false')==='true',auth:{user:env.SMTP_USER,pass:env.SMTP_PASSWORD},pool:true,maxConnections:3,maxMessages:100});
  return {sendMail:mail=>transport.sendMail({from:env.SMTP_FROM,...mail}),verify:()=>transport.verify(),kind:'smtp'};
}
async function createMailTransportFromEnv(env=process.env,options={}){
  const selected=selectedTransport(env);
  if(selected==='graph')return createGraphTransportFromEnv(env,options);
  if(selected==='google-relay')return createGoogleRelayTransportFromEnv(env,options);
  return createSmtpTransportFromEnv(env);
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
