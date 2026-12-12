/**
 * Tiny in-memory fixed-window rate limiter.
 *
 * Adequate for a single-process deployment (and dev); a multi-instance
 * production deployment should swap the store for Redis — the interface stays
 * `consume(key)` returning whether the request is allowed.
 *
 * Entries self-clean on read, so a quiet process never grows unboundedly.
 */

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

export interface RateLimitOptions {
  max: number;
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
}

export function consumeRateLimit(
  key: string,
  { max, windowMs }: RateLimitOptions,
): RateLimitResult {
  const now = Date.now();
  const bucket = buckets.get(key);

  if (!bucket || bucket.resetAt <= now) {
    const fresh: Bucket = { count: 1, resetAt: now + windowMs };
    buckets.set(key, fresh);
    return { allowed: true, remaining: max - 1, resetAt: fresh.resetAt };
  }

  bucket.count += 1;
  if (bucket.count > max) {
    return { allowed: false, remaining: 0, resetAt: bucket.resetAt };
  }

  return { allowed: true, remaining: max - bucket.count, resetAt: bucket.resetAt };
}

/** Test seam + boot maintenance: drop expired buckets. */
export function pruneRateLimits(now = Date.now()) {
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}

/** Test seam. */
export function __resetRateLimits() {
  buckets.clear();
}
