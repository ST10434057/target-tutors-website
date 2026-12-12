import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createApplicationMailerFromEnv,createAgreementMailerFromEnv,createGmailApiTransportFromEnv,hasEmailTransportConfig} from '../src/notifications/smtp.js';

const {privateKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048});
const serviceAccount={type:'service_account',client_email:'timeshift-mailer@test-project.iam.gserviceaccount.com',private_key:privateKey.export({type:'pkcs8',format:'pem'}),token_uri:'https://oauth2.googleapis.com/token'};
const tmpDir=fs.mkdtempSync(path.join(os.tmpdir(),'tt-gmail-api-'));
const credentialFile=path.join(tmpDir,'service-account.json');
fs.writeFileSync(credentialFile,JSON.stringify(serviceAccount),{mode:0o600});
const env={MAIL_TRANSPORT:'gmail-api',GOOGLE_SERVICE_ACCOUNT_FILE:credentialFile,GOOGLE_GMAIL_IMPERSONATE_USER:'matteo@timeshiftdigital.co.za',GOOGLE_GMAIL_FROM:'sender@timeshiftdigital.co.za',MAIL_FROM_NAME:'Target Tutors via TimeShift Digital',MAIL_REPLY_TO:'admin@targettutors.co.za',APPLICATION_ADMIN_EMAIL:'admin@targettutors.co.za',AGREEMENT_ADMIN_EMAIL:'admin@targettutors.co.za'};

function fakeNodemailer(){
  return {createTransport(options){
    assert.equal(options.streamTransport,true);
    assert.equal(options.buffer,true);
    return {async sendMail(mail){
      const attachmentLines=(mail.attachments||[]).map(a=>`Attachment: ${a.filename} (${a.contentType}) ${Buffer.from(a.content||'').toString('base64')}`).join('\r\n');
      return {message:Buffer.from(`From: ${mail.from}\r\nTo: ${mail.to}\r\nReply-To: ${mail.replyTo||''}\r\nSubject: ${mail.subject}\r\n\r\n${mail.text||''}\r\n${attachmentLines}`)};
    }};
  }};
}
function fakeGoogle(){
  const calls=[];
  const fetchImpl=async(url,opts={})=>{
    calls.push({url:String(url),opts});
    if(String(url)==='https://oauth2.googleapis.com/token')return new Response(JSON.stringify({access_token:'google-token-abc',expires_in:3600}),{status:200,headers:{'content-type':'application/json'}});
    if(String(url).includes('gmail.googleapis.com/gmail/v1/users/me/messages/send'))return new Response(JSON.stringify({id:'msg-123',threadId:'thr-123'}),{status:200,headers:{'content-type':'application/json'}});
    return new Response(JSON.stringify({error:{message:'not found'}}),{status:404,headers:{'content-type':'application/json'}});
  };
  return {calls,fetchImpl};
}
function decodeJwtPayload(assertion){
  const part=String(assertion).split('.')[1].replace(/-/g,'+').replace(/_/g,'/');
  return JSON.parse(Buffer.from(part,'base64').toString('utf8'));
}
function decodedRaw(call){
  const {raw}=JSON.parse(call.opts.body);
  return Buffer.from(String(raw).replace(/-/g,'+').replace(/_/g,'/'),'base64').toString('utf8');
}

test('Gmail API config is accepted without SMTP credentials or Microsoft Graph',()=>{
  assert.equal(hasEmailTransportConfig(env),true);
  assert.equal(hasEmailTransportConfig({...env,GOOGLE_SERVICE_ACCOUNT_FILE:''}),false);
});

test('Gmail API service account uses domain-wide delegation with the narrow gmail.send scope',async()=>{
  const f=fakeGoogle();
  const transport=await createGmailApiTransportFromEnv(env,{fetchImpl:f.fetchImpl,nodemailerModule:fakeNodemailer()});
  await transport.verify();
  assert.equal(f.calls.length,1);
  const params=new URLSearchParams(String(f.calls[0].opts.body));
  assert.equal(params.get('grant_type'),'urn:ietf:params:oauth:grant-type:jwt-bearer');
  const payload=decodeJwtPayload(params.get('assertion'));
  assert.equal(payload.iss,serviceAccount.client_email);
  assert.equal(payload.sub,'matteo@timeshiftdigital.co.za');
  assert.equal(payload.scope,'https://www.googleapis.com/auth/gmail.send');
  assert.equal(payload.aud,'https://oauth2.googleapis.com/token');
});

test('Student application goes to admin through Gmail API with PDF and XLSX attachments and central sender',async()=>{
  const f=fakeGoogle();
  const mailer=await createApplicationMailerFromEnv(env,{fetchImpl:f.fetchImpl,nodemailerModule:fakeNodemailer()});
  await mailer({kind:'student',applicantName:'Alex Learner',applicationId:'app1',pdf:Buffer.from('%PDF-demo'),xlsx:Buffer.from('PK-demo'),pdfFilename:'student.pdf',xlsxFilename:'student.xlsx'});
  const sends=f.calls.filter(x=>x.url.includes('/messages/send'));
  assert.equal(sends.length,1);
  const raw=decodedRaw(sends[0]);
  assert.match(raw,/From: Target Tutors via TimeShift Digital <sender@timeshiftdigital\.co\.za>/);
  assert.match(raw,/To: admin@targettutors\.co\.za/);
  assert.match(raw,/Reply-To: admin@targettutors\.co\.za/);
  assert.match(raw,/Attachment: student\.pdf \(application\/pdf\)/);
  assert.match(raw,/Attachment: student\.xlsx \(application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet\)/);
});

test('Signed agreement sends owner copy to admin first and parent copy separately',async()=>{
  const f=fakeGoogle();
  const mailer=await createAgreementMailerFromEnv(env,{fetchImpl:f.fetchImpl,nodemailerModule:fakeNodemailer()});
  await mailer({clientEmail:'parent@example.com',parentName:'Jane Parent',childName:'Alex Parent',pdf:Buffer.from('%PDF-demo'),filename:'agreement.pdf'});
  const sends=f.calls.filter(x=>x.url.includes('/messages/send'));
  assert.equal(sends.length,2);
  const owner=decodedRaw(sends[0]),parent=decodedRaw(sends[1]);
  assert.match(owner,/To: admin@targettutors\.co\.za/);
  assert.match(owner,/Subject: OWNER COPY - Signed Target Tutors 2026 Agreement/);
  assert.match(owner,/Attachment: agreement\.pdf/);
  assert.match(parent,/To: parent@example\.com/);
  assert.match(parent,/Attachment: agreement\.pdf/);
});

test('Gmail API access token is cached between multiple messages',async()=>{
  const f=fakeGoogle();
  const transport=await createGmailApiTransportFromEnv(env,{fetchImpl:f.fetchImpl,nodemailerModule:fakeNodemailer()});
  await transport.sendMail({to:'admin@targettutors.co.za',subject:'one',text:'one'});
  await transport.sendMail({to:'admin@targettutors.co.za',subject:'two',text:'two'});
  assert.equal(f.calls.filter(x=>x.url==='https://oauth2.googleapis.com/token').length,1);
  assert.equal(f.calls.filter(x=>x.url.includes('/messages/send')).length,2);
});
