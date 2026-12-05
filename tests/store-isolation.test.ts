import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { deleteInspection, getInspectionById, isSupabaseConfigured, listInspections, saveInspection } from '../server/db/store.ts';
import type { InspectionRecord } from '../src/types/inspection.ts';

test('inspection reads and deletes are scoped to the authenticated owner', { skip: isSupabaseConfigured() }, async () => {
  const ownerA = 'isolation-test-a-' + randomUUID();
  const ownerB = 'isolation-test-b-' + crypto.randomUUID();
  const id = 'isolation-' + crypto.randomUUID();
  const record = { id, createdAt: new Date().toISOString() } as InspectionRecord;

  await saveInspection(record, ownerA);
  assert.equal((await getInspectionById(id, ownerA))?.id, id);
  assert.equal(await getInspectionById(id, ownerB), null);
  assert.equal((await listInspections(ownerB)).some((item) => item.id === id), false);
  assert.equal(await deleteInspection(id, ownerB), false);
  assert.equal(await deleteInspection(id, ownerA), true);
});
