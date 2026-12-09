import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { Server } from 'node:http';
import { test } from 'node:test';
import { CHECKLIST_ITEMS, type Inspection, type MaintenanceRoute, type RouteFollowUp, type RouteStop, type RouteSummary, type Station, type User } from '@pm/contracts';
import { getRouteJourney, maintenanceDate, maintenanceSchedule } from '@pm/core';
import mongoose from 'mongoose';
import sharp from 'sharp';
import { createApp } from '../src/app.js';
import { AccountModel, connectDatabase, InspectionModel } from '../src/models.js';
import { hashPassword } from '../src/password.js';

const mongoUri = process.env.TEST_MONGODB_URI;
const origin = 'http://localhost:5181';
const password = 'temporary-route-test-password';

test('periodic maintenance keeps unknown history visible and clamps calendar due dates', () => {
  const record = { completedOn: '2025-08-31', result: 'completed' } as const;
  assert.deepEqual(maintenanceSchedule({}, '2026-02-28'), { biannual: { status: 'unverified' }, annual: { status: 'unverified' } });
  assert.deepEqual(maintenanceSchedule({ replace_packing: record }, '2026-02-27').biannual, { status: 'upcoming', dueOn: '2026-02-28' });
  assert.deepEqual(maintenanceSchedule({ replace_packing: record }, '2026-02-28').biannual, { status: 'due', dueOn: '2026-02-28' });
  assert.equal(maintenanceSchedule({ replace_packing: { ...record, result: 'not_applicable' } }, '2026-02-28').biannual.status, 'not_applicable');
  assert.deepEqual(maintenanceSchedule({ pump_bearings: { ...record, result: 'needs_attention' } }, '2026-02-28').annual,
    { status: 'due', dueOn: '2025-08-31' });
  assert.equal(maintenanceSchedule({ pump_bearings: record }, '2026-02-28').annual.status, 'unverified');
  assert.equal(maintenanceDate(new Date('2026-02-28T02:00:00Z')), '2026-02-27');
});

test('the next visit uses both the stop and station, including a station scheduled twice', () => {
  const station = { id: 'station', name: 'Station', location: 'Test site', completed: false };
  const stops: RouteStop[] = [
    { id: 'first', name: 'Morning stop', stations: [station] },
    { id: 'second', name: 'Afternoon stop', stations: [station] },
  ];
  const journey = getRouteJourney(stops, { stopId: 'first', stationId: station.id });
  assert.equal(journey.completedStops, 1);
  assert.equal(journey.completedStations, 1);
  assert.equal(journey.nextVisit?.stop.id, 'second');
  assert.equal(journey.nextVisit?.station.id, station.id);
});

test('an assigned route advances once per station and publishes the saved progress', {
  skip: mongoUri ? false : 'Set TEST_MONGODB_URI to run the route workflow.',
  timeout: 20000,
}, async (t) => {
  assert.ok(mongoUri);
  const dbName = `pm_test_${randomUUID().replace(/-/g, '')}`;
  const streamAbort = new AbortController();
  let server: Server | undefined;

  t.after(async () => {
    streamAbort.abort();
    try {
      if (server?.listening) await new Promise<void>((resolve) => {
        server!.close(() => resolve());
        server!.closeAllConnections();
      });
      if (mongoose.connection.readyState === 1 && mongoose.connection.name === dbName) {
        await mongoose.connection.dropDatabase();
      }
    } finally {
      await mongoose.disconnect();
    }
  });

  await connectDatabase(mongoUri, dbName);
  const passwordHash = await hashPassword(password);
  const [admin, technician, observer, otherTech] = await AccountModel.create([
    { email: 'administrator@example.test', name: 'Administrator', role: 'admin', passwordHash },
    { email: 'field@example.test', name: 'Technician', role: 'technician', passwordHash },
    { email: 'observer@example.test', name: 'Supervisor', role: 'supervisor', passwordHash },
    { email: 'other@example.test', name: 'Other technician', role: 'technician', passwordHash },
  ]);
  server = createApp({ adminOrigin: origin, secureCookies: false, trustProxyHops: 0 }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}/api`;

  type Credentials = { cookie: string } | { token: string };
  function request(path: string, options: {
    method?: string; body?: unknown; credentials?: Credentials; signal?: AbortSignal;
  } = {}) {
    const headers = new Headers({ Origin: origin });
    if (options.credentials && 'cookie' in options.credentials) headers.set('Cookie', options.credentials.cookie);
    if (options.credentials && 'token' in options.credentials) headers.set('Authorization', `Bearer ${options.credentials.token}`);
    if (options.body) headers.set('Content-Type', 'application/json');
    return fetch(base + path, { method: options.method, headers, body: JSON.stringify(options.body), signal: options.signal });
  }

  async function json<T>(response: Response, expected = 200): Promise<T> {
    assert.equal(response.status, expected, response.ok ? undefined : await response.text());
    return response.json() as Promise<T>;
  }

  async function signInAdmin(email: string) {
    const response = await request('/auth/admin/sign-in', { method: 'POST', body: { email, password } });
    assert.equal(response.status, 200);
    const cookie = response.headers.get('set-cookie')?.split(';')[0];
    assert.ok(cookie);
    return { cookie };
  }

  async function signInMobile(email: string) {
    const session = await json<{ token: string; expiresAt: string }>(await request('/auth/mobile/sign-in', { method: 'POST', body: { email, password } }));
    assert.ok(Date.parse(session.expiresAt) > Date.now());
    const restored = await json<{ expiresAt: string }>(await request('/auth/mobile/session', { credentials: session }));
    assert.equal(restored.expiresAt, session.expiresAt);
    return session;
  }

  const supervisorSession = await signInAdmin(observer.email);
  const adminSession = await signInAdmin(admin.email);
  const fieldSession = await signInMobile(technician.email);
  const otherFieldSession = await signInMobile(otherTech.email);

  async function register(name: string) {
    const { station } = await json<{ station: Station }>(await request('/admin/stations', {
      method: 'POST', credentials: adminSession, body: { name, location: 'Training site' },
    }), 201);
    return station;
  }

  const first = await register('Pump station north');
  const second = await register('Pump station south');
  const third = await register('Pump station east');
  const routeInput = {
    name: 'Morning route',
    scheduledDate: '2026-12-08',
    assignedTo: technician.id,
    stops: [
      { name: 'Training site', stationIds: [first.id, second.id] },
      { name: 'Follow-up site', stationIds: [third.id] },
    ],
  };
  const { route } = await json<{ route: MaintenanceRoute }>(await request('/admin/routes', {
    method: 'POST', credentials: adminSession, body: routeInput,
  }), 201);
  assert.equal(route.status, 'scheduled');
  assert.equal(route.completedStops, 0);
  assert.equal(route.lastActivityAt, undefined);
  assert.equal(route.stationCount, 3);
  assert.equal(route.stops.length, 2);
  assert.equal(route.stops[0].stations[0].schedule?.biannual.status, 'unverified');
  const firstStop = route.stops[0];
  const secondStop = route.stops[1];
  const routePath = `/routes/${route.id}`;
  const slot = (stopId: string, stationId: string) => `${routePath}/stops/${stopId}/stations/${stationId}/inspection`;
  assert.deepEqual(firstStop.stations.map(({ id }) => id), [first.id, second.id]);
  assert.equal(getRouteJourney(route.stops).nextVisit?.station.id, first.id);
  assert.equal((await request(routePath, { credentials: otherFieldSession })).status, 404);
  const { routes: otherRoutes } = await json<{ routes: MaintenanceRoute[] }>(await request('/routes', { credentials: otherFieldSession }));
  assert.deepEqual(otherRoutes, []);

  await InspectionModel.insertMany(Array.from({ length: 25 }, (_, index) => ({
    stationId: first.id,
    condition: index === 0 ? 'not_recorded' : 'normal',
    notes: 'Earlier general inspection',
    completedAt: new Date(Date.UTC(2026, 0, index + 1, 12)),
    completedById: index === 0 ? undefined : technician._id,
    completedBy: technician.name,
    legacySourceId: index === 0 ? 'legacy_fixture:1' : undefined,
    maintenance: index === 0 ? {
      serviceType: 'preventive_maintenance',
      checklist: { replace_packing: 'completed' },
      pumpReadings: [],
      legacyMeasurements: [{ label: 'Pump A voltage', value: '230 / 235 V' }],
    } : undefined,
  })));

  const { route: withSchedule } = await json<{ route: MaintenanceRoute }>(await request(routePath, { credentials: fieldSession }));
  assert.deepEqual(withSchedule.stops[0].stations[0].schedule?.biannual, { status: 'due', dueOn: '2026-07-01' });

  assert.equal((await request('/admin/routes/events', { credentials: fieldSession })).status, 401);
  const stream = await request('/admin/routes/events', { credentials: supervisorSession, signal: streamAbort.signal });
  assert.equal(stream.status, 200);
  assert.match(stream.headers.get('content-type') ?? '', /^text\/event-stream/);
  const reader = stream.body!.getReader();
  const decoder = new TextDecoder();
  let streamBuffer = '';
  async function readEvent(event: string) {
    const prefix = `event: ${event}\n`;
    while (true) {
      const delimiter = streamBuffer.indexOf('\n\n');
      if (delimiter >= 0) {
        const frame = streamBuffer.slice(0, delimiter);
        streamBuffer = streamBuffer.slice(delimiter + 2);
        if (frame.startsWith(prefix)) return JSON.parse(frame.slice(prefix.length + 'data: '.length));
      } else {
        const chunk = await reader.read();
        if (chunk.done) throw new Error(`Stream ended before ${event}.`);
        streamBuffer += decoder.decode(chunk.value, { stream: true });
      }
    }
  }

  const checklist = Object.fromEntries(
    Object.entries(CHECKLIST_ITEMS).filter(([, item]) => item.group === 'routine').map(([id]) => [id, 'completed']),
  );
  const picture = await sharp({ create: { width: 40, height: 26, channels: 3, background: '#1c6c56' } }).jpeg().toBuffer();
  const visit = {
    condition: 'normal',
    notes: 'Completed route maintenance.',
    photos: [picture.toString('base64')],
    maintenance: {
      serviceType: 'preventive_maintenance',
      checklist: { ...checklist, replace_packing: 'not_applicable' },
      pumpReadings: [{ label: 'Pump A', previousRunHours: 40, runHours: 42, amperage: 10 }],
      equipment: { brand: 'Example', phases: 3 },
    },
  };
  const save = (stopId: string, stationId: string, body: unknown = visit) =>
    request(slot(stopId, stationId), { method: 'POST', credentials: fieldSession, body });

  assert.equal((await save(secondStop.id, first.id)).status, 404);
  assert.equal((await save(firstStop.id, first.id, { ...visit, maintenance: { ...visit.maintenance, checklist: {} } })).status, 400);
  assert.equal((await save(firstStop.id, first.id, { ...visit, photos: ['abcdef=='] })).status, 400);
  assert.equal((await save(firstStop.id, first.id, { ...visit, photos: Array<string>(5).fill(visit.photos[0]) })).status, 400);
  assert.equal(await InspectionModel.countDocuments({ routeId: route.id }), 0);
  const recordedAt = new Date(Date.now() - 60 * 60_000).toISOString();
  const offlineVisit = { ...visit, recordedAt, clientVisitId: randomUUID().replace(/-/g, '') };
  const { inspection } = await json<{ inspection: Inspection }>(await save(firstStop.id, first.id, offlineVisit), 201);
  assert.equal(inspection.completedAt, recordedAt);
  assert.equal(inspection.stopId, firstStop.id);
  assert.equal(inspection.routeId, route.id);
  assert.equal(inspection.maintenance?.pumpReadings[0].previousRunHours, 40);
  assert.equal(inspection.maintenance?.equipment?.phases, 3);
  const photo = inspection.photos?.[0];
  assert.ok(photo);
  assert.equal(photo.width, 40);
  assert.equal(photo.height, 26);
  assert.deepEqual(Object.keys(photo).sort(), ['height', 'id', 'width']);
  assert.equal((await InspectionModel.findById(inspection.id))?.photoFiles, undefined);
  const photoPath = `/stations/${first.id}/inspections/${inspection.id}/photos/${photo.id}`;
  assert.equal((await request(photoPath)).status, 401);
  assert.equal((await request(photoPath.replace(first.id, second.id), { credentials: fieldSession })).status, 404);
  for (const [url, credentials] of [[photoPath, fieldSession], [`/admin${photoPath}`, adminSession]] as const) {
    const photoResponse = await request(url, { credentials });
    assert.equal(photoResponse.status, 200);
    assert.equal(photoResponse.headers.get('content-type'), 'image/jpeg');
    assert.equal(photoResponse.headers.get('cache-control'), 'no-store');
    assert.equal((await sharp(Buffer.from(await photoResponse.arrayBuffer())).metadata()).width, 40);
  }
  const stationResult = await json<{ station: { schedule: { biannual: { status: string } } } }>(await request(`/stations/${first.id}`, { credentials: fieldSession }));
  assert.equal(stationResult.station.schedule.biannual.status, 'not_applicable');
  assert.deepEqual(await readEvent('route-progress'), { routeId: route.id, stopId: firstStop.id, stationId: first.id });

  const projected = getRouteJourney(route.stops, { stopId: firstStop.id, stationId: first.id });
  assert.equal(projected.completedStops, 0);
  assert.equal(projected.completedStations, 1);
  assert.equal(projected.nextVisit?.stop.id, firstStop.id);
  assert.equal(projected.nextVisit?.station.id, second.id);
  const { routes: [firstSave] } = await json<{ routes: RouteSummary[] }>(await request('/admin/routes', { credentials: adminSession }));
  assert.equal(firstSave.completedStops, 0);
  assert.equal(firstSave.completedStations, 1);
  assert.equal(firstSave.lastActivityAt, inspection.completedAt);

  const { inspection: retried } = await json<{ inspection: Inspection }>(await save(firstStop.id, first.id, offlineVisit));
  assert.equal(retried.id, inspection.id);
  assert.deepEqual(retried.photos, inspection.photos);
  assert.equal((await save(firstStop.id, first.id, { ...visit, photos: [] })).status, 409);
  assert.equal((await save(firstStop.id, first.id, { ...visit, notes: 'Different details.' })).status, 409);
  const { route: underway } = await json<{ route: MaintenanceRoute }>(await request(routePath, { credentials: fieldSession }));
  assert.equal(underway.status, 'in_progress');
  assert.equal(underway.completedStations, 1);
  assert.equal(underway.completedStops, 0);
  assert.equal(getRouteJourney(underway.stops, { stopId: firstStop.id, stationId: first.id }).completedStations, 1);
  assert.deepEqual(underway.stops[0].stations.map(({ completed }) => completed), [true, false]);

  await json<{ user: User }>(await request(`/admin/users/${observer.id}`, {
    method: 'PATCH', credentials: adminSession,
    body: { role: 'supervisor', active: true, permissionOverrides: { grant: [], revoke: ['routes:read'] } },
  }));
  await json(await save(firstStop.id, second.id), 201);
  assert.deepEqual(await readEvent('session-ended'), {});
  const { route: betweenStops } = await json<{ route: MaintenanceRoute }>(await request(routePath, { credentials: fieldSession }));
  assert.equal(betweenStops.completedStops, 1);
  assert.equal(betweenStops.status, 'in_progress');
  assert.equal(getRouteJourney(betweenStops.stops).nextVisit?.stop.id, secondStop.id);
  assert.equal(getRouteJourney(betweenStops.stops).nextVisit?.station.id, third.id);
  const { inspection: finalInspection } = await json<{ inspection: Inspection }>(await save(secondStop.id, third.id), 201);
  assert.equal((await request('/admin/routes/events', { credentials: supervisorSession })).status, 403);

  const { route: completed } = await json<{ route: MaintenanceRoute }>(await request(`/admin${routePath}`, { credentials: adminSession }));
  assert.equal(completed.completedStations, 3);
  assert.equal(completed.status, 'complete');
  assert.equal(completed.completedStops, 2);
  assert.equal(completed.lastActivityAt, finalInspection.completedAt);
  assert.equal(getRouteJourney(completed.stops).nextVisit, undefined);

  await json(await request(`/admin/users/${technician.id}`, {
    method: 'PATCH', credentials: adminSession,
    body: { role: 'technician', active: true, permissionOverrides: { grant: [], revoke: ['inspections:read'] } },
  }));
  const { route: restricted } = await json<{ route: MaintenanceRoute }>(await request(routePath, { credentials: fieldSession }));
  assert.equal(restricted.status, 'complete');
  assert.ok(restricted.stops.every((stop) => stop.stations.every((station) => station.completed && !station.inspection)));
  assert.equal((await request(photoPath, { credentials: fieldSession })).status, 403);

  const historyPath = `/admin/stations/${first.id}/inspections`;
  const history = await json<{ inspections: Inspection[]; nextCursor: string }>(await request(historyPath, { credentials: adminSession }));
  assert.equal(history.inspections.length, 25);
  assert.equal(history.inspections[0].id, inspection.id);
  assert.deepEqual(history.inspections[0].photos, inspection.photos);
  const older = await json<{ inspections: Inspection[]; nextCursor: null }>(await request(`${historyPath}?before=${history.nextCursor}`, { credentials: adminSession }));
  assert.equal(older.inspections.length, 1);
  assert.equal(older.nextCursor, null);
  assert.equal(older.inspections[0].condition, 'not_recorded');
  assert.deepEqual(older.inspections[0].maintenance?.legacyMeasurements, [{ label: 'Pump A voltage', value: '230 / 235 V' }]);

  const matching = await json<{ inspections: Inspection[] }>(await request(
    `${historyPath}?q=EARLIER&condition=not_recorded&service=preventive_maintenance`, { credentials: adminSession },
  ));
  assert.deepEqual(matching.inspections.map(({ id }) => id), [older.inspections[0].id]);
  const filteredPage = await json<{ inspections: Inspection[] }>(await request(
    `${historyPath}?q=Earlier&before=${history.nextCursor}`, { credentials: adminSession },
  ));
  assert.deepEqual(filteredPage.inspections.map(({ id }) => id), [older.inspections[0].id]);
  const literal = await json<{ inspections: Inspection[] }>(await request(`${historyPath}?q=.*`, { credentials: adminSession }));
  assert.equal(literal.inspections.length, 0);
  const directPath = `${historyPath}/${older.inspections[0].id}`;
  const directRecord = await json<{ inspection: Inspection }>(await request(directPath, { credentials: adminSession }));
  assert.equal(directRecord.inspection.id, older.inspections[0].id);
  assert.equal((await request(directPath, { credentials: fieldSession })).status, 401);
  assert.equal((await request(directPath.replace(first.id, second.id), { credentials: adminSession })).status, 404);

  const standalonePath = '/stations/' + second.id + '/inspections';
  const standaloneInput = {
    condition: 'normal', notes: '', photos: visit.photos, recordedAt, clientVisitId: randomUUID().replace(/-/g, ''),
  };
  const submitStandalone = (body: unknown = standaloneInput) => request(standalonePath, {
    method: 'POST', credentials: fieldSession, body,
  });
  const { inspection: standalone } = await json<{ inspection: Inspection }>(await submitStandalone(), 201);
  assert.equal(standalone.photos?.length, 1);
  assert.equal(standalone.routeId, undefined);
  assert.equal(standalone.completedAt, recordedAt);
  const { inspection: replayed } = await json<{ inspection: Inspection }>(await submitStandalone());
  assert.deepEqual(replayed, standalone);
  assert.equal(await InspectionModel.countDocuments({ clientVisitId: standaloneInput.clientVisitId }), 1);
  assert.equal((await submitStandalone({ ...standaloneInput, notes: 'different payload' })).status, 409);
  assert.equal((await submitStandalone({
    ...standaloneInput, clientVisitId: randomUUID().replace(/-/g, ''),
    recordedAt: new Date(Date.now() + 24 * 60 * 60_000).toISOString(),
  })).status, 400);

  const { route: dispatch } = await json<{ route: MaintenanceRoute }>(await request('/admin/routes', {
    method: 'POST', credentials: adminSession,
    body: {
      name: 'Dispatch workflow', scheduledDate: '2026-12-08', assignedTo: technician.id,
      stops: [first, second, third].map((station) => ({ name: station.name, stationIds: [station.id] })),
    },
  }), 201);
  const dispatchUrl = '/routes/' + dispatch.id;
  const editInput = (route: MaintenanceRoute) => ({
    revision: route.revision, name: route.name, scheduledDate: route.scheduledDate, assignedTo: route.assignedTo.id,
    stops: route.stops.map(({ id, name, stations }) => ({ id, name, stationIds: stations.map((station) => station.id) })),
  });
  const editDispatch = (body: unknown) => request('/admin' + dispatchUrl, { credentials: adminSession, method: 'PATCH', body });
  const draft = editInput(dispatch);
  const changed = { ...draft, assignedTo: otherTech.id, scheduledDate: '2026-12-09', stops: [draft.stops[1], draft.stops[0], draft.stops[2]] };
  const { route: reassigned } = await json<{ route: MaintenanceRoute }>(await editDispatch(changed));
  assert.equal(reassigned.assignedTo.id, otherTech.id);
  assert.equal(reassigned.scheduledDate, '2026-12-09');
  assert.equal(reassigned.stops[0].id, dispatch.stops[1].id);
  assert.equal(reassigned.revision, 1);
  assert.equal((await editDispatch(changed)).status, 409);
  assert.equal((await request(dispatchUrl, { credentials: fieldSession })).status, 404);

  const report = (stop: RouteStop, body: unknown) => request(
    dispatchUrl + '/stops/' + stop.id + '/stations/' + stop.stations[0].id + '/inspection',
    { method: 'POST', credentials: otherFieldSession, body },
  );
  assert.equal((await report(reassigned.stops[0], { exceptionReason: 'other', notes: '  ' })).status, 400);
  const accessIssue = {
    exceptionReason: 'locked_gate', notes: 'Access gate was locked.', recordedAt,
    clientVisitId: randomUUID().replace(/-/g, ''), photos: visit.photos,
  };
  const { inspection: exception } = await json<{ inspection: Inspection }>(await report(reassigned.stops[0], accessIssue), 201);
  assert.equal(exception.routeException?.reason, 'locked_gate');
  assert.equal(exception.completedAt, recordedAt);
  assert.deepEqual((await json<{ inspection: Inspection }>(await report(reassigned.stops[0], accessIssue))).inspection, exception);
  assert.equal((await report(reassigned.stops[0], visit)).status, 409);

  const { route: started } = await json<{ route: MaintenanceRoute }>(await request(dispatchUrl, { credentials: otherFieldSession }));
  assert.equal(started.assignmentLocked, true);
  assert.deepEqual(started.lockedStopIds, [reassigned.stops[0].id]);
  assert.equal(started.completedStations, 0);
  assert.equal(started.exceptionStations, 1);
  assert.equal(started.handledStops, 1);
  assert.equal(started.status, 'in_progress');
  const initialJourney = getRouteJourney(started.stops);
  assert.equal(initialJourney.stopProgress[0].status, 'complete_with_exceptions');
  assert.equal(initialJourney.nextVisit?.stop.id, started.stops[1].id);
  const startedDraft = editInput(started);
  assert.equal((await editDispatch({ ...startedDraft, assignedTo: technician.id })).status, 409);
  assert.equal((await editDispatch({
    ...startedDraft, stops: [startedDraft.stops[1], startedDraft.stops[0], startedDraft.stops[2]],
  })).status, 409);
  const { route: reordered } = await json<{ route: MaintenanceRoute }>(await editDispatch({
    ...startedDraft, stops: [startedDraft.stops[0], startedDraft.stops[2], startedDraft.stops[1]],
  }));
  assert.equal(reordered.stops[1].id, started.stops[2].id);
  await json(await report(reordered.stops[1], visit), 201);
  await json(await report(reordered.stops[2], { exceptionReason: 'unsafe_access', notes: '' }), 201);
  const { route: finished } = await json<{ route: MaintenanceRoute }>(await request('/admin' + dispatchUrl, { credentials: adminSession }));
  const { routes } = await json<{ routes: RouteSummary[] }>(await request('/admin/routes', { credentials: adminSession }));
  assert.equal(routes.find(({ id }) => id === dispatch.id)?.status, 'complete_with_exceptions');
  assert.equal(finished.completedStations, 1);
  assert.equal(finished.exceptionStations, 2);
  assert.equal(finished.handledStops, 3);
  assert.equal(getRouteJourney(finished.stops).nextVisit, undefined);

  const followUpPath = '/admin/routes/follow-ups';
  const open = await json<{ followUps: RouteFollowUp[] }>(await request(followUpPath, { credentials: adminSession }));
  assert.equal(open.followUps.length, 2);
  const item = open.followUps.find(({ id }) => id === exception.id);
  assert.equal(item?.station.id, second.id);
  assert.equal(item?.notes, accessIssue.notes);
  assert.deepEqual(item?.photos, exception.photos);
  const exceptionHistory = '/admin/stations/' + second.id + '/inspections/' + exception.id;
  assert.equal((await request(exceptionHistory, { credentials: adminSession })).status, 404);
  assert.equal((await request(exceptionHistory + '/photos/' + exception.photos?.[0].id, { credentials: adminSession })).status, 200);
  const resolve = () => request(followUpPath + '/' + exception.id, {
    credentials: adminSession, method: 'PATCH', body: { resolution: 'Access restored and serviced on return visit.' },
  });
  assert.equal((await resolve()).status, 204);
  assert.equal((await resolve()).status, 409);
  const remaining = await json<{ followUps: RouteFollowUp[] }>(await request(followUpPath, { credentials: adminSession }));
  assert.equal(remaining.followUps.length, 1);
  const resolved = await json<{ followUps: RouteFollowUp[] }>(await request(followUpPath + '?status=resolved', { credentials: adminSession }));
  assert.equal(resolved.followUps[0].id, exception.id);
  assert.match(resolved.followUps[0].resolution ?? '', /Access restored/);

  const { route: racing } = await json<{ route: MaintenanceRoute }>(await request('/admin/routes', {
    method: 'POST', credentials: adminSession, body: {
      name: 'Simultaneous route update', scheduledDate: '2026-12-08', assignedTo: otherTech.id,
      stops: [{ name: first.name, stationIds: [first.id] }],
    },
  }), 201);
  const racingUrl = '/routes/' + racing.id;
  const [submitted, reassignedDuringSave] = await Promise.all([
    request(racingUrl + '/stops/' + racing.stops[0].id + '/stations/' + first.id + '/inspection', {
      method: 'POST', body: visit, credentials: otherFieldSession,
    }),
    request('/admin' + racingUrl, {
      method: 'PATCH', body: { ...editInput(racing), assignedTo: technician.id }, credentials: adminSession,
    }),
  ]);
  if (submitted.status === 201) assert.equal(reassignedDuringSave.status, 409);
  else {
    assert.equal(reassignedDuringSave.status, 200);
    assert.ok([404, 409].includes(submitted.status));
  }

});
