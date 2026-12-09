import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adminRoutes, fieldRoutes } from '../dist/index.js';

test('route queries and mutations preserve the admin endpoint contract', () => {
  const assignment = {
    name: 'North route',
    scheduledDate: '2026-12-08',
    assignedTo: 'tech-1',
    stops: [{ name: 'North', stationIds: ['station-1'] }],
  };
  assert.deepEqual(adminRoutes.list, { path: '/admin/routes', method: 'GET' });
  assert.deepEqual(adminRoutes.detail('route-1'), { path: '/admin/routes/route-1', method: 'GET' });
  assert.deepEqual(adminRoutes.assignees, { path: '/admin/routes/assignees', method: 'GET' });
  assert.equal(adminRoutes.eventsPath, '/api/admin/routes/events');
  assert.deepEqual(adminRoutes.followUps('resolved'), {
    path: '/admin/routes/follow-ups?status=resolved', method: 'GET',
  });
  assert.deepEqual(adminRoutes.create(assignment), { path: '/admin/routes', method: 'POST', body: assignment });
  const edit = { ...assignment, revision: 2, stops: [{ ...assignment.stops[0], id: 'stop-1' }] };
  assert.deepEqual(adminRoutes.update('route-1', edit), {
    path: '/admin/routes/route-1', method: 'PATCH', body: edit,
  });
  assert.deepEqual(adminRoutes.resolveFollowUp('visit-1', 'Access restored'), {
    path: '/admin/routes/follow-ups/visit-1', method: 'PATCH', body: { resolution: 'Access restored' },
  });
});

test('field paths match existing offline route keys and encode individual IDs', () => {
  assert.deepEqual(fieldRoutes.list, { path: '/routes', method: 'GET' });
  assert.deepEqual(fieldRoutes.detail('route-1'), { path: '/routes/route-1', method: 'GET' });
  assert.equal(fieldRoutes.visitPath('route-1', 'stop-1', 'station-1'),
    '/routes/route-1/stops/stop-1/stations/station-1/inspection');
  assert.equal(fieldRoutes.visitPath('route/1', 'stop 1', 'station#1'),
    '/routes/route%2F1/stops/stop%201/stations/station%231/inspection');
});
