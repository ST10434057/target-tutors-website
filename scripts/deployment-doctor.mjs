const production=process.env.NODE_ENV==='production';
const issues=[];
const baseRequired=['NODE_ENV','APP_BASE_URL','DB_DRIVER','DB_HOST','DB_USER','DB_PASSWORD','DB_NAME','PORTAL_ENCRYPTION_KEY','SESSION_SECRET','PROTECTED_DOCUMENT_ROOT','AGREEMENT_ADMIN_EMAIL','APPLICATION_ADMIN_EMAIL'];
for(const k of baseRequired)if(production&&!process.env[k])issues.push(`missing ${k}`);
if(production&&process.env.DB_DRIVER!=='mariadb')issues.push('DB_DRIVER must be mariadb');
if(production&&!String(process.env.APP_BASE_URL||'').startsWith('https://'))issues.push('APP_BASE_URL must use https');
for(const k of ['PORTAL_ENCRYPTION_KEY','SESSION_SECRET'])if(process.env[k]&&process.env[k].length<32)issues.push(`${k} must be at least 32 chars`);
if(production&&!String(process.env.PROTECTED_DOCUMENT_ROOT||'').startsWith('/'))issues.push('PROTECTED_DOCUMENT_ROOT must be an absolute private path');
const transport=String(process.env.MAIL_TRANSPORT||'gmail-api').toLowerCase();
if(production&&transport==='gmail-api'){
  if(!process.env.GOOGLE_SERVICE_ACCOUNT_FILE&&!process.env.GOOGLE_SERVICE_ACCOUNT_JSON_B64)issues.push('missing GOOGLE_SERVICE_ACCOUNT_FILE or GOOGLE_SERVICE_ACCOUNT_JSON_B64');
  for(const k of ['GOOGLE_GMAIL_IMPERSONATE_USER','GOOGLE_GMAIL_FROM'])if(!process.env[k])issues.push(`missing ${k}`);
}
if(production&&transport==='google-relay')for(const k of ['GOOGLE_RELAY_FROM'])if(!process.env[k])issues.push(`missing ${k}`);
if(production&&transport==='graph')for(const k of ['MS_GRAPH_TENANT_ID','MS_GRAPH_CLIENT_ID','MS_GRAPH_CLIENT_SECRET','MS_GRAPH_SENDER'])if(!process.env[k])issues.push(`missing ${k}`);
if(production&&transport==='smtp')for(const k of ['SMTP_HOST','SMTP_PORT','SMTP_USER','SMTP_PASSWORD','SMTP_FROM'])if(!process.env[k])issues.push(`missing ${k}`);
if(production&&!['gmail-api','google-relay','graph','smtp'].includes(transport))issues.push('MAIL_TRANSPORT must be gmail-api, google-relay, graph or smtp');
if(process.env.GOOGLE_GMAIL_FROM&&String(process.env.GOOGLE_GMAIL_FROM).toLowerCase()!=='sender@timeshiftdigital.co.za')issues.push('GOOGLE_GMAIL_FROM should be sender@timeshiftdigital.co.za for the TimeShift central sender');
if(issues.length){console.error('WEBSITE DEPLOYMENT DOCTOR: FAIL');issues.forEach(x=>console.error(' - '+x));process.exit(1)}
console.log('WEBSITE DEPLOYMENT DOCTOR: PASS (config/source only; live Gmail API delivery still requires acceptance testing)');
