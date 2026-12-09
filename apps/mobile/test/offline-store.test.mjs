import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { mock, test } from 'node:test';

const directory = mkdtempSync(join(tmpdir(), 'maintenance-offline-test-'));
let connection;
mock.module('expo-sqlite', {
  namedExports: {
    openDatabaseSync(name) {
      const db = new DatabaseSync(join(directory, name));
      connection = db;
      return {
        execSync: (sql) => db.exec(sql),
        runSync: (sql, ...args) => db.prepare(sql).run(...args),
        getFirstSync: (sql, ...args) => db.prepare(sql).get(...args) ?? null,
        getAllSync: (sql, ...args) => db.prepare(sql).all(...args),
        withTransactionSync(work) {
          db.exec('BEGIN');
          try {
            work();
            db.exec('COMMIT');
          } catch (error) {
            db.exec('ROLLBACK');
            throw error;
          }
        },
      };
    },
  },
});

test('a phone restart preserves drafts, photos and queued visit identity by account', async (t) => {
  t.after(() => {
    connection?.close();
    rmSync(directory, { force: true, recursive: true });
  });
  const initial = await import('../src/data/offline-store.ts');
  const path = '/routes/route/stops/stop/stations/station/inspection';
  const form = {
    condition: 'normal', notes: 'Draft on site', includeMaintenance: true, serviceType: 'preventive_maintenance',
    checklist: { control_panel: 'completed' }, pumps: [],
    equipment: { brand: '', horsepower: '', ratedVoltage: '', phases: '' },
  };
  const photos = ['synthetic-serialized-photo'];
  const input = { condition: 'normal', notes: 'Ready to upload' };
  initial.writeDraftPhotos('tech-one', path, form, photos);
  initial.writeDraft('tech-one', path, { ...form, notes: 'Resumable notes' });
  initial.writeResponse('tech-one', '/routes/route', { route: { name: 'Saved assignment' } });
  connection.close();
  connection = undefined;

  const resumed = await import('../src/data/offline-store.ts?resumed');
  assert.equal(resumed.readDraft('tech-two', path), undefined);
  assert.equal(resumed.readResponse('tech-two', '/routes/route'), undefined);
  assert.equal(resumed.readResponse('tech-one', '/routes/route').route.name, 'Saved assignment');
  assert.deepEqual(resumed.readDraft('tech-one', path), { form: { ...form, notes: 'Resumable notes' }, photos });

  resumed.queueVisit('tech-one', { path, title: 'Station', form, input, photos });
  assert.equal(resumed.readDraft('tech-one', path), undefined);
  assert.equal(resumed.nextUpload('tech-two'), undefined);
  const upload = resumed.nextUpload('tech-one');
  assert.deepEqual(upload.body.photos, photos);
  assert.match(upload.body.clientVisitId, /^[a-f0-9]{32}$/);
  assert.throws(() => resumed.queueVisit('tech-one', { path, title: 'Station', form, input, photos }), /already/);
  connection.close();
  connection = undefined;

  const restarted = await import('../src/data/offline-store.ts?restart');
  assert.deepEqual(restarted.nextUpload('tech-one'), upload);
  restarted.blockUpload('tech-one', upload.id, 'Permission denied');
  assert.equal(restarted.nextUpload('tech-one'), undefined);
  assert.equal(restarted.readVisits('tech-one')[0].problem, 'Permission denied');
  restarted.retryUpload('tech-one', upload.id);
  assert.deepEqual(restarted.nextUpload('tech-one'), upload);
  restarted.blockUpload('tech-one', upload.id, 'Recheck reading');
  restarted.reopenUpload('tech-one', upload.id);
  assert.deepEqual(restarted.readDraft('tech-one', path), { form, photos });
  restarted.queueVisit('tech-one', { path, title: 'Station', form, input, photos });
  const corrected = restarted.nextUpload('tech-one');
  assert.notEqual(corrected.id, upload.id);
  const inspection = { id: 'confirmed', stationId: 'station' };
  restarted.finishUpload('tech-one', corrected.id, inspection);
  assert.equal(restarted.nextUpload('tech-one'), undefined);
  assert.deepEqual(restarted.readVisits('tech-one')[0].inspection, inspection);
  assert.equal(restarted.readVisits('tech-one')[0].state, 'synced');
  const storage = connection.prepare('SELECT photos, input, form FROM uploads WHERE id = ?').get(corrected.id);
  assert.equal(storage.photos, null);
  assert.equal(storage.input, null);
  assert.equal(storage.form, null);

  const exception = { exceptionReason: 'locked_gate', notes: 'Entry unavailable' };
  restarted.queueVisit('tech-one', { path, title: 'Station', form: { ...form, exceptionMode: true }, input: exception, photos });
  const waiting = restarted.readVisits('tech-one').find(({ state }) => state === 'queued');
  assert.equal(waiting.exceptionReason, 'locked_gate');
  assert.equal(waiting.exceptionNotes, 'Entry unavailable');
  assert.equal(restarted.nextUpload('tech-one').body.exceptionReason, 'locked_gate');
  restarted.finishUpload('tech-one', waiting.id, {
    id: 'exception', stationId: 'station', notes: exception.notes, routeException: { reason: exception.exceptionReason },
  });
  const synced = restarted.readVisits('tech-one').find(({ id }) => id === waiting.id);
  assert.equal(synced.exceptionReason, 'locked_gate');
  assert.equal(synced.state, 'synced');

});
