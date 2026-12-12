import test from 'node:test';
import assert from 'node:assert/strict';
import {hasEmailTransportConfig,createGoogleRelayTransportFromEnv} from '../src/notifications/smtp.js';

test('Google Workspace relay config is accepted without mailbox credentials',()=>{
  const env={MAIL_TRANSPORT:'google-relay',GOOGLE_RELAY_FROM:'sender@timeshiftdigital.co.za'};
  assert.equal(hasEmailTransportConfig(env),true);
});

test('Google relay uses TLS, no SMTP auth, central sender and client reply-to',async()=>{
  let transportOptions=null;let sent=null;
  const fake={createTransport(options){transportOptions=options;return {sendMail:async mail=>{sent=mail;return {accepted:[mail.to]}},verify:async()=>true};}};
  const env={MAIL_TRANSPORT:'google-relay',GOOGLE_RELAY_FROM:'sender@timeshiftdigital.co.za',GOOGLE_RELAY_HOST:'smtp-relay.gmail.com',GOOGLE_RELAY_PORT:'587',GOOGLE_RELAY_HELO:'timeshiftdigital.co.za',MAIL_FROM_NAME:'Target Tutors via TimeShift Digital',MAIL_REPLY_TO:'admin@targettutors.co.za'};
  const tx=await createGoogleRelayTransportFromEnv(env,{nodemailerModule:fake});
  await tx.sendMail({to:'admin@targettutors.co.za',subject:'Test',text:'Hello'});
  assert.equal(transportOptions.host,'smtp-relay.gmail.com');
  assert.equal(transportOptions.port,587);
  assert.equal(transportOptions.requireTLS,true);
  assert.equal(transportOptions.auth,undefined);
  assert.equal(transportOptions.name,'timeshiftdigital.co.za');
  assert.equal(sent.from,'Target Tutors via TimeShift Digital <sender@timeshiftdigital.co.za>');
  assert.equal(sent.replyTo,'admin@targettutors.co.za');
});
