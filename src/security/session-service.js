import { randomToken, sha256 } from './crypto.js';
import { SESSION_POLICIES, evaluateSession } from '../auth/session-policy.js';

const COOKIE = 'tt_session';
const CSRF_COOKIE = 'tt_csrf';

export function createSessionRecord({ userId, role, now = Date.now(), trusted = false }) {
  const policy = SESSION_POLICIES[role];
  if (!policy) throw Object.assign(new Error('unknown_role'), { status: 400 });
  const token = randomToken(32);
  const csrf = randomToken(24);
  const isTrusted = !!trusted && role !== 'hq';
  const absoluteMs = isTrusted ? policy.absoluteMs : policy.untrustedAbsoluteMs;
  return {
    token,
    csrf,
    record: {
      idHash: sha256(token), userId, role,
      createdAt: now, lastSeenAt: now,
      absoluteExpiresAt: now + absoluteMs,
      mfaVerifiedAt: role === 'hq' ? null : now,
      csrfHash: sha256(csrf), revokedAt: null,
      trusted: isTrusted
    }
  };
}

export function validateSessionRecord(record, { token, csrf, now = Date.now(), requireCsrf = false } = {}) {
  if (!record || record.revokedAt) return { valid: false, reason: 'revoked' };
  if (!token || sha256(token) !== record.idHash) return { valid: false, reason: 'invalid_token' };
  const base = evaluateSession({ role: record.role, createdAt: record.createdAt, lastSeenAt: record.lastSeenAt, mfaVerifiedAt: record.mfaVerifiedAt }, now);
  if (!base.valid) return base;
  if (now > record.absoluteExpiresAt) return { valid: false, reason: 'absolute_expired' };
  if (requireCsrf && (!csrf || sha256(csrf) !== record.csrfHash)) return { valid: false, reason: 'csrf' };
  return { valid: true, shouldTouch: now - record.lastSeenAt >= 5 * 60 * 1000 };
}

export function sessionCookie(token, role, { secure = true, trusted = false } = {}) {
  const p = SESSION_POLICIES[role];
  const maxAge = Math.floor(((trusted && role !== 'hq') ? p.absoluteMs : p.untrustedAbsoluteMs) / 1000);
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}
export function csrfCookie(csrf, role, { secure = true, trusted = false } = {}) {
  const p = SESSION_POLICIES[role];
  const maxAge = Math.floor(((trusted && role !== 'hq') ? p.absoluteMs : p.untrustedAbsoluteMs) / 1000);
  return `${CSRF_COOKIE}=${csrf}; Path=/; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}
export function clearSessionCookies({ secure = true } = {}) {
  const suffix = `${secure ? '; Secure' : ''}; SameSite=Lax; Path=/; Max-Age=0`;
  return [`${COOKIE}=${suffix}`, `${CSRF_COOKIE}=${suffix}`];
}
export { COOKIE as SESSION_COOKIE_NAME, CSRF_COOKIE as CSRF_COOKIE_NAME };
