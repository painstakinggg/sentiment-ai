import fs from 'node:fs/promises';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { InspectionRecord, InspectionSettings } from '../../src/types/inspection.ts';

const DATA_DIR = path.resolve(process.env.SENTIMENT_AI_DATA_DIR || path.join(process.cwd(), '.sentiment-data'));
const STORE_FILE = path.join(DATA_DIR, 'inspections.json');

interface OwnerStore {
  inspections: InspectionRecord[];
  settings: InspectionSettings;
}
interface PersistedPayload {
  owners: Record<string, OwnerStore>;
}

const DEFAULT_SETTINGS: InspectionSettings = {
  model: 'gemini-4-hydrogen',
  thinkingLevel: 'MEDIUM',
  maxFilesToInspect: 12,
  enableGitleaksAdapter: true,
  enableSemgrepAdapter: true,
  enableTestingInspector: true,
};
let memoryCache: PersistedPayload | null = null;

export function isSupabaseConfigured(): boolean {
  return Boolean(process.env.SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());
}
function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  return createClient(process.env.SUPABASE_URL!.trim(), process.env.SUPABASE_SERVICE_ROLE_KEY!.trim(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
function assertStorageAvailable(): void {
  if (!isSupabaseConfigured() && (process.env.VERCEL || process.env.NODE_ENV === 'production')) {
    throw new Error('Persistent storage is required in production. Configure SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
  }
}
async function readLocalStore(): Promise<PersistedPayload> {
  if (memoryCache) return memoryCache;
  try {
    const raw = await fs.readFile(STORE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedPayload> & { inspections?: InspectionRecord[]; settings?: InspectionSettings };
    // Legacy shared records are quarantined under a legacy owner and are never exposed to authenticated principals.
    const owners: Record<string, OwnerStore> = parsed.owners && typeof parsed.owners === 'object' ? parsed.owners : {};
    if (!parsed.owners && Array.isArray(parsed.inspections)) {
      owners.legacy = { inspections: parsed.inspections, settings: { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) } };
    }
    memoryCache = { owners };
    return memoryCache;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    memoryCache = { owners: {} };
    await writeLocalStore(memoryCache);
    return memoryCache;
  }
}
async function writeLocalStore(payload: PersistedPayload): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(STORE_FILE, JSON.stringify(payload, null, 2), 'utf8');
  memoryCache = payload;
}
async function getOwnerStore(ownerId: string): Promise<OwnerStore> {
  const store = await readLocalStore();
  if (!store.owners[ownerId]) store.owners[ownerId] = { inspections: [], settings: { ...DEFAULT_SETTINGS } };
  return store.owners[ownerId];
}

export async function listInspections(ownerId: string): Promise<InspectionRecord[]> {
  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb.from('inspections').select('payload')
      .eq('owner_id', ownerId).order('created_at', { ascending: false }).limit(50);
    if (error) throw new Error('Unable to read inspection history from Supabase.');
    return (data || []).map((row) => row.payload as InspectionRecord);
  }
  assertStorageAvailable();
  const owner = await getOwnerStore(ownerId);
  return [...owner.inspections].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}
export async function getInspectionById(id: string, ownerId: string): Promise<InspectionRecord | null> {
  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb.from('inspections').select('payload').eq('id', id).eq('owner_id', ownerId).maybeSingle();
    if (error) throw new Error('Unable to read inspection record.');
    return data?.payload as InspectionRecord | null;
  }
  assertStorageAvailable();
  const owner = await getOwnerStore(ownerId);
  return owner.inspections.find((item) => item.id === id) ?? null;
}
export async function saveInspection(record: InspectionRecord, ownerId: string): Promise<void> {
  const sb = getSupabaseClient();
  if (sb) {
    const { error } = await sb.from('inspections').upsert({
      id: record.id, owner_id: ownerId, origin: record.origin, repo_full_name: record.repository.fullName,
      branch: record.branch, status: record.status, overall_posture: record.report?.overallPosture ?? null,
      findings_count: record.findings.length, created_at: record.createdAt,
      completed_at: record.completedAt ?? null, payload: record,
    }, { onConflict: 'id' });
    if (error) throw new Error('Unable to persist inspection in Supabase.');
    return;
  }
  assertStorageAvailable();
  const store = await readLocalStore();
  const owner = await getOwnerStore(ownerId);
  const idx = owner.inspections.findIndex((item) => item.id === record.id);
  if (idx >= 0) owner.inspections[idx] = record;
  else owner.inspections.unshift(record);
  store.owners[ownerId] = owner;
  await writeLocalStore(store);
}
export async function deleteInspection(id: string, ownerId: string): Promise<boolean> {
  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb.from('inspections').delete().eq('id', id).eq('owner_id', ownerId).select('id');
    if (error) throw new Error('Unable to delete inspection.');
    return Array.isArray(data) && data.length > 0;
  }
  assertStorageAvailable();
  const store = await readLocalStore();
  const owner = await getOwnerStore(ownerId);
  const next = owner.inspections.filter((item) => item.id !== id);
  if (next.length === owner.inspections.length) return false;
  owner.inspections = next;
  store.owners[ownerId] = owner;
  await writeLocalStore(store);
  return true;
}
export async function getSettings(ownerId: string): Promise<InspectionSettings> {
  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb.from('app_settings').select('payload').eq('owner_id', ownerId).maybeSingle();
    if (error) throw new Error('Unable to read settings from Supabase.');
    return { ...DEFAULT_SETTINGS, ...((data?.payload || {}) as Partial<InspectionSettings>) };
  }
  assertStorageAvailable();
  return (await getOwnerStore(ownerId)).settings;
}
export async function updateSettings(partial: Partial<InspectionSettings>, ownerId: string): Promise<InspectionSettings> {
  const current = await getSettings(ownerId);
  const merged: InspectionSettings = {
    model: partial.model === 'gemini-3.1-flash-lite' || partial.model === 'gemini-4-hydrogen' ? partial.model : current.model,
    thinkingLevel: partial.thinkingLevel === 'LOW' || partial.thinkingLevel === 'MEDIUM' || partial.thinkingLevel === 'HIGH' ? partial.thinkingLevel : current.thinkingLevel,
    maxFilesToInspect: typeof partial.maxFilesToInspect === 'number' && Number.isFinite(partial.maxFilesToInspect) ? Math.max(3, Math.min(25, Math.round(partial.maxFilesToInspect))) : current.maxFilesToInspect,
    enableGitleaksAdapter: typeof partial.enableGitleaksAdapter === 'boolean' ? partial.enableGitleaksAdapter : current.enableGitleaksAdapter,
    enableSemgrepAdapter: typeof partial.enableSemgrepAdapter === 'boolean' ? partial.enableSemgrepAdapter : current.enableSemgrepAdapter,
    enableTestingInspector: typeof partial.enableTestingInspector === 'boolean' ? partial.enableTestingInspector : current.enableTestingInspector,
  };
  const sb = getSupabaseClient();
  if (sb) {
    const { error } = await sb.from('app_settings').upsert({ owner_id: ownerId, payload: merged, updated_at: new Date().toISOString() }, { onConflict: 'owner_id' });
    if (error) throw new Error('Unable to save settings to Supabase.');
    return merged;
  }
  assertStorageAvailable();
  const store = await readLocalStore();
  const owner = await getOwnerStore(ownerId);
  owner.settings = merged;
  store.owners[ownerId] = owner;
  await writeLocalStore(store);
  return merged;
}
