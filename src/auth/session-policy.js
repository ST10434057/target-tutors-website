export const SESSION_POLICIES=Object.freeze({
  hq:{idleMs:2*60*60*1000,absoluteMs:12*60*60*1000,untrustedAbsoluteMs:12*60*60*1000,mfaRequired:true},
  tutor:{idleMs:3*24*60*60*1000,absoluteMs:21*24*60*60*1000,untrustedAbsoluteMs:7*24*60*60*1000,mfaRequired:false},
  parent:{idleMs:7*24*60*60*1000,absoluteMs:30*24*60*60*1000,untrustedAbsoluteMs:7*24*60*60*1000,mfaRequired:false},
  student:{idleMs:7*24*60*60*1000,absoluteMs:30*24*60*60*1000,untrustedAbsoluteMs:7*24*60*60*1000,mfaRequired:false}
});
export function evaluateSession(s,now=Date.now()){const p=SESSION_POLICIES[s.role];if(!p)return{valid:false,reason:'unknown_role'};const absoluteExpiresAt=s.absoluteExpiresAt??s.createdAt+p.absoluteMs;if(now>absoluteExpiresAt)return{valid:false,reason:'absolute_expired'};if(now-s.lastSeenAt>p.idleMs)return{valid:false,reason:'idle_expired'};if(p.mfaRequired&&!s.mfaVerifiedAt)return{valid:false,reason:'mfa_required'};return{valid:true,policy:p};}
export function touchSession(s,now=Date.now()){const c=evaluateSession(s,now);if(!c.valid)return c;return{valid:true,shouldPersist:now-s.lastSeenAt>=300000,nextLastSeenAt:now};}
