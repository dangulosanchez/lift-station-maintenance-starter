import { EventEmitter } from 'node:events';
import { hasPermission } from '@pm/contracts';
import type { RequestHandler } from 'express';
import mongoose, { type Types } from 'mongoose';
import { getSessionUser } from '../auth.js';
import { InspectionModel } from '../models.js';

interface RouteProgress {
  routeId: string;
  stopId?: string;
  stationId?: string;
}

interface RouteVisit {
  _id: Types.ObjectId;
  routeId?: Types.ObjectId;
  stopId?: Types.ObjectId;
  stationId: Types.ObjectId;
}

const progress = new EventEmitter().setMaxListeners(0);
const delivered = new Set<string>();

export function publishRouteProgress(visit: RouteVisit) {
  if (!visit.routeId || !visit.stopId) return;
  const id = visit._id.toString();
  if (delivered.has(id)) return;
  delivered.add(id);
  if (delivered.size > 500) {
    const oldest = delivered.values().next();
    if (!oldest.done) delivered.delete(oldest.value);
  }
  const event: RouteProgress = {
    routeId: visit.routeId.toString(),
    stopId: visit.stopId.toString(),
    stationId: visit.stationId.toString(),
  };
  progress.emit('visit', event);
}

export function publishRouteChange(id: Types.ObjectId) {
  progress.emit('visit', { routeId: id.toString() } satisfies RouteProgress);
}

export const sendRouteProgress: RequestHandler = (req, res) => {
  res.set({
    'Cache-Control': 'no-store, no-transform',
    'Content-Type': 'text/event-stream',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();
  res.write('retry: 3000\n: connected\n\n');

  const pending = new Map<string, RouteProgress>();
  let authorizing = false;
  let closed = false;

  async function flush(heartbeat = false) {
    if (authorizing || closed || res.writableEnded) return;
    authorizing = true;
    try {
      const user = await getSessionUser(req, 'admin');
      if (closed) return;
      const required = ['admin:access', 'routes:read', 'stations:read'] as const;
      if (!required.every((permission) => hasPermission(user, permission))) {
        res.end('event: session-ended\ndata: {}\n\n');
        return;
      }
      for (const event of pending.values()) {
        const accepted = res.write(`event: route-progress\ndata: ${JSON.stringify(event)}\n\n`);
        if (!accepted) {
          // Close slow clients. EventSource reconnects and refreshes the current route state.
          res.end();
          break;
        }
      }
      pending.clear();
      if (heartbeat && !res.writableEnded) res.write(': heartbeat\n\n');
    } catch {
      if (!closed) res.end();
    } finally {
      authorizing = false;
    }
  }

  function schedule(event: RouteProgress) {
    pending.set(event.routeId + ':' + event.stopId + ':' + event.stationId, event);
    if (pending.size > 300) {
      res.end();
      return;
    }
    void flush();
  }

  progress.on('visit', schedule);
  const timer = setInterval(() => { void flush(true); }, 15000);
  res.once('close', () => {
    closed = true;
    clearInterval(timer);
    progress.off('visit', schedule);
  });
};

export async function watchRouteProgress() {
  const server = await mongoose.connection.db?.admin().command({ hello: 1 });
  if (!server?.setName && server?.msg !== 'isdbgrid') return undefined;

  const changes = InspectionModel.watch([
    { $match: { operationType: 'insert', 'fullDocument.routeId': { $exists: true }, 'fullDocument.stopId': { $exists: true } } },
    { $project: { 'fullDocument.photoFiles': 0 } },
  ]);
  changes.on('change', (change) => {
    if (change.operationType === 'insert') publishRouteProgress(change.fullDocument);
  });
  changes.on('error', () => {
    console.warn('MongoDB route progress stream ended. Local API writes still publish updates.');
    void changes.close().catch(() => undefined);
  });
  return changes;
}
