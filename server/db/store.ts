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
  const url = process.env.SUPABASE_URL?.trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY)?.trim();
  return Boolean(url && key);
}

function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  const url = process.env.SUPABASE_URL!.trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY)!.trim();
  return createClient(url, key, { auth: { persistSession: false } });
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
  } catch {
    const initial: PersistedPayload = {
      inspections: [createDemoSeedInspection()],
      settings: { ...DEFAULT_SETTINGS },
    };
    memoryCache = initial;
    await writeLocalStore(initial).catch(() => {});
    return initial;
  }
}

async function writeLocalStore(payload: PersistedPayload): Promise<void> {
  memoryCache = payload;
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(STORE_FILE, JSON.stringify(payload, null, 2), 'utf8');
  } catch {
    // On read-only serverless filesystems (e.g. Vercel without Supabase), retain in memoryCache
  }
}

export async function listInspections(): Promise<InspectionRecord[]> {
  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb
      .from('inspections')
      .select('payload')
      .order('created_at', { ascending: false })
      .limit(50);
    if (!error && Array.isArray(data)) {
      const records = data.map((row) => row.payload as InspectionRecord);
      return records.length > 0 ? records : [createDemoSeedInspection()];
    }
  }
  const store = await readLocalStore();
  return [...store.inspections].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export async function getInspectionById(id: string): Promise<InspectionRecord | null> {
  const all = await listInspections();
  return all.find((item) => item.id === id) ?? null;
}

export async function saveInspection(record: InspectionRecord): Promise<void> {
  const sb = getSupabaseClient();
  if (sb) {
    const { error } = await sb.from('inspections').upsert(
      {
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
      },
      { onConflict: 'id' }
    );
    if (!error) return;
  }

  const store = await readLocalStore();
  const idx = store.inspections.findIndex((item) => item.id === record.id);
  if (idx >= 0) {
    store.inspections[idx] = record;
  } else {
    store.inspections.unshift(record);
  }
  await writeLocalStore(store);
}

export async function deleteInspection(id: string): Promise<boolean> {
  const sb = getSupabaseClient();
  if (sb) {
    const { error } = await sb.from('inspections').delete().eq('id', id);
    if (!error) return true;
  }
  const store = await readLocalStore();
  const next = store.inspections.filter((item) => item.id !== id);
  if (next.length === store.inspections.length) return false;
  store.inspections = next;
  await writeLocalStore(store);
  return true;
}

export async function getSettings(): Promise<InspectionSettings> {
  const store = await readLocalStore();
  return store.settings;
}

export async function updateSettings(partial: Partial<InspectionSettings>): Promise<InspectionSettings> {
  const store = await readLocalStore();
  const merged: InspectionSettings = {
    model:
      partial.model === 'gemini-3.1-flash-lite' || partial.model === 'gemini-4-hydrogen'
        ? partial.model
        : store.settings.model,
    thinkingLevel:
      partial.thinkingLevel === 'LOW' || partial.thinkingLevel === 'MEDIUM' || partial.thinkingLevel === 'HIGH'
        ? partial.thinkingLevel
        : store.settings.thinkingLevel,
    maxFilesToInspect:
      typeof partial.maxFilesToInspect === 'number'
        ? Math.max(3, Math.min(25, Math.round(partial.maxFilesToInspect)))
        : store.settings.maxFilesToInspect,
    enableGitleaksAdapter:
      typeof partial.enableGitleaksAdapter === 'boolean'
        ? partial.enableGitleaksAdapter
        : store.settings.enableGitleaksAdapter,
    enableSemgrepAdapter:
      typeof partial.enableSemgrepAdapter === 'boolean'
        ? partial.enableSemgrepAdapter
        : store.settings.enableSemgrepAdapter,
    enableTestingInspector:
      typeof partial.enableTestingInspector === 'boolean'
        ? partial.enableTestingInspector
        : store.settings.enableTestingInspector,
  };
  store.settings = merged;
  await writeLocalStore(store);
  return merged;
}
