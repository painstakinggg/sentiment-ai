import crypto from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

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

function createLocalRateLimit(windowMs: number, maxRequests: number) {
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

let rateLimitClient: SupabaseClient | null = null;
function getRateLimitClient(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  if (!rateLimitClient) {
    rateLimitClient = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  }
  return rateLimitClient;
}

export function createRateLimit(windowMs: number, maxRequests: number) {
  const localCheck = createLocalRateLimit(windowMs, maxRequests);
  return async (key: string): Promise<{ allowed: boolean; retryAfterSeconds: number }> => {
    const client = getRateLimitClient();
    if (!client) return localCheck(key);
    const bucketKey = crypto.createHash('sha256').update(key).digest('hex');
    const { data, error } = await client.rpc('consume_rate_limit', {
      p_bucket_key: bucketKey,
      p_window_seconds: Math.ceil(windowMs / 1000),
      p_max_requests: maxRequests,
    });
    if (error) throw new Error('Shared request throttling is unavailable.');
    const row = Array.isArray(data) ? data[0] : data;
    if (!row || typeof row.allowed !== 'boolean') throw new Error('Shared request throttling returned an invalid response.');
    return {
      allowed: row.allowed,
      retryAfterSeconds: Math.max(1, Number(row.retry_after_seconds) || 1),
    };
  };
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function validateInspectionInput(body: unknown): { repo: string; branch: string; selectedPaths: string[] } | null {
  if (!isPlainObject(body) || Object.keys(body).some((key) => !['repo', 'branch', 'selectedPaths'].includes(key))) return null;
  if (typeof body.repo !== 'string' || body.repo.trim().length < 3 || body.repo.length > 255) return null;
  const branch = body.branch === undefined ? '' : body.branch;
  if (typeof branch !== 'string' || branch.length > 255 || /[\\x00-\\x1f\\x7f]/.test(branch)) return null;
  const selected = body.selectedPaths === undefined ? [] : body.selectedPaths;
  if (!Array.isArray(selected) || selected.length > 100 || selected.some((p) => typeof p !== 'string' || p.length > 500)) return null;
  return { repo: body.repo.trim(), branch: branch.trim(), selectedPaths: selected as string[] };
}

export function validateSettingsInput(body: unknown): Record<string, unknown> | null {
  if (!isPlainObject(body)) return null;
  const allowed = new Set(['model', 'thinkingLevel', 'maxFilesToInspect', 'enableGitleaksAdapter', 'enableSemgrepAdapter', 'enableTestingInspector']);
  if (Object.keys(body).some((key) => !allowed.has(key))) return null;
  if (body.model !== undefined && body.model !== 'gemini-4-hydrogen' && body.model !== 'gemini-3.1-flash-lite') return null;
  if (body.thinkingLevel !== undefined && !['LOW', 'MEDIUM', 'HIGH'].includes(String(body.thinkingLevel))) return null;
  if (body.maxFilesToInspect !== undefined && (typeof body.maxFilesToInspect !== 'number' || !Number.isFinite(body.maxFilesToInspect))) return null;
  for (const key of ['enableGitleaksAdapter', 'enableSemgrepAdapter', 'enableTestingInspector']) {
    if (body[key] !== undefined && typeof body[key] !== 'boolean') return null;
  }
  return body;
}
