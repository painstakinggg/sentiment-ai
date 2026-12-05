import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { InspectionRecord } from '../src/types/inspection.ts';

test('inspection reads and deletes are scoped to the authenticated owner', {
  skip: Boolean(process.env.SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()),
}, async () => {
  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'sentiment-store-test-'));
  process.env.SENTIMENT_AI_DATA_DIR = dataDir;
  const { deleteInspection, getInspectionById, listInspections, saveInspection } = await import('../server/db/store.ts');
  const ownerA = 'isolation-test-a-' + randomUUID();
  const ownerB = 'isolation-test-b-' + randomUUID();
  const id = 'isolation-' + randomUUID();
  const record = { id, createdAt: new Date().toISOString() } as InspectionRecord;
  try {
    await saveInspection(record, ownerA);
    assert.equal((await getInspectionById(id, ownerA))?.id, id);
    assert.equal(await getInspectionById(id, ownerB), null);
    assert.equal((await listInspections(ownerB)).some((item) => item.id === id), false);
    assert.equal(await deleteInspection(id, ownerB), false);
    assert.equal(await deleteInspection(id, ownerA), true);
  } finally {
    await rm(dataDir, { recursive: true, force: true });
  }
});
