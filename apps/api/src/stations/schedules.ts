import type { ChecklistItem, CheckResult, MaintenanceSchedule } from '@pm/contracts';
import { maintenanceDate, maintenanceSchedule, PERIODIC_CHECKLIST_ITEMS, type MaintenanceCheckRecord } from '@pm/core';
import type { Types } from 'mongoose';
import { InspectionModel } from '../models.js';

export async function stationSchedules(stationIds: Types.ObjectId[], asOf = maintenanceDate()) {
  if (stationIds.length === 0) return new Map<string, MaintenanceSchedule>();
  const checks = await InspectionModel.aggregate<{
    _id: { station: Types.ObjectId; item: ChecklistItem }; result: CheckResult; completedAt: Date;
  }>([
    { $match: { stationId: { $in: stationIds }, $or: PERIODIC_CHECKLIST_ITEMS.map((id) => ({ [`maintenance.checklist.${id}`]: { $exists: true } })) } },
    { $sort: { completedAt: -1, _id: -1 } },
    { $project: { stationId: 1, completedAt: 1, checks: { $objectToArray: { $ifNull: ['$maintenance.checklist', {}] } } } },
    { $unwind: '$checks' },
    { $match: { 'checks.k': { $in: PERIODIC_CHECKLIST_ITEMS }, 'checks.v': { $in: ['completed', 'needs_attention', 'not_applicable'] } } },
    { $group: {
      _id: { station: '$stationId', item: '$checks.k' },
      result: { $first: '$checks.v' },
      completedAt: { $first: '$completedAt' },
    } },
  ]);

  const history = new Map<string, Partial<Record<ChecklistItem, MaintenanceCheckRecord>>>();
  for (const { _id, result, completedAt } of checks) {
    const id = _id.station.toString();
    const previous = history.get(id) ?? {};
    previous[_id.item] = { result, completedOn: maintenanceDate(completedAt) };
    history.set(id, previous);
  }
  return new Map(stationIds.map((id) => [id.toString(), maintenanceSchedule(history.get(id.toString()) ?? {}, asOf)]));
}
