const production=process.env.NODE_ENV==='production';
const issues=[];
const baseRequired=['NODE_ENV','APP_BASE_URL','DB_DRIVER','DB_HOST','DB_USER','DB_PASSWORD','DB_NAME','PORTAL_ENCRYPTION_KEY','SESSION_SECRET','PROTECTED_DOCUMENT_ROOT','AGREEMENT_ADMIN_EMAIL','APPLICATION_ADMIN_EMAIL'];
for(const k of baseRequired)if(production&&!process.env[k])issues.push(`missing ${k}`);
if(production&&process.env.DB_DRIVER!=='mariadb')issues.push('DB_DRIVER must be mariadb');
if(production&&!String(process.env.APP_BASE_URL||'').startsWith('https://'))issues.push('APP_BASE_URL must use https');
for(const k of ['PORTAL_ENCRYPTION_KEY','SESSION_SECRET'])if(process.env[k]&&process.env[k].length<32)issues.push(`${k} must be at least 32 chars`);
if(production&&!String(process.env.PROTECTED_DOCUMENT_ROOT||'').startsWith('/'))issues.push('PROTECTED_DOCUMENT_ROOT must be an absolute private path');
const transport=String(process.env.MAIL_TRANSPORT||'graph').toLowerCase();
if(production&&transport==='graph')for(const k of ['MS_GRAPH_TENANT_ID','MS_GRAPH_CLIENT_ID','MS_GRAPH_CLIENT_SECRET','MS_GRAPH_SENDER'])if(!process.env[k])issues.push(`missing ${k}`);
if(production&&transport==='smtp')for(const k of ['SMTP_HOST','SMTP_PORT','SMTP_USER','SMTP_PASSWORD','SMTP_FROM'])if(!process.env[k])issues.push(`missing ${k}`);
if(production&&!['graph','smtp'].includes(transport))issues.push('MAIL_TRANSPORT must be graph or smtp');
if(process.env.MS_GRAPH_SENDER&&String(process.env.MS_GRAPH_SENDER).toLowerCase()!=='admin@targettutors.co.za')issues.push('MS_GRAPH_SENDER should be admin@targettutors.co.za for the Target Tutors website');
if(issues.length){console.error('WEBSITE DEPLOYMENT DOCTOR: FAIL');issues.forEach(x=>console.error(' - '+x));process.exit(1)}
console.log('WEBSITE DEPLOYMENT DOCTOR: PASS (config/source only; live DB/Microsoft Graph delivery still requires acceptance testing)');
