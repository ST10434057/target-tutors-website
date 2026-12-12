import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const root=process.cwd();
const sha256=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const expected={
  'slide1L.jpg':'1d3b8d3dc69ef1ea9354030a934d07a4ff600b1c3e4b07911fda4fa4d77e3d71',
  'slide2L.jpg':'198b69f7ba6038ce8b8903b2b7af717528f56f045504fa4f4aeae5a1ab1f0384',
  'slide3L.jpg':'2dbdb745dd768df88bcffe55b5c2771c23e7c97007a7ba6f97b33756db99aa98',
  'slide4L.jpg':'e65d917a332b6c607cd895230c9d632bdf8e1ef41217a4ae0f8fe2ff9ff7c503',
  'slide5L.jpg':'a4f42045bcd4d3b1d7102850ab0218413fd569405de6b47e310c97be166dbe16',
  'slide6L.jpg':'fdd84dd3bc7bda7825d84504edebd947d5bcdec2e2b7d82b1bf20c9c9a3ed527'
};

test('v6.0.16 carries the six exact slideshow images used by the original homepage',()=>{
  const dir=path.join(root,'public','site','assets','img','slideshow');
  for(const [name,hash] of Object.entries(expected)) assert.equal(sha256(path.join(dir,name)),hash,name);
});

test('homepage wires all six restored images into an accessible modern slideshow',()=>{
  const html=fs.readFileSync(path.join(root,'public','site','index.html'),'utf8');
  assert.match(html,/data-hero-slider/);
  for(const name of Object.keys(expected)) assert.match(html,new RegExp(`slideshow/${name.replace('.','\\.')}`));
  assert.equal((html.match(/class="hero-slide(?: is-active)?"/g)||[]).length,6);
  assert.equal((html.match(/data-slide-to=/g)||[]).length,6);
  assert.match(html,/data-slide-pause/);
  assert.doesNotMatch(html,/slideOpening\.jpg/i);
});

test('legacy slideshow is implemented without restoring obsolete jQuery or Nivo dependencies',()=>{
  const html=fs.readFileSync(path.join(root,'public','site','index.html'),'utf8');
  const js=fs.readFileSync(path.join(root,'public','site','assets','js','main.js'),'utf8');
  assert.doesNotMatch(html,/jquery|nivo/i);
  assert.doesNotMatch(js,/\$\(|nivoSlider/i);
  assert.match(js,/data-hero-slider/);
});

test('Contact Us visible fields are outside the off-screen honeypot container',()=>{
  const html=fs.readFileSync(path.join(root,'public','site','contact.html'),'utf8');
  assert.match(html,/<div class="honeypot"[^>]*>.*?name="website".*?<\/div><h2>Contact Us<\/h2>/s);
  assert.doesNotMatch(html,/left:-9999px[^>]*>.*?<h2>Contact Us<\/h2>/s);
});
