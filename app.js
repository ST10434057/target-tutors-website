'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { URL } = require('url');
const { spawn } = require('child_process');

const VERSION = '2.2.0-target-tutors-plesk-passenger-fix';
const EXPECTED_HOST = 'target-tutors-preview.timeshiftdigital.co.za';
const ROOT = __dirname;
const SITE = path.join(ROOT, 'site');
const SUBMISSIONS = path.join(ROOT, 'data', 'submissions');
const PORT = Number(process.env.PORT || 3000);
const MAIL_TO = process.env.MAIL_TO || 'admin@targettutors.co.za';

fs.mkdirSync(SUBMISSIONS, { recursive: true });

const mime = {
  '.html':'text/html; charset=utf-8',
  '.css':'text/css; charset=utf-8',
  '.js':'application/javascript; charset=utf-8',
  '.json':'application/json; charset=utf-8',
  '.png':'image/png',
  '.jpg':'image/jpeg',
  '.jpeg':'image/jpeg',
  '.webp':'image/webp',
  '.svg':'image/svg+xml',
  '.ico':'image/x-icon',
  '.pdf':'application/pdf',
  '.txt':'text/plain; charset=utf-8'
};

const oldRoutes = new Map([
  ['/default.asp','/index.html'],
  ['/index.asp','/index.html'],
  ['/target-tutors-jhb.asp','/about.html'],
  ['/targettutors-tutors.asp','/tutors.html'],
  ['/targettutors-how.asp','/how-it-works.html'],
  ['/targettutors-fees.asp','/packages.html'],
  ['/targettutors-signup.asp','/student-application.html'],
  ['/tutor-application-jhb.asp','/become-a-tutor.html'],
  ['/targettutors-resources.asp','/resources.html'],
  ['/targettutors-enquiry.asp','/contact.html']
]);

const rate = new Map();

function securityHeaders(type='text/plain; charset=utf-8') {
  return {
    'Content-Type': type,
    'X-Content-Type-Options':'nosniff',
    'Referrer-Policy':'strict-origin-when-cross-origin',
    'X-Frame-Options':'SAMEORIGIN',
    'Permissions-Policy':'camera=(), microphone=(), geolocation=()',
    'Content-Security-Policy':"default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'",
    'Cross-Origin-Opener-Policy':'same-origin-allow-popups'
  };
}

function json(res, code, payload) {
  const body = Buffer.from(JSON.stringify(payload));
  res.writeHead(code, {
    ...securityHeaders('application/json; charset=utf-8'),
    'Content-Length': body.length,
    'Cache-Control':'no-store'
  });
  res.end(body);
}

function redirect(res, to) {
  res.writeHead(302, { ...securityHeaders(), Location: to, 'Cache-Control':'no-store' });
  res.end();
}

function clean(v) {
  return String(v ?? '').replace(/[\x00-\x1F\x7F]/g,' ').trim().slice(0,5000);
}

function isEmail(v) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || ''));
}

function safeRecord(input) {
  const out = {};
  for (const [k,v] of Object.entries(input || {})) {
    if (k === 'website') continue;
    out[clean(k).slice(0,80)] = Array.isArray(v)
      ? v.map(x => clean(x).slice(0,500))
      : clean(v);
  }
  return out;
}

function reference(type) {
  return `${type.slice(0,3).toUpperCase()}-${new Date().toISOString().replace(/[-:TZ.]/g,'').slice(0,14)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
}

function saveSubmission(type, data, req) {
  const ref = reference(type);
  const record = {
    reference: ref,
    type,
    createdAt: new Date().toISOString(),
    ip: String(req.socket.remoteAddress || ''),
    data
  };
  fs.writeFileSync(
    path.join(SUBMISSIONS, `${ref}.json`),
    JSON.stringify(record, null, 2),
    { encoding:'utf8', mode:0o600 }
  );
  return ref;
}

function bodyText(data) {
  return Object.entries(data)
    .map(([k,v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`)
    .join('\n');
}

function sendCopy(subject, data, replyTo) {
  return new Promise(resolve => {
    const sendmail = '/usr/sbin/sendmail';
    if (!fs.existsSync(sendmail)) return resolve(false);

    const fromAddress = (process.env.MAIL_FROM_ADDRESS || 'admin@targettutors.co.za')
      .replace(/[\r\n]/g,'');
    const toAddress = String(MAIL_TO).replace(/[\r\n]/g,'');
    const reply = isEmail(replyTo) ? `Reply-To: ${replyTo}\n` : '';

    const message =
      `To: ${toAddress}\n` +
      `From: Target Tutors Website <${fromAddress}>\n` +
      `${reply}` +
      `Subject: ${String(subject).replace(/[\r\n]/g,' ')}\n` +
      `Content-Type: text/plain; charset=UTF-8\n\n` +
      `${bodyText(data)}\n`;

    const child = spawn(sendmail, ['-t','-i'], { stdio:['pipe','ignore','pipe'] });
    let err = '';

    child.stderr.on('data', d => { err += d.toString(); });
    child.on('error', () => resolve(false));
    child.on('close', code => {
      if (code !== 0 && err) console.error('Email delivery failed:', err.trim());
      resolve(code === 0);
    });
    child.stdin.end(message);
  });
}

function parseJson(req, limit=256*1024) {
  return new Promise((resolve,reject) => {
    const chunks = [];
    let total = 0;

    req.on('data', chunk => {
      total += chunk.length;
      if (total > limit) {
        reject(Object.assign(new Error('Request too large.'), { status:413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch {
        reject(Object.assign(new Error('Invalid request.'), { status:400 }));
      }
    });

    req.on('error', reject);
  });
}

function allowed(req) {
  const ip = String(req.socket.remoteAddress || 'unknown');
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const entry = rate.get(ip) || { start:now, count:0 };

  if (now - entry.start > windowMs) {
    entry.start = now;
    entry.count = 0;
  }

  entry.count++;
  rate.set(ip, entry);
  return entry.count <= 25;
}

async function handleForm(req,res,type) {
  if (!allowed(req)) {
    return json(res,429,{error:'Too many requests. Please try again shortly.'});
  }

  try {
    const raw = await parseJson(req);
    if (clean(raw.website)) return json(res,400,{error:'Request failed.'});

    const data = safeRecord(raw);
    let reply = '';

    if (type === 'contact') {
      if (!data.name || !isEmail(data.email) || !data.enquiry) {
        return json(res,422,{error:'Please complete the required fields.'});
      }
      reply = data.email;
    } else if (type === 'student-application') {
      if (!data.student_name || !data.student_surname || !data.parent_name || !isEmail(data.parent_email)) {
        return json(res,422,{error:'Please complete the required fields.'});
      }
      reply = data.parent_email;
    } else {
      if (!data.full_name || !isEmail(data.email) || !data.cell_no) {
        return json(res,422,{error:'Please complete the required fields.'});
      }
      reply = data.email;
    }

    const ref = saveSubmission(type,data,req);
    const subject = type === 'contact'
      ? `Target Tutors website enquiry ${ref}`
      : type === 'student-application'
        ? `Target Tutors Student Application ${ref}`
        : `Target Tutors Tutor Application ${ref}`;

    const emailSent = await sendCopy(subject,data,reply);

    return json(res,201,{
      ok:true,
      message:`Submitted successfully. Reference: ${ref}`,
      reference:ref,
      emailSent
    });
  } catch (err) {
    return json(res,err.status || 500,{
      error: err.status ? err.message : 'Request failed.'
    });
  }
}

function serveFile(res, pathname) {
  let requested = pathname === '/' ? '/index.html' : pathname;

  try {
    requested = decodeURIComponent(requested);
  } catch {
    return json(res,400,{error:'Invalid path.'});
  }

  const full = path.resolve(SITE, '.' + requested);
  const siteRoot = path.resolve(SITE);

  if (!full.startsWith(siteRoot + path.sep) && full !== path.join(siteRoot,'index.html')) {
    return json(res,403,{error:'Forbidden.'});
  }

  if (!fs.existsSync(full) || !fs.statSync(full).isFile()) return null;

  const ext = path.extname(full).toLowerCase();
  const data = fs.readFileSync(full);
  const cache = ext === '.html' ? 'no-cache' : 'public, max-age=86400';

  res.writeHead(200,{
    ...securityHeaders(mime[ext] || 'application/octet-stream'),
    'Content-Length':data.length,
    'Cache-Control':cache
  });
  res.end(data);
  return true;
}

const server = http.createServer(async(req,res) => {
  const url = new URL(req.url,'http://localhost');
  const p = url.pathname;

  if (req.method === 'GET' && p === '/api/health') {
    return json(res,200,{
      ok:true,
      service:'target-tutors-website',
      version:VERSION,
      expectedHost:EXPECTED_HOST,
      requestHost:String(req.headers.host || ''),
      time:new Date().toISOString()
    });
  }

  if (req.method === 'POST' && p === '/api/contact') {
    return handleForm(req,res,'contact');
  }

  if (req.method === 'POST' && p === '/api/student-application') {
    return handleForm(req,res,'student-application');
  }

  if (req.method === 'POST' && p === '/api/tutor-application') {
    return handleForm(req,res,'tutor-application');
  }

  if (req.method === 'GET' && oldRoutes.has(p.toLowerCase())) {
    return redirect(res,oldRoutes.get(p.toLowerCase()));
  }

  if (req.method === 'GET') {
    const ok = serveFile(res,p);
    if (ok) return;
  }

  return json(res,404,{error:'Page not found.'});
});

server.listen(PORT, () => {
  console.log(`Target Tutors ${VERSION} listening on port ${PORT}`);
});
