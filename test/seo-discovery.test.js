import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve('public/site');

test('favicon and Google discovery files exist and homepage has canonical SEO metadata', () => {
  for (const f of ['favicon.ico','favicon-48x48.png','apple-touch-icon.png','site.webmanifest','robots.txt','sitemap.xml']) {
    assert.ok(fs.existsSync(path.join(root,f)), `${f} missing`);
  }
  const home = fs.readFileSync(path.join(root,'index.html'),'utf8');
  assert.match(home, /rel="canonical" href="https:\/\/targettutors\.co\.za\/"/);
  assert.match(home, /rel="icon"[^>]+favicon-48x48\.png/);
  assert.match(home, /application\/ld\+json/);
  assert.match(home, /EducationalOrganization/);
  const robots = fs.readFileSync(path.join(root,'robots.txt'),'utf8');
  assert.match(robots, /Sitemap: https:\/\/targettutors\.co\.za\/sitemap\.xml/);
  const sitemap = fs.readFileSync(path.join(root,'sitemap.xml'),'utf8');
  assert.match(sitemap, /https:\/\/targettutors\.co\.za\/about\.html/);
});

test('website server contains root discovery routes and canonical www redirect', () => {
  const server = fs.readFileSync(path.resolve('src/http/website-server.js'),'utf8');
  for (const route of ['/robots.txt','/sitemap.xml','/favicon.ico','/site.webmanifest']) assert.ok(server.includes(`['${route}'`), `${route} route missing`);
  assert.match(server, /www\.\$\{canonical\.hostname/);
  assert.match(server, /canonical\.origin/);
});
