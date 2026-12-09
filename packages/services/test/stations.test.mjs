import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adminStations, fieldStations } from '../dist/index.js';

test('admin station endpoints preserve history filters, cursor links, and photo URLs', () => {
  const input = { name: 'South station', location: 'South site', stationCode: 'S-14' };
  assert.deepEqual(adminStations.list, { method: 'GET', path: '/admin/stations' });
  assert.deepEqual(adminStations.create(input), { method: 'POST', path: '/admin/stations', body: input });
  assert.equal(adminStations.detail('site/a').path, '/admin/stations/site%2Fa');
  assert.equal(adminStations.history('site/a', new URLSearchParams()).path, '/admin/stations/site%2Fa/inspections');
  const filters = new URLSearchParams({ q: 'A & B', service: 'general', condition: 'normal', before: 'older' });
  assert.equal(
    adminStations.history('site/a', filters).path,
    '/admin/stations/site%2Fa/inspections?q=A+%26+B&service=general&condition=normal&before=older',
  );
  assert.equal(adminStations.inspection('site/a', 'visit?2').path, '/admin/stations/site%2Fa/inspections/visit%3F2');
  assert.equal(adminStations.photoUrl('station', 'visit', 'photo'), '/api/admin/stations/station/inspections/visit/photos/photo');
});

test('field station reads and uploads keep the existing offline cache and queue paths', () => {
  const id = '639bdceeeba3da45abaa33da';
  assert.equal(fieldStations.list.path, '/stations');
  assert.equal(fieldStations.detail(id).path, `/stations/${id}`);
  assert.equal(fieldStations.visitPath(id), `/stations/${id}/inspections`);
  assert.equal(fieldStations.history(id).path, fieldStations.visitPath(id));
  assert.equal(fieldStations.history('site/a').path, '/stations/site%2Fa/inspections');
  assert.equal(fieldStations.photoPath(id, 'visit', 'photo'), `/stations/${id}/inspections/visit/photos/photo`);
});
