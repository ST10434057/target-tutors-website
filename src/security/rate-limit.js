export class SlidingWindowLimiter {
  constructor({ windowMs = 15 * 60 * 1000, max = 10, maxKeys = 5000 } = {}) { this.windowMs = windowMs; this.max = max; this.maxKeys = maxKeys; this.map = new Map(); }
  hit(key, now = Date.now()) {
    const floor = now - this.windowMs;
    const arr = (this.map.get(key) || []).filter(t => t > floor);
    arr.push(now); this.map.set(key, arr);
    if (this.map.size > this.maxKeys) this.map.delete(this.map.keys().next().value);
    return { allowed: arr.length <= this.max, remaining: Math.max(0, this.max - arr.length), retryAfterMs: arr.length > this.max ? Math.max(1, arr[0] + this.windowMs - now) : 0 };
  }
}
