import mongoose, { type Types } from 'mongoose';
import { AccountModel, RouteModel } from '../models.js';
import { AuditEventModel, type AuditEvent } from './events.js';

interface AuditOutbox {
  _id: Types.ObjectId;
  pendingAuditEvents: AuditEvent[];
}

export async function drainAuditOutboxes() {
  const db = mongoose.connection.db;
  if (!db) return;

  for (const name of [AccountModel.collection.collectionName, RouteModel.collection.collectionName]) {
    const collection = db.collection<AuditOutbox>(name);
    const outboxes = collection.find({ 'pendingAuditEvents._id': { $exists: true } },
      { projection: { pendingAuditEvents: 1 }, limit: 100 });
    for await (const { _id, pendingAuditEvents } of outboxes) {
      // Retrying an archive write after a crash preserves the event's original ID and timestamp.
      await AuditEventModel.collection.bulkWrite(pendingAuditEvents.map(({ _id: eventId, ...event }) => ({
        updateOne: { filter: { _id: eventId }, update: { $setOnInsert: event }, upsert: true },
      })));
      await collection.updateOne({ _id }, {
        $pull: { pendingAuditEvents: { _id: { $in: pendingAuditEvents.map((event) => event._id) } } },
      });
    }
  }
}

export function startAuditDrain() {
  let running: Promise<void> | undefined;

  function poll() {
    if (running) return;
    running = drainAuditOutboxes()
      .catch(() => console.error('Unable to archive pending audit events. The API will retry.'))
      .finally(() => { running = undefined; });
  }

  const timer = setInterval(poll, 10_000);
  timer.unref();
  poll();
  return async () => {
    clearInterval(timer);
    await running;
  };
}
