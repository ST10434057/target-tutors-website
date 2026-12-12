import {randomToken,passwordHash} from '../src/security/crypto.js';
import {MariaDbStore} from '../src/store/mariadb.js';
const email=String(process.env.HQ_BOOTSTRAP_EMAIL||'').trim().toLowerCase();
const password=String(process.env.HQ_BOOTSTRAP_PASSWORD||'');
if(!email.includes('@'))throw new Error('HQ_BOOTSTRAP_EMAIL required');
if(password.length<12)throw new Error('HQ_BOOTSTRAP_PASSWORD must be at least 12 characters');
const driver=String(process.env.DB_DRIVER||'sqlite').toLowerCase();
let store;
if(driver==='mariadb')store=await MariaDbStore.fromEnv(process.env);
else if(driver==='sqlite'){const {SqliteStore}=await import('../src/store/sqlite.js');store=SqliteStore.fromEnv(process.env);}
else throw new Error('HQ bootstrap requires DB_DRIVER=sqlite or mariadb');
try{
  const existing=await store.findUserByEmail(email);
  if(existing){console.log('HQ bootstrap skipped: account already exists');process.exitCode=0;}
  else{const id=randomToken(12);await store.createUser({id,role:'hq',email,passwordHash:passwordHash(password),status:'active',isTutor:String(process.env.HQ_BOOTSTRAP_IS_TUTOR||'true').toLowerCase()!=='false'});console.log(`HQ bootstrap created: ${email}`);}
}finally{if(typeof store.close==='function')store.close();}
