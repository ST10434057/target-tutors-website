import {createMailTransportFromEnv} from '../src/notifications/smtp.js';

try{
  const transport=await createMailTransportFromEnv(process.env);
  await transport.verify();
  console.log(`MAIL VERIFY: PASS (${transport.kind}; sender ${transport.sender||'configured'})`);
}catch(err){
  console.error('MAIL VERIFY: FAIL');
  console.error(String(err?.message||err));
  process.exit(1);
}
