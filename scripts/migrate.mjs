import fs from 'node:fs/promises';
import path from 'node:path';
const driver=String(process.env.DB_DRIVER||'sqlite').toLowerCase();
if(driver==='sqlite'){console.log('MIGRATIONS: NOT REQUIRED (SQLite data-file mode manages its own store schema)');process.exit(0);}
if(driver!=='mariadb')throw new Error('DB_DRIVER must be sqlite or mariadb');
const required=['DB_HOST','DB_USER','DB_PASSWORD','DB_NAME'];for(const k of required)if(!process.env[k])throw new Error(`missing ${k}`);
const {createConnection}=await import('mysql2/promise');
const conn=await createConnection({host:process.env.DB_HOST,port:Number(process.env.DB_PORT||3306),user:process.env.DB_USER,password:process.env.DB_PASSWORD,database:process.env.DB_NAME,multipleStatements:true,charset:'utf8mb4'});
try{const files=(await fs.readdir('migrations')).filter(x=>x.endsWith('.sql')).sort();for(const f of files){console.log(`Applying ${f}`);await conn.query(await fs.readFile(path.join('migrations',f),'utf8'));}console.log('MIGRATIONS: COMPLETE');}finally{await conn.end();}
