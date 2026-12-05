import crypto from 'node:crypto';

export interface AuthPrincipal {
  id: string;
}

export function resolveAccessPrincipal(supplied: unknown): AuthPrincipal | null {
  if (typeof supplied !== 'string' || supplied.length < 16 || supplied.length > 512) return null;
  const configured: Record<string, string> = {};
  const multi = process.env.SENTIMENT_AI_ACCESS_TOKENS?.trim();
  if (multi) {
    try {
      const parsed = JSON.parse(multi) as Record<string, unknown>;
      for (const [id, secret] of Object.entries(parsed)) {
        if (/^[a-zA-Z0-9_-]{1,64}$/.test(id) && typeof secret === 'string' && secret.length >= 16) {
          configured[id] = secret;
        }
      }
    } catch {
      throw new Error('SENTIMENT_AI_ACCESS_TOKENS must be a JSON object mapping principal IDs to tokens.');
    }
  } else {
    const legacy = process.env.SENTIMENT_AI_ACCESS_TOKEN?.trim();
    if (legacy) configured.owner = legacy;
  }
  const candidate = Buffer.from(supplied);
  for (const [id, secret] of Object.entries(configured)) {
    const expected = Buffer.from(secret);
    if (candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected)) return { id };
  }
  return null;
}

export function createRateLimit(windowMs: number, maxRequests: number) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (key: string, now = Date.now()): { allowed: boolean; retryAfterSeconds: number } => {
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;
    if (entry.count > maxRequests) {
      return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
    }
    if (hits.size > 10000) {
      for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
    }
    return { allowed: true, retryAfterSeconds: 0 };
  };
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function validateInspectionInput(body: unknown): { repo: string; branch: string; selectedPaths: string[] } | null {
  if (!isPlainObject(body)) return null;
  if (typeof body.repo !== 'string' || body.repo.trim().length < 3 || body.repo.length > 255) return null;
  const branch = body.branch === undefined ? '' : body.branch;
  if (typeof branch !== 'string' || branch.length > 255 || /[\\x00-\\x1f\\x7f]/.test(branch)) return null;
  const selected = body.selectedPaths === undefined ? [] : body.selectedPaths;
  if (!Array.isArray(selected) || selected.length > 100 || selected.some((p) => typeof p !== 'string' || p.length > 500)) return null;
  return { repo: body.repo.trim(), branch: branch.trim(), selectedPaths: selected as string[] };
}
