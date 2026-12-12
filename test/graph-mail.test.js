import test from 'node:test';
import assert from 'node:assert/strict';
import {createApplicationMailerFromEnv,createAgreementMailerFromEnv,createGraphTransportFromEnv,hasEmailTransportConfig} from '../src/notifications/smtp.js';

const env={MAIL_TRANSPORT:'graph',MS_GRAPH_TENANT_ID:'tenant-123',MS_GRAPH_CLIENT_ID:'client-123',MS_GRAPH_CLIENT_SECRET:'secret-123',MS_GRAPH_SENDER:'admin@targettutors.co.za',APPLICATION_ADMIN_EMAIL:'admin@targettutors.co.za',AGREEMENT_ADMIN_EMAIL:'admin@targettutors.co.za'};
function fakeGraph(){
  const calls=[];
  const fetchImpl=async(url,opts={})=>{
    calls.push({url:String(url),opts});
    if(String(url).includes('/oauth2/v2.0/token'))return new Response(JSON.stringify({access_token:'token-abc',expires_in:3600}),{status:200,headers:{'content-type':'application/json'}});
    if(String(url).includes('/sendMail'))return new Response('',{status:202});
    return new Response('not found',{status:404});
  };
  return {calls,fetchImpl};
}

test('Microsoft Graph configuration is accepted without SMTP password',()=>{assert.equal(hasEmailTransportConfig(env),true);assert.equal(hasEmailTransportConfig({...env,MS_GRAPH_CLIENT_SECRET:''}),false)});

test('Graph application mail goes from admin mailbox to admin with PDF and XLSX attachments',async()=>{
  const f=fakeGraph();const mailer=await createApplicationMailerFromEnv(env,{fetchImpl:f.fetchImpl});
  await mailer({kind:'student',applicantName:'Alex Learner',applicationId:'app1',pdf:Buffer.from('%PDF-demo'),xlsx:Buffer.from('PK-demo'),pdfFilename:'student.pdf',xlsxFilename:'student.xlsx'});
  assert.equal(f.calls.length,2);
  assert.match(f.calls[0].url,/login\.microsoftonline\.com\/tenant-123\/oauth2\/v2\.0\/token$/);
  assert.match(f.calls[1].url,/graph\.microsoft\.com\/v1\.0\/users\/admin%40targettutors\.co\.za\/sendMail$/);
  const body=JSON.parse(f.calls[1].opts.body);
  assert.equal(body.message.toRecipients[0].emailAddress.address,'admin@targettutors.co.za');
  assert.equal(body.message.attachments.length,2);
  assert.equal(body.message.attachments[0].name,'student.pdf');
  assert.equal(body.message.attachments[1].name,'student.xlsx');
  assert.equal(body.saveToSentItems,true);
});

test('Graph agreement mail sends owner copy to admin then client copy',async()=>{
  const f=fakeGraph();const mailer=await createAgreementMailerFromEnv(env,{fetchImpl:f.fetchImpl});
  await mailer({clientEmail:'parent@example.com',parentName:'Jane Parent',childName:'Alex Parent',pdf:Buffer.from('%PDF-demo'),filename:'agreement.pdf'});
  const sendCalls=f.calls.filter(x=>x.url.includes('/sendMail'));
  assert.equal(sendCalls.length,2);
  const owner=JSON.parse(sendCalls[0].opts.body),client=JSON.parse(sendCalls[1].opts.body);
  assert.equal(owner.message.toRecipients[0].emailAddress.address,'admin@targettutors.co.za');
  assert.equal(client.message.toRecipients[0].emailAddress.address,'parent@example.com');
  assert.equal(owner.message.attachments[0].name,'agreement.pdf');
});

test('Graph token is cached between messages',async()=>{
  const f=fakeGraph();const transport=createGraphTransportFromEnv(env,{fetchImpl:f.fetchImpl});
  await transport.sendMail({to:'admin@targettutors.co.za',subject:'1',text:'one'});
  await transport.sendMail({to:'admin@targettutors.co.za',subject:'2',text:'two'});
  assert.equal(f.calls.filter(x=>x.url.includes('/token')).length,1);
  assert.equal(f.calls.filter(x=>x.url.includes('/sendMail')).length,2);
});
