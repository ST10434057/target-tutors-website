import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const root=process.cwd();
const logo=path.join(root,'public','site','assets','img','target-tutors-logo.png');
const expectedSha256='9b2f6728a6330f8796f9b573148cc1dbbf2e09aa2f337726c1c637e7552ee3fb';

const sha256=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');

test('v6.0.17 preserves the exact supplied Target Tutors logo asset',()=>{
  assert.equal(sha256(logo),expectedSha256);
});

test('all public website pages reference the cache-busted v6.0.17 logo',()=>{
  const dir=path.join(root,'public','site');
  const pages=fs.readdirSync(dir).filter(name=>name.endsWith('.html'));
  const branded=pages.filter(name=>fs.readFileSync(path.join(dir,name),'utf8').includes('target-tutors-logo.png'));
  assert.ok(branded.length>=10,'expected logo on the public website pages');
  for(const name of branded){
    const html=fs.readFileSync(path.join(dir,name),'utf8');
    assert.match(html,/assets\/img\/target-tutors-logo\.png\?v=6\.0\.17/);
  }
});

test('logo display rules crop only the supplied white canvas and do not stretch the artwork',()=>{
  const css=fs.readFileSync(path.join(root,'public','site','assets','css','styles.css'),'utf8');
  const mobile=fs.readFileSync(path.join(root,'public','site','assets','css','mobile.css'),'utf8');
  assert.match(css,/object-fit:cover/);
  assert.match(css,/object-position:center 38%/);
  assert.match(mobile,/object-fit:cover/);
});
