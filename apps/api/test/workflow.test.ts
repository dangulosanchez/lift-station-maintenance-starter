import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { Server } from 'node:http';
import { test } from 'node:test';
import type { Inspection, PermissionOverrides, Station, User } from '@pm/contracts';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { AccountModel, connectDatabase } from '../src/models.js';
import { hashPassword } from '../src/password.js';

const mongoUri = process.env.TEST_MONGODB_URI;
const origin = 'http://localhost:5181';
const password = 'temporary-password-for-test';
const noOverrides: PermissionOverrides = { grant: [], revoke: [] };

test('separates sessions and enforces updated permissions through the inspection workflow', {
  skip: mongoUri ? false : 'Set TEST_MONGODB_URI to run the MongoDB workflow.',
}, async (t) => {
  assert.ok(mongoUri);
  let server: Server | undefined;
  const dbName = `pm_test_${randomUUID().replace(/-/g, '')}`;
  t.after(async () => {
    try {
      if (server?.listening) await new Promise<void>((resolve, reject) => {
        server!.close((error) => error ? reject(error) : resolve());
      });
      if (mongoose.connection.readyState === 1 && mongoose.connection.name === dbName) {
        await mongoose.connection.dropDatabase();
      }
    } finally {
      await mongoose.disconnect();
    }
  });

  await connectDatabase(mongoUri, dbName);
  await AccountModel.create({
    email: 'admin@example.test',
    name: 'Admin',
    passwordHash: await hashPassword(password),
    role: 'admin',
    bootstrapAdmin: true,
  });

  server = createApp({ adminOrigin: origin, secureCookies: true, trustProxyHops: 0 }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}/api`;

  function request(path: string, options: {
    method?: string; body?: unknown; cookie?: string; token?: string; adminOrigin?: string;
  } = {}) {
    const headers = new Headers();
    if (options.cookie) headers.set('Cookie', options.cookie);
    if (options.token) headers.set('Authorization', `Bearer ${options.token}`);
    if (options.adminOrigin) headers.set('Origin', options.adminOrigin);
    if (options.body) headers.set('Content-Type', 'application/json');
    return fetch(base + path, { method: options.method, headers, body: JSON.stringify(options.body) });
  }

  assert.equal((await request('/health')).status, 200);
  assert.equal((await request('/stations')).status, 401);
  assert.equal((await request('/admin/users')).status, 401);
  assert.equal((await request('/auth/admin/sign-in', {
    method: 'POST', body: { email: 'admin@example.test', password },
  })).status, 403);

  const login = await request('/auth/admin/sign-in', {
    method: 'POST', adminOrigin: origin, body: { email: 'ADMIN@EXAMPLE.TEST', password },
  });
  assert.equal(login.status, 200);
  const setCookie = login.headers.get('set-cookie');
  assert.match(setCookie ?? '', /(?=.*HttpOnly)(?=.*Secure)(?=.*SameSite=Strict)/);
  const cookie = setCookie?.split(';')[0];
  assert.ok(cookie);
  const admin = { cookie, adminOrigin: origin };
  const session = await login.json() as { user: User; token?: string };
  assert.equal(session.token, undefined);
  assert.equal(session.user.protected, true);

  const stationInput = { name: 'Test Station', location: 'North site', stationCode: 's-10' };
  assert.equal((await request('/admin/stations', {
    ...admin, adminOrigin: 'https://example.invalid', method: 'POST', body: stationInput,
  })).status, 403);
  const stationResult = await request('/admin/stations', { ...admin, method: 'POST', body: stationInput });
  assert.equal(stationResult.status, 201);
  const { station } = await stationResult.json() as { station: Station };
  assert.equal(station.stationCode, 'S-10');
  assert.equal((await request('/admin/stations', {
    ...admin, method: 'POST', body: { ...stationInput, stationCode: 'S-10' },
  })).status, 409);

  const accountInput = { name: 'Field User', email: 'field@example.test', password, role: 'viewer' };
  const accountResult = await request('/admin/users', { ...admin, method: 'POST', body: accountInput });
  assert.equal(accountResult.status, 201);
  const { user } = await accountResult.json() as { user: User };
  assert.ok(!Object.hasOwn(user, 'passwordHash'));

  assert.equal((await request('/auth/admin/sign-in', {
    method: 'POST', adminOrigin: origin, body: { email: user.email, password },
  })).status, 403);

  const signInMobile = () => request('/auth/mobile/sign-in', {
    method: 'POST', body: { email: user.email, password },
  });
  const mobile = await signInMobile();
  assert.equal(mobile.status, 200);
  const { token } = await mobile.json() as { token: string };
  assert.equal((await request('/admin/users', { token })).status, 401);
  assert.equal((await request('/stations', { cookie })).status, 401);
  assert.equal((await request('/stations', { token })).status, 200);
  const inspectionPath = `/stations/${station.id}/inspections`;
  const inspectionInput = { condition: 'needs_attention', notes: 'Check the float.' };
  const writeInspection = () => request(inspectionPath, { method: 'POST', token, body: inspectionInput });
  const changeAccess = (active: boolean, permissionOverrides = noOverrides) => request(`/admin/users/${user.id}`, {
    ...admin, method: 'PATCH', body: { role: 'viewer', active, permissionOverrides },
  });

  assert.equal((await writeInspection()).status, 403);
  assert.equal((await changeAccess(true, { grant: ['inspections:write'], revoke: [] })).status, 200);
  const created = await writeInspection();
  assert.equal(created.status, 201);
  const { inspection } = await created.json() as { inspection: Inspection };
  assert.equal(inspection.completedBy, user.name);

  const history = await request(inspectionPath, { token });
  assert.equal(history.status, 200);
  const { inspections } = await history.json() as { inspections: Inspection[] };
  assert.deepEqual(inspections, [inspection]);

  assert.equal((await changeAccess(true)).status, 200);
  assert.equal((await writeInspection()).status, 403);
  assert.equal((await changeAccess(false)).status, 200);
  assert.equal((await request('/auth/mobile/session', { token })).status, 401);
  assert.equal((await changeAccess(true)).status, 200);
  assert.equal((await request('/auth/mobile/session', { token })).status, 401);
  const { token: newToken } = await (await signInMobile()).json() as { token: string };
  assert.equal((await request('/auth/mobile/sign-out', { method: 'POST', token: newToken })).status, 204);
  assert.equal((await request('/auth/mobile/session', { token: newToken })).status, 401);

  assert.equal((await request(`/admin/users/${session.user.id}`, {
    ...admin, method: 'PATCH', body: { role: 'viewer', active: false, permissionOverrides: noOverrides },
  })).status, 403);
  assert.equal((await request('/auth/admin/sign-out', { ...admin, method: 'POST' })).status, 204);
  assert.equal((await request('/auth/admin/session', admin)).status, 401);
});
