import fs from 'node:fs/promises';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { InspectionRecord, InspectionSettings } from '../../src/types/inspection.ts';
import { createDemoSeedInspection } from './demoSeed.ts';

const DATA_DIR = path.resolve(process.cwd(), '.sentiment-data');
const STORE_FILE = path.join(DATA_DIR, 'inspections.json');

interface PersistedPayload {
  inspections: InspectionRecord[];
  settings: InspectionSettings;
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
    const parsed = JSON.parse(raw) as PersistedPayload;
    memoryCache = {
      inspections: Array.isArray(parsed.inspections) ? parsed.inspections : [createDemoSeedInspection()],
      settings: { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) },
    };
    return memoryCache;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    const initial: PersistedPayload = {
      inspections: [createDemoSeedInspection()],
      settings: { ...DEFAULT_SETTINGS },
    };
    memoryCache = initial;
    await writeLocalStore(initial);
    return initial;
  }
}

async function writeLocalStore(payload: PersistedPayload): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(STORE_FILE, JSON.stringify(payload, null, 2), 'utf8');
  memoryCache = payload;
}

export async function listInspections(): Promise<InspectionRecord[]> {
  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb.from('inspections').select('payload')
      .order('created_at', { ascending: false }).limit(50);
    if (error) throw new Error('Unable to read inspection history from Supabase: ' + error.message);
    return (data || []).map((row) => row.payload as InspectionRecord);
  }
  assertStorageAvailable();
  const store = await readLocalStore();
  return [...store.inspections].sort((a, b) =>
    new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export async function getInspectionById(id: string): Promise<InspectionRecord | null> {
  const all = await listInspections();
  return all.find((item) => item.id === id) ?? null;
}

export async function saveInspection(record: InspectionRecord): Promise<void> {
  const sb = getSupabaseClient();
  if (sb) {
    const { error } = await sb.from('inspections').upsert({
      id: record.id,
      origin: record.origin,
      repo_full_name: record.repository.fullName,
      branch: record.branch,
      status: record.status,
      overall_posture: record.report?.overallPosture ?? null,
      findings_count: record.findings.length,
      created_at: record.createdAt,
      completed_at: record.completedAt ?? null,
      payload: record,
    }, { onConflict: 'id' });
    if (error) throw new Error('Unable to persist inspection in Supabase: ' + error.message);
    return;
  }
  assertStorageAvailable();
  const store = await readLocalStore();
  const idx = store.inspections.findIndex((item) => item.id === record.id);
  if (idx >= 0) store.inspections[idx] = record;
  else store.inspections.unshift(record);
  await writeLocalStore(store);
}

export async function deleteInspection(id: string): Promise<boolean> {
  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb.from('inspections').delete().eq('id', id).select('id');
    if (error) throw new Error('Unable to delete inspection from Supabase: ' + error.message);
    return Array.isArray(data) && data.length > 0;
  }
  assertStorageAvailable();
  const store = await readLocalStore();
  const next = store.inspections.filter((item) => item.id !== id);
  if (next.length === store.inspections.length) return false;
  store.inspections = next;
  await writeLocalStore(store);
  return true;
}

export async function getSettings(): Promise<InspectionSettings> {
  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb.from('app_settings').select('payload').eq('id', 'global').maybeSingle();
    if (error) throw new Error('Unable to read settings from Supabase: ' + error.message);
    return { ...DEFAULT_SETTINGS, ...((data?.payload || {}) as Partial<InspectionSettings>) };
  }
  assertStorageAvailable();
  return (await readLocalStore()).settings;
}

export async function updateSettings(partial: Partial<InspectionSettings>): Promise<InspectionSettings> {
  const current = await getSettings();
  const merged: InspectionSettings = {
    model: partial.model === 'gemini-3.1-flash-lite' || partial.model === 'gemini-4-hydrogen' ? partial.model : current.model,
    thinkingLevel: partial.thinkingLevel === 'LOW' || partial.thinkingLevel === 'MEDIUM' || partial.thinkingLevel === 'HIGH' ? partial.thinkingLevel : current.thinkingLevel,
    maxFilesToInspect: typeof partial.maxFilesToInspect === 'number' ? Math.max(3, Math.min(25, Math.round(partial.maxFilesToInspect))) : current.maxFilesToInspect,
    enableGitleaksAdapter: typeof partial.enableGitleaksAdapter === 'boolean' ? partial.enableGitleaksAdapter : current.enableGitleaksAdapter,
    enableSemgrepAdapter: typeof partial.enableSemgrepAdapter === 'boolean' ? partial.enableSemgrepAdapter : current.enableSemgrepAdapter,
    enableTestingInspector: typeof partial.enableTestingInspector === 'boolean' ? partial.enableTestingInspector : current.enableTestingInspector,
  };
  const sb = getSupabaseClient();
  if (sb) {
    const { error } = await sb.from('app_settings').upsert({ id: 'global', payload: merged, updated_at: new Date().toISOString() }, { onConflict: 'id' });
    if (error) throw new Error('Unable to save settings to Supabase: ' + error.message);
    return merged;
  }
  assertStorageAvailable();
  const store = await readLocalStore();
  store.settings = merged;
  await writeLocalStore(store);
  return merged;
}
