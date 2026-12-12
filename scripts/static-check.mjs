import fs from 'node:fs';import path from 'node:path';const bad=[];
function walk(d){for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name);if(e.isDirectory())walk(p);else if(/\.(js|mjs)$/.test(e.name)){const s=fs.readFileSync(p,'utf8');if(/\beval\s*\(/.test(s))bad.push(`${p}: eval()`);if(/child_process/.test(s))bad.push(`${p}: child_process import`);if(/password\s*[:=]\s*['"][^'"]+['"]/.test(s))bad.push(`${p}: possible hard-coded password`)}}}
walk('src');if(bad.length){console.error(bad.join('\n'));process.exit(1)}console.log('STATIC CHECK: PASS');
