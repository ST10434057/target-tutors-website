import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const here=path.dirname(fileURLToPath(import.meta.url));
const root=path.resolve(here,'..');

async function read(rel){return fs.readFile(path.join(root,rel),'utf8');}

test('shared site header implements TS005 auto-hide and top-edge reveal behaviour',async()=>{
  const [css,js]=await Promise.all([
    read('public/site/assets/css/styles.css'),
    read('public/site/assets/js/main.js')
  ]);
  assert.match(css,/\.site-header\.is-auto-hidden\{[^}]*translateY\(calc\(-100% - 8px\)\)/);
  assert.match(js,/window\.addEventListener\('scroll'/);
  assert.match(js,/document\.addEventListener\('mousemove'/);
  assert.match(js,/event\.clientY<=TOP_REVEAL_ZONE/);
  assert.match(js,/lastDirection='down'/);
  assert.match(js,/lastDirection='up'/);
  assert.match(js,/menuIsOpen\(\)/);
  assert.match(js,/:focus-within/);
});

test('public pages cache-bust the changed shared header assets',async()=>{
  const pages=(await fs.readdir(path.join(root,'public/site'))).filter(name=>name.endsWith('.html'));
  for(const page of pages){
    const html=await read(`public/site/${page}`);
    if(html.includes('assets/css/styles.css'))assert.match(html,/assets\/css\/styles\.css\?v=6\.0\.23/);
    if(html.includes('assets/css/mobile.css'))assert.match(html,/assets\/css\/mobile\.css\?v=6\.0\.23/);
    if(html.includes('assets/js/main.js'))assert.match(html,/assets\/js\/main\.js\?v=6\.0\.23/);
  }
});
