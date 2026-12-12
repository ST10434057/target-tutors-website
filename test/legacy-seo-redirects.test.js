import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createWebsiteApp } from '../src/http/website-server.js';
import { MemoryStore } from '../src/store/memory.js';

async function withWebsite(fn) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tt-legacy-seo-'));
  const { server } = await createWebsiteApp({
    env: {
      NODE_ENV: 'development',
      APP_BASE_URL: 'http://127.0.0.1:3000',
      SESSION_SECRET: 's'.repeat(40),
      PORTAL_ENCRYPTION_KEY: 'e'.repeat(40),
      PROTECTED_DOCUMENT_ROOT: dir
    },
    store: new MemoryStore()
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try { await fn(base); }
  finally {
    await new Promise(resolve => server.close(resolve));
    await fs.rm(dir, { recursive: true, force: true });
  }
}

const redirects = new Map([
  ['/index.asp', '/'],
  ['/target-tutors-jhb', '/about.html'],
  ['/target-tutors-jhb.asp', '/about.html'],
  ['/targettutors-fees', '/packages.html'],
  ['/targettutors-fees.asp', '/packages.html'],
  ['/targettutors-how', '/how-it-works.html'],
  ['/targettutors-how.asp', '/how-it-works.html'],
  ['/targettutors-resources', '/resources.html'],
  ['/targettutors-resources.asp', '/resources.html'],
  ['/targettutors-signup', '/student-application.html'],
  ['/targettutors-signup.asp', '/student-application.html'],
  ['/targettutors-tutors', '/tutors.html'],
  ['/targettutors-tutors.asp', '/tutors.html'],
  ['/targettutors-enquiry', '/contact.html'],
  ['/targettutors-enquiry.asp', '/contact.html'],
  ['/tutor-application-jhb', '/become-a-tutor.html'],
  ['/tutor-application-jhb.asp', '/become-a-tutor.html'],
  ['/TMStuApp.htm', '/student-application.html'],
  ['/TMTutorApp.htm', '/become-a-tutor.html'],
  ['/thankyou.asp', '/contact.html'],
  ['/thankyou-tutor.asp', '/become-a-tutor.html']
]);

test('legacy ASP and old indexed URLs permanently redirect to their modern equivalents', () => withWebsite(async base => {
  for (const [oldPath, newPath] of redirects) {
    const response = await fetch(base + oldPath, { redirect: 'manual' });
    assert.equal(response.status, 301, `${oldPath} should be a permanent redirect`);
    assert.equal(response.headers.get('location'), newPath, `${oldPath} points to wrong modern page`);
    const destination = await fetch(base + newPath);
    assert.equal(destination.status, 200, `${newPath} is not healthy`);
  }
}));
