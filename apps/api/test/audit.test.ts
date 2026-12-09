import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { Server } from 'node:http';
import { test } from 'node:test';
import type { MaintenanceRoute, PermissionOverrides, Station, User } from '@pm/contracts';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { AuditEventModel } from '../src/audit/events.js';
import { drainAuditOutboxes } from '../src/audit/store.js';
import { AccountModel, connectDatabase, RouteModel } from '../src/models.js';
import { hashPassword } from '../src/password.js';

const mongoUri = process.env.TEST_MONGODB_URI;
const origin = 'http://localhost:5181';
const noOverrides: PermissionOverrides = { grant: [], revoke: [] };

test('audits account access and route reassignment through the authorized API', {
  skip: mongoUri ? false : 'Set TEST_MONGODB_URI to run the audit workflow.',
  timeout: 30_000,
}, async (t) => {
  assert.ok(mongoUri);
  const databaseName = 'pm_audit_test_' + randomUUID().replaceAll('-', '');
  let server: Server | undefined;
  t.after(async () => {
    try {
      if (server?.listening) await new Promise<void>((resolve) => {
        server!.close(() => resolve());
        server!.closeAllConnections();
      });
      if (mongoose.connection.name === databaseName) await mongoose.connection.dropDatabase();
    } finally {
      await mongoose.disconnect();
    }
  });

  await connectDatabase(mongoUri, databaseName);
  const password = randomUUID();
  const passwordHash = await hashPassword(password);
  const [admin, manager, dispatcher, field, replacement] = await AccountModel.create([
    { email: 'admin@example.test', name: 'Audit Admin', role: 'admin', passwordHash, bootstrapAdmin: true },
    { email: 'manager@example.test', name: 'Limited Manager', role: 'supervisor', passwordHash,
      permissionOverrides: { grant: ['accounts:manage'], revoke: ['inspections:write'] } },
    { email: 'dispatch@example.test', name: 'Read-Only Dispatcher', role: 'supervisor', passwordHash,
      permissionOverrides: { grant: [], revoke: ['routes:manage'] } },
    { email: 'field@example.test', name: 'Initial Technician', role: 'technician', passwordHash },
    { email: 'replacement@example.test', name: 'Replacement Technician', role: 'technician', passwordHash },
  ]);
  server = createApp({ adminOrigin: origin, secureCookies: false, trustProxyHops: 0 }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const api = 'http://127.0.0.1:' + address.port + '/api';

  function request(path: string, cookie?: string, method = 'GET', body?: object) {
    const headers = new Headers({ Origin: origin });
    if (cookie) headers.set('Cookie', cookie);
    if (body) headers.set('Content-Type', 'application/json');
    return fetch(api + path, { method, headers, body: body && JSON.stringify(body) });
  }

  async function json<T>(response: Response, status = 200) {
    assert.equal(response.status, status, response.ok ? undefined : await response.text());
    return await response.json() as T;
  }

  async function signIn(email: string) {
    const response = await request('/auth/admin/sign-in', undefined, 'POST', { email, password });
    assert.equal(response.status, 200);
    const cookie = response.headers.get('Set-Cookie')?.split(';')[0];
    assert.ok(cookie);
    return cookie;
  }

  const adminCookie = await signIn(admin.email);
  const managerCookie = await signIn(manager.email);
  const dispatcherCookie = await signIn(dispatcher.email);

  const { user } = await json<{ user: User }>(await request('/admin/users', adminCookie, 'POST', {
    name: 'Audit Subject', email: 'subject@example.test', role: 'viewer', password,
  }), 201);
  const accountPath = '/admin/users/' + user.id;
  const access = { role: 'viewer', active: true, permissionOverrides: noOverrides };
  const editedAccess = { ...access, permissionOverrides: {
    grant: ['inspections:write'], revoke: ['inspections:read'],
  } };
  const patchAccess = (body: object, cookie?: string) => request(accountPath, cookie, 'PATCH', body);

  assert.equal((await patchAccess(editedAccess)).status, 401);
  assert.equal((await patchAccess(editedAccess, dispatcherCookie)).status, 403);
  const delegated = await patchAccess(editedAccess, managerCookie);
  assert.equal(delegated.status, 403);
  assert.equal((await delegated.json()).error.code, 'delegation_forbidden');
  assert.deepEqual((await AccountModel.findById(user.id).lean())?.permissionOverrides, noOverrides);

  await json(await patchAccess(editedAccess, adminCookie));
  await json(await patchAccess({ ...editedAccess, active: false }, adminCookie));
  await json(await patchAccess(editedAccess, adminCookie));
  await json(await patchAccess(editedAccess, adminCookie));

  const storedAccount = await AccountModel.findById(user.id).select('+pendingAuditEvents').orFail();
  assert.equal(storedAccount.pendingAuditEvents?.length, 4);
  assert.equal(storedAccount.active, true);
  assert.equal((await AccountModel.findById(user.id))?.pendingAuditEvents, undefined);
  await drainAuditOutboxes();
  const accountEvents = await AuditEventModel.find({ targetId: user.id }).sort({ at: 1, _id: 1 }).lean();
  assert.deepEqual(accountEvents.map(({ action }) => action), Array(6).fill('account.access'));
  assert.deepEqual(accountEvents.filter(({ outcome }) => outcome === 'denied').map(({ actorId, changes }) => {
    assert.equal(changes, undefined);
    return actorId.toString();
  }), [dispatcher.id, manager.id]);
  const accountChanges = accountEvents.filter(({ outcome }) => outcome === 'succeeded');
  assert.ok(accountChanges.every(({ actorId, at }) => actorId.equals(admin._id) && at instanceof Date));
  assert.deepEqual(accountChanges.map(({ changes }) => changes), [
    { role: 'viewer', granted: ['stations:read', 'inspections:read'] },
    { granted: ['inspections:write'], revoked: ['inspections:read'], grantsAdded: ['inspections:write'], revocationsAdded: ['inspections:read'] },
    { active: false },
    { active: true },
  ]);
  const auditJson = JSON.stringify(accountEvents);
  for (const excluded of [password, passwordHash, adminCookie, user.name, user.email, 'permissionOverrides', 'pendingAuditEvents']) {
    assert.ok(!auditJson.includes(excluded));
  }

  const db = mongoose.connection.db!;
  const accounts = AccountModel.collection.collectionName;
  await db.command({ collMod: accounts, validator: { 'pendingAuditEvents.0': { $exists: false } } });
  try {
    assert.equal((await patchAccess({ ...editedAccess, active: false }, adminCookie)).status, 500);
    const afterBlockedWrite = await AccountModel.findById(user.id).select('+pendingAuditEvents').orFail();
    assert.equal(afterBlockedWrite.active, true);
    assert.equal(afterBlockedWrite.revision, storedAccount.revision);
    assert.equal(afterBlockedWrite.sessionVersion, storedAccount.sessionVersion);
    assert.equal(afterBlockedWrite.pendingAuditEvents?.length, 0);
    assert.equal(await AuditEventModel.countDocuments({ targetId: user.id, outcome: 'succeeded' }), 4);
    assert.equal(await AuditEventModel.countDocuments({ targetId: user.id, outcome: 'failed' }), 1);
  } finally {
    await db.command({ collMod: accounts, validator: {} });
  }

  const { station } = await json<{ station: Station }>(await request('/admin/stations', adminCookie, 'POST', {
    name: 'Audit station', location: 'Training site',
  }), 201);
  const routeInput = {
    name: 'Audit route', scheduledDate: '2026-12-09', assignedTo: field.id,
    stops: [{ name: 'Test stop', stationIds: [station.id] }],
  };
  const { route } = await json<{ route: MaintenanceRoute }>(await request('/admin/routes', adminCookie, 'POST', routeInput), 201);
  const routePath = '/admin/routes/' + route.id;
  const patchRoute = (body: object, cookie = adminCookie) => request(routePath, cookie, 'PATCH', body);
  const routeEdit = { ...routeInput, revision: route.revision, stops: [{ ...routeInput.stops[0], id: route.stops[0].id }] };
  const { route: renamed } = await json<{ route: MaintenanceRoute }>(await patchRoute({ ...routeEdit, name: 'Renamed route' }));
  const reassign = { ...routeEdit, name: renamed.name, revision: renamed.revision, assignedTo: replacement.id };
  assert.equal((await patchRoute(reassign, dispatcherCookie)).status, 403);
  assert.equal((await patchRoute({ ...reassign, revision: route.revision })).status, 409);
  assert.equal((await RouteModel.findById(route.id))?.assignedToId.toString(), field.id);
  const beforeSuccess = await AuditEventModel.find({ targetId: route.id }).sort({ at: 1, _id: 1 }).lean();
  assert.deepEqual(beforeSuccess.map(({ action, outcome, actorId }) => [action, outcome, actorId.toString()]), [
    ['route.reassign', 'denied', dispatcher.id], ['route.reassign', 'rejected', admin.id],
  ]);
  assert.ok(beforeSuccess.every(({ changes }) => changes === undefined));

  const archive = AuditEventModel.collection.collectionName;
  await db.command({ collMod: archive, validator: { outcome: { $ne: 'succeeded' } } });
  let eventId: mongoose.Types.ObjectId;
  try {
    const { route: reassigned } = await json<{ route: MaintenanceRoute }>(await patchRoute(reassign));
    assert.equal(reassigned.assignedTo.id, replacement.id);
    assert.equal(Object.hasOwn(reassigned, 'pendingAuditEvents'), false);
    await assert.rejects(drainAuditOutboxes, { code: 121 });
    const storedRoute = await RouteModel.findById(route.id).select('+pendingAuditEvents').orFail();
    assert.equal(storedRoute.assignedToId.toString(), replacement.id);
    const [event] = storedRoute.pendingAuditEvents ?? [];
    assert.ok(event);
    eventId = event._id;
    assert.equal(await AuditEventModel.countDocuments({ _id: eventId }), 0);
  } finally {
    await db.command({ collMod: archive, validator: {} });
  }

  const routes = RouteModel.collection.collectionName;
  await db.command({ collMod: routes, validator: { 'pendingAuditEvents.0': { $exists: true } } });
  try {
    await assert.rejects(drainAuditOutboxes, { code: 121 });
    assert.equal(await AuditEventModel.countDocuments({ _id: eventId }), 1);
  } finally {
    await db.command({ collMod: routes, validator: {} });
  }

  await Promise.all([drainAuditOutboxes(), drainAuditOutboxes()]);
  assert.equal(await AuditEventModel.countDocuments({ _id: eventId }), 1);
  const reassignment = await AuditEventModel.findById(eventId).lean().orFail();
  assert.equal(reassignment.action, 'route.reassign');
  assert.equal(reassignment.targetId.toString(), route.id);
  assert.equal(reassignment.actorId.toString(), admin.id);
  assert.equal(reassignment.outcome, 'succeeded');
  assert.deepEqual(reassignment.changes, { previousAssigneeId: field._id, assigneeId: replacement._id });
  assert.equal((await RouteModel.findById(route.id).select('+pendingAuditEvents'))?.pendingAuditEvents?.length, 0);
});
