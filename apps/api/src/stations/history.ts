import { INSPECTION_CONDITION_LABELS, SERVICE_TYPE_LABELS, type InspectionCondition, type ServiceType } from '@pm/contracts';
import type { RequestHandler } from 'express';
import { z } from 'zod';
import { ApiError } from '../errors.js';
import { toInspection } from '../inspection-record.js';
import { InspectionModel } from '../models.js';
import { objectIdInput } from '../validation.js';
import { getStation } from './station-records.js';

const historyQuery = z.object({
  before: objectIdInput.optional(),
  q: z.string().trim().max(120).optional(),
  condition: z.enum(Object.keys(INSPECTION_CONDITION_LABELS) as InspectionCondition[]).optional(),
  service: z.union([z.enum(Object.keys(SERVICE_TYPE_LABELS) as ServiceType[]), z.literal('general')]).optional(),
});

export const getInspection: RequestHandler = async (req, res) => {
  const inspection = await InspectionModel.findOne({
    _id: objectIdInput.parse(req.params.inspectionId), stationId: objectIdInput.parse(req.params.id), routeException: { $exists: false },
  });
  if (!inspection) throw new ApiError(404, 'not_found', 'This visit could not be found at this station.');
  res.json({ inspection: toInspection(inspection) });
};

export const listInspectionHistory: RequestHandler = async (req, res) => {
  const station = await getStation(req.params.id);
  const { before: cursorId, condition, service, q } = historyQuery.parse(req.query);
  const cursor = cursorId && await InspectionModel.findOne({ _id: cursorId, stationId: station._id, routeException: { $exists: false } }).select('completedAt');
  if (cursorId && !cursor) {
    throw new ApiError(400, 'invalid_cursor', 'This inspection history page could not be found.');
  }
  const before = cursor && {
    $or: [
      { completedAt: { $lt: cursor.completedAt } },
      { completedAt: cursor.completedAt, _id: { $lt: cursor._id } },
    ],
  };
  const match = q && new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const pageSize = 25;
  const page = await InspectionModel.find({
    stationId: station._id,
    routeException: { $exists: false },
    ...(condition && { condition }),
    ...(service && { 'maintenance.serviceType': service === 'general' ? { $exists: false } : service }),
    ...(before && { $and: [before] }),
    ...(match && { $or: [{ completedBy: match }, { notes: match }] }),
  })
    .sort({ completedAt: -1, _id: -1 }).limit(pageSize + 1);
  const inspections = page.slice(0, pageSize);
  res.json({
    inspections: inspections.map(toInspection),
    nextCursor: page.length > pageSize ? inspections.at(-1)?.id ?? null : null,
  });
};

export const listRecentInspections: RequestHandler = async (req, res) => {
  const station = await getStation(req.params.id);
  const inspections = await InspectionModel.find({ stationId: station._id, routeException: { $exists: false } })
    .sort({ completedAt: -1, _id: -1 }).limit(50);
  res.json({ inspections: inspections.map(toInspection) });
};
