import crypto from 'node:crypto';

export function parseCookies(header = '') {
  const out = Object.create(null);
  for (const part of String(header).split(';')) {
    const i = part.indexOf('='); if (i < 1) continue;
    const k = part.slice(0, i).trim(); const v = part.slice(i + 1).trim();
    try { out[k] = decodeURIComponent(v); } catch { out[k] = v; }
  }
  return out;
}
function normalizeFrameAncestors(value = []) {
  const source = Array.isArray(value) ? value : String(value || '').split(/[\s,]+/);
  return [...new Set(source.map(x => String(x).trim()).filter(Boolean).filter(x =>
    x === "'self'" || /^https:\/\/([a-z0-9-]+\.)*[a-z0-9-]+(?:\.[a-z0-9-]+)+(?::\d+)?$/i.test(x) || /^https:\/\/\*\.[a-z0-9.-]+$/i.test(x)
  ))];
}
export function securityHeaders({ production = true, frameAncestors = [] } = {}) {
  const allowedFrames = normalizeFrameAncestors(frameAncestors);
  const framePolicy = allowedFrames.length ? ["'self'", ...allowedFrames].join(' ') : "'none'";
  return {
    'x-content-type-options': 'nosniff',
    ...(allowedFrames.length ? {} : { 'x-frame-options': 'DENY' }),
    'referrer-policy': 'strict-origin-when-cross-origin',
    'permissions-policy': 'camera=(), microphone=(), geolocation=()',
    'cross-origin-opener-policy': 'same-origin',
    'cross-origin-resource-policy': 'same-origin',
    'content-security-policy': `default-src 'self'; base-uri 'self'; frame-ancestors ${framePolicy}; form-action 'self' https://www.payfast.co.za https://sandbox.payfast.co.za; object-src 'none'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'`,
    ...(production ? { 'strict-transport-security': 'max-age=31536000; includeSubDomains' } : {})
  };
}
export function isSameOrigin(req, appBaseUrl) {
  const origin = req.headers.origin;
  if (!origin) return true; // allows server-to-server clients; CSRF still required for authenticated mutations
  try { return new URL(origin).origin === new URL(appBaseUrl).origin; } catch { return false; }
}
export async function readBody(req, { limit = 256 * 1024 } = {}) {
  const chunks = []; let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > limit) throw Object.assign(new Error('payload_too_large'), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
export async function readJson(req, opts) {
  const buf = await readBody(req, opts);
  if (!buf.length) return {};
  try { return JSON.parse(buf.toString('utf8')); } catch { throw Object.assign(new Error('invalid_json'), { status: 400 }); }
}
export function timingSafeTextEqual(a, b) {
  const aa = Buffer.from(String(a ?? '')); const bb = Buffer.from(String(b ?? ''));
  return aa.length === bb.length && crypto.timingSafeEqual(aa, bb);
}
export function json(res, status, body, headers = {}) {
  const data = Buffer.from(JSON.stringify(body));
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': data.length, 'cache-control': 'no-store', ...headers });
  res.end(data);
}
export function requestIp(req,{trustedProxyIps=[]}={}){
  const remote=String(req.socket?.remoteAddress||'').replace(/^::ffff:/,'');
  const trusted=new Set(trustedProxyIps.map(x=>String(x).trim().replace(/^::ffff:/,'')));
  if(!trusted.has(remote))return remote;
  const xff=String(req.headers?.['x-forwarded-for']||'').split(',')[0].trim().replace(/^::ffff:/,'');
  const real=String(req.headers?.['x-real-ip']||'').trim().replace(/^::ffff:/,'');
  return xff||real||remote;
}
