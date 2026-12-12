import test from 'node:test';
import assert from 'node:assert/strict';
import {hasEmailTransportConfig,createSmtpTransportFromEnv} from '../src/notifications/smtp.js';

test('DirectAdmin SMTP config is accepted',()=>{
  const env={MAIL_TRANSPORT:'smtp',SMTP_HOST:'aries.hkdns.host',SMTP_PORT:'465',SMTP_SECURE:'true',SMTP_USER:'sender@timeshiftdigital.co.za',SMTP_PASSWORD:'test-secret',SMTP_FROM:'Target Tutors via TimeShift Digital <sender@timeshiftdigital.co.za>'};
  assert.equal(hasEmailTransportConfig(env),true);
});

test('DirectAdmin SMTP uses TLS auth, central sender and client reply-to',async()=>{
  let transportOptions=null;let sent=null;
  const fake={createTransport(options){transportOptions=options;return {sendMail:async mail=>{sent=mail;return {accepted:[mail.to]}},verify:async()=>true};}};
  const env={MAIL_TRANSPORT:'smtp',SMTP_HOST:'aries.hkdns.host',SMTP_PORT:'465',SMTP_SECURE:'true',SMTP_HELO:'timeshiftdigital.co.za',SMTP_USER:'sender@timeshiftdigital.co.za',SMTP_PASSWORD:'test-secret',SMTP_FROM:'Target Tutors via TimeShift Digital <sender@timeshiftdigital.co.za>',MAIL_REPLY_TO:'admin@targettutors.co.za'};
  const tx=await createSmtpTransportFromEnv(env,{nodemailerModule:fake});
  await tx.sendMail({to:'admin@targettutors.co.za',subject:'Test',text:'Hello'});
  assert.equal(transportOptions.host,'aries.hkdns.host');
  assert.equal(transportOptions.port,465);
  assert.equal(transportOptions.secure,true);
  assert.deepEqual(transportOptions.auth,{user:'sender@timeshiftdigital.co.za',pass:'test-secret'});
  assert.equal(transportOptions.name,'timeshiftdigital.co.za');
  assert.equal(transportOptions.requireTLS,undefined);
  assert.equal(sent.from,'Target Tutors via TimeShift Digital <sender@timeshiftdigital.co.za>');
  assert.equal(sent.replyTo,'admin@targettutors.co.za');
});
