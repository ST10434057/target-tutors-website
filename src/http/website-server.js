import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha256 } from '../security/crypto.js';
import { securityHeaders, isSameOrigin, readJson, json, requestIp } from '../security/http.js';
import { SlidingWindowLimiter } from '../security/rate-limit.js';
import { MemoryStore } from '../store/memory.js';
import { MariaDbStore } from '../store/mariadb.js';
import { createBusinessRouter } from './business-routes.js';
import { createAgreementMailerFromEnv, createApplicationMailerFromEnv, hasEmailTransportConfig } from '../notifications/smtp.js';
import { createSignedPublicAgreement } from '../agreements/public-service.js';
import { AGREEMENT_VERSION, AGREEMENT_DOCUMENT_SHA256, AGREEMENT_SOURCE_TEXT } from '../agreements/template.js';
import { readProtectedDocument } from '../documents/storage.js';

const VERSION = '6.0.23';
const here = path.dirname(fileURLToPath(import.meta.url));
const publicRoot = path.resolve(here, '../../public');
const siteRoot = path.join(publicRoot, 'site');
const pageNames = new Set([
  'about',
  'tutors',
  'how-it-works',
  'packages',
  'student-application',
  'become-a-tutor',
  'resources',
  'contact',
  'agreement'
]);

function safeFile(root, relative) {
  const raw = String(relative || '');
  if (raw.includes('\0')) return null;
  const full = path.resolve(root, raw.replace(/^\/+/, ''));
  return full === root || full.startsWith(`${root}${path.sep}`) ? full : null;
}

function sendFile(res, file, { cache = 'no-cache', status = 200, head = false } = {}) {
  if (!file || !file.startsWith(publicRoot) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    return json(res, 404, { error: 'not_found' });
  }
  const ext = path.extname(file).toLowerCase();
  const types = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.txt': 'text/plain; charset=utf-8',
    '.xml': 'application/xml; charset=utf-8',
    '.webmanifest': 'application/manifest+json; charset=utf-8'
  };
  const stat = fs.statSync(file);
  res.writeHead(status, {
    'content-type': types[ext] || 'application/octet-stream',
    'cache-control': cache,
    'content-length': stat.size
  });
  if (head) return res.end();
  fs.createReadStream(file).pipe(res);
}

function redirect(res, location, status = 308) {
  const body = Buffer.from(`Redirecting to ${location}`);
  res.writeHead(status, {
    location,
    'content-type': 'text/plain; charset=utf-8',
    'content-length': body.length,
    'cache-control': 'no-store'
  });
  res.end(body);
}

function sendPdf(res, buffer, filename) {
  res.writeHead(200, {
    'content-type': 'application/pdf',
    'content-disposition': `attachment; filename="${String(filename).replace(/[^A-Za-z0-9._-]/g, '-')}"`,
    'content-length': buffer.length,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff'
  });
  res.end(buffer);
}

function decodedPathname(u) {
  try {
    const p = decodeURIComponent(u.pathname);
    if (p.includes('\0')) throw new Error('invalid_path');
    return p;
  } catch {
    throw Object.assign(new Error('invalid_path'), { status: 400 });
  }
}

export async function createWebsiteApp({ env = process.env, store } = {}) {
  const production = env.NODE_ENV === 'production';
  const base = env.APP_BASE_URL || 'http://127.0.0.1:3000';
  let db = store;
  if (!db) {
    const driver = String(env.DB_DRIVER || (production ? 'sqlite' : 'memory')).toLowerCase();
    if (driver === 'mariadb') db = await MariaDbStore.fromEnv(env);
    else if (driver === 'sqlite') {
      const { SqliteStore } = await import('../store/sqlite.js');
      db = SqliteStore.fromEnv(env);
    } else if (driver === 'memory') db = new MemoryStore();
    else throw new Error('unsupported_db_driver');
  }
  const publicLimiter = new SlidingWindowLimiter({ windowMs: 10 * 60 * 1000, max: 50 });
  const hasMail = hasEmailTransportConfig(env);

  if (production && !hasMail) throw new Error('website_requires_email_transport');

  const mailer = hasMail ? await createAgreementMailerFromEnv(env) : null;
  const applicationMailer = hasMail ? await createApplicationMailerFromEnv(env) : null;
  const documentRoot = env.PROTECTED_DOCUMENT_ROOT || path.resolve(process.cwd(), 'private', 'target-tutors-documents');
  const trustedProxyIps = String(env.TRUSTED_PROXY_IPS || '127.0.0.1,::1').split(',').map(x => x.trim()).filter(Boolean);
  const denyAuth = async () => { throw Object.assign(new Error('not_found'), { status: 404 }); };
  const business = createBusinessRouter({ store: db, auth: denyAuth, env, appBaseUrl: base, publicLimiter, applicationMailer });

  const server = http.createServer(async (req, res) => {
    try {
      for (const [k, v] of Object.entries(securityHeaders({ production }))) res.setHeader(k, v);

      let u;
      try { u = new URL(req.url, base); }
      catch { return json(res, 400, { error: 'invalid_url' }); }
      const pathname = decodedPathname(u);
      const isRead = req.method === 'GET' || req.method === 'HEAD';
      const head = req.method === 'HEAD';

      // SEO canonical host: consolidate www onto the configured production origin.
      if (production && isRead) {
        const canonical = new URL(base);
        const requestHost = String(req.headers.host || '').split(':')[0].toLowerCase();
        if (requestHost === `www.${canonical.hostname.toLowerCase()}`) {
          return redirect(res, `${canonical.origin}${pathname}${u.search}`);
        }
      }

      if (isRead && pathname === '/health') {
        if (head) { res.writeHead(200, { 'cache-control': 'no-store' }); return res.end(); }
        return json(res, 200, { ok: true, service: 'target-tutors-website', version: VERSION, storage: db.storageKind || 'memory' });
      }
      if (req.method === 'GET' && pathname === '/api/public/config') {
        return json(res, 200, { brand: 'Target Tutors', websiteOnly: true, version: VERSION });
      }
      if (req.method === 'GET' && pathname === '/api/public/agreement-template') {
        return json(res, 200, {
          version: AGREEMENT_VERSION,
          documentSha256: AGREEMENT_DOCUMENT_SHA256,
          title: 'Target Tutors Parent and Student Agreement 2026',
          sourceText: AGREEMENT_SOURCE_TEXT
        });
      }
      if (req.method === 'POST' && pathname === '/api/public/agreements/sign') {
        const clientIp = requestIp(req, { trustedProxyIps });
        const lim = publicLimiter.hit(`agreement:${clientIp || 'unknown'}`);
        if (!lim.allowed) return json(res, 429, { error: 'too_many_attempts' }, { 'retry-after': String(Math.ceil(lim.retryAfterMs / 1000)) });
        if (!isSameOrigin(req, base)) return json(res, 403, { error: 'origin' });
        const body = await readJson(req, { limit: 256 * 1024 });
        if (String(body.website || '').trim()) return json(res, 202, { ok: true });
        const created = await createSignedPublicAgreement({
          body,
          ipHash: sha256(`${env.SESSION_SECRET}|${clientIp}`),
          userAgentHash: sha256(req.headers['user-agent'] || ''),
          storageRoot: documentRoot
        });
        await db.createWebsiteAgreement(created.record);
        let emailStatus = mailer ? 'pending' : 'not_configured';
        if (mailer) {
          try {
            await mailer({
              clientEmail: created.record.details.email,
              parentName: created.record.details.parentName,
              childName: `${created.record.details.childName} ${created.record.details.childSurname}`,
              pdf: created.pdf,
              filename: `Target-Tutors-2026-Agreement-${created.record.details.childName}-${created.record.details.childSurname}.pdf`
            });
            emailStatus = 'sent';
            await db.updateWebsiteAgreement(created.record.id, { emailStatus: 'sent', emailError: null });
          } catch (err) {
            emailStatus = 'failed';
            await db.updateWebsiteAgreement(created.record.id, { emailStatus: 'failed', emailError: String(err?.message || err).slice(0, 500) });
            console.error('Agreement email failed', err);
          }
        }
        return json(res, 201, {
          ok: true,
          agreementId: created.record.id,
          signedAt: created.record.signedAt,
          emailStatus,
          downloadUrl: `/api/public/agreements/download/${created.downloadToken}`
        });
      }

      const agreementDownload = pathname.match(/^\/api\/public\/agreements\/download\/([A-Za-z0-9_-]{30,})$/);
      if (req.method === 'GET' && agreementDownload) {
        const record = await db.findWebsiteAgreementByDownloadTokenHash(sha256(agreementDownload[1]));
        if (!record || Date.now() > Number(record.downloadExpiresAt)) return json(res, 404, { error: 'not_found' });
        const pdf = await readProtectedDocument({ root: documentRoot, storageKey: record.pdfStorageKey });
        return sendPdf(res, pdf, `Target-Tutors-2026-Agreement-${record.details.childName}-${record.details.childSurname}.pdf`);
      }

      // Search-engine and browser discovery files are intentionally served at the site root.
      const rootPublicFiles = new Map([
        ['/robots.txt', 'robots.txt'],
        ['/sitemap.xml', 'sitemap.xml'],
        ['/favicon.ico', 'favicon.ico'],
        ['/favicon-16x16.png', 'favicon-16x16.png'],
        ['/favicon-32x32.png', 'favicon-32x32.png'],
        ['/favicon-48x48.png', 'favicon-48x48.png'],
        ['/apple-touch-icon.png', 'apple-touch-icon.png'],
        ['/android-chrome-192x192.png', 'android-chrome-192x192.png'],
        ['/android-chrome-512x512.png', 'android-chrome-512x512.png'],
        ['/site.webmanifest', 'site.webmanifest']
      ]);
      if (isRead && rootPublicFiles.has(pathname)) {
        const longCache = pathname.endsWith('.png') || pathname.endsWith('.ico');
        return sendFile(res, path.join(siteRoot, rootPublicFiles.get(pathname)), { cache: longCache ? 'public, max-age=604800' : 'public, max-age=3600', head });
      }

      // Permanent redirects for URLs from the previous ASP website.
      // Google and old bookmarks can keep these URLs for a while after migration;
      // redirecting them preserves SEO signals and prevents visitors landing on a 404.
      const legacyPageRedirects = new Map([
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
        ['/tmstuapp.htm', '/student-application.html'],
        ['/TMTutorApp.htm', '/become-a-tutor.html'],
        ['/tmtutorapp.htm', '/become-a-tutor.html'],
        ['/thankyou.asp', '/contact.html'],
        ['/thankyou-tutor.asp', '/become-a-tutor.html']
      ]);
      if (isRead && legacyPageRedirects.has(pathname)) {
        return redirect(res, legacyPageRedirects.get(pathname), 301);
      }

      // Public website. Keep /index.html as a compatibility redirect so stale/cached links never break Home.
      if (isRead && pathname === '/index.html') return redirect(res, '/');
      if (isRead && pathname === '/') return sendFile(res, path.join(siteRoot, 'index.html'), { head });
      if (isRead && (pathname === '/portal/' || pathname === '/portal')) {
        return sendFile(res, path.join(siteRoot, 'portal-coming-soon.html'), { head });
      }

      // Canonical .html pages plus friendly extensionless aliases.
      const htmlMatch = pathname.match(/^\/([a-z0-9-]+)\.html$/);
      if (isRead && htmlMatch && pageNames.has(htmlMatch[1])) {
        return sendFile(res, safeFile(siteRoot, pathname), { head });
      }
      const aliasMatch = pathname.match(/^\/([a-z0-9-]+)\/?$/);
      if (isRead && aliasMatch && pageNames.has(aliasMatch[1])) return redirect(res, `/${aliasMatch[1]}.html`);

      if (isRead && pathname.startsWith('/assets/')) {
        return sendFile(res, safeFile(siteRoot, pathname), { cache: 'public, max-age=86400', head });
      }

      if (['/api/contact', '/api/student-application', '/api/tutor-application'].includes(pathname)) {
        const handled = await business(req, res, u);
        if (handled !== false) return;
      }
      if (pathname.startsWith('/api/')) return json(res, 404, { error: 'not_found' });

      // Branded 404 for normal browser navigation instead of exposing a raw JSON error page.
      if (isRead) {
        const notFound = path.join(siteRoot, '404.html');
        if (fs.existsSync(notFound)) return sendFile(res, notFound, { status: 404, head });
      }
      return json(res, 404, { error: 'not_found' });
    } catch (e) {
      const status = Number(e.status) || 500;
      if (status >= 500) console.error(e);
      return json(res, status, { error: status >= 500 ? 'internal_error' : e.message });
    }
  });

  return { server, store: db };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { server } = await createWebsiteApp();
  server.listen(Number(process.env.PORT || 3000));
}
