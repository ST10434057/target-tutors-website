import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root=process.cwd();
const styles=fs.readFileSync(path.join(root,'public/site/assets/css/styles.css'),'utf8');
const mobile=fs.readFileSync(path.join(root,'public/site/assets/css/mobile.css'),'utf8');
const index=fs.readFileSync(path.join(root,'public/site/index.html'),'utf8');
const agreement=fs.readFileSync(path.join(root,'public/site/assets/css/agreement.css'),'utf8');

test('desktop/tablet slideshow preserves the complete source image',()=>{
  assert.match(styles,/\.hero-slide\{[^}]*object-fit:contain/s);
  assert.match(mobile,/@media\(max-width:1120px\)[\s\S]*aspect-ratio:1170\/370/);
  assert.match(mobile,/@media\(max-width:1120px\)[\s\S]*object-fit:contain!important/);
});

test('phone slideshow is larger while preserving the full vertical image and heads',()=>{
  assert.match(mobile,/@media\(max-width:760px\)[\s\S]*height:clamp\(138px,36vw,160px\)/);
  assert.match(mobile,/@media\(max-width:760px\)[\s\S]*object-fit:cover!important/);
  assert.match(mobile,/@media\(max-width:760px\)[\s\S]*object-position:center top!important/);
  assert.match(mobile,/hero-slide:nth-child\(6\).*55% top/);
});

test('tablet and phone hero separates the image frame from copy',()=>{
  assert.match(mobile,/@media\(max-width:1120px\)[\s\S]*\.hero\{height:auto;min-height:0;display:block/);
  assert.match(mobile,/\.hero-slides\{position:relative;[^}]*aspect-ratio:1170\/370/s);
  assert.match(mobile,/\.hero:before,\.hero:after\{display:none\}/);
});

test('mobile controls avoid Safari form auto zoom and narrow viewport overflow',()=>{
  assert.match(mobile,/\.field input,\.field select,\.field textarea\{font-size:16px!important/);
  assert.match(mobile,/@media\(max-width:360px\)/);
  assert.match(styles,/overflow-x:clip/);
});

test('public pages use viewport-fit cover and v6.0.21 assets',()=>{
  const dir=path.join(root,'public/site');
  for(const name of fs.readdirSync(dir).filter(n=>n.endsWith('.html'))){
    const html=fs.readFileSync(path.join(dir,name),'utf8');
    assert.match(html,/viewport-fit=cover/,name);
    if(html.includes('/assets/css/styles.css')) assert.match(html,/styles\.css\?v=6\.0\.21/,name);
    if(html.includes('/assets/js/main.js')) assert.match(html,/main\.js\?v=6\.0\.21/,name);
  }
});

test('agreement has dedicated responsive hardening',()=>{
  assert.match(agreement,/v6\.0\.21 — agreement phone\/tablet hardening/);
  assert.match(agreement,/@media\(max-width:430px\)/);
});

test('homepage still uses all six automatic slideshow images',()=>{
  const count=(index.match(/class="hero-slide(?: |")/g)||[]).length;
  assert.equal(count,6);
  assert.doesNotMatch(index,/Pause|Previous slide|Next slide/);
});
