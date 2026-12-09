import { hasPermission, type MaintenanceRoute, type RouteSummary, type User } from '@pm/contracts';
import { maintenanceDate, routeStatus } from '@pm/core';
import type { Types } from 'mongoose';
import { ApiError } from '../errors.js';
import { toInspection, toRouteException } from '../inspection-record.js';
import { InspectionModel, RouteModel, type RouteDocument } from '../models.js';
import { stationSchedules } from '../stations/schedules.js';
import { objectIdInput } from '../validation.js';

interface StopActivity {
  completed: number;
  exceptions: number;
  lastActivityAt: Date;
}

function toSummary(route: RouteDocument, activity: ReadonlyMap<string, StopActivity>): RouteSummary {
  let stationCount = 0;
  let completedStations = 0;
  let completedStops = 0;
  let handledStops = 0;
  let exceptionStations = 0;
  let lastActivityAt: Date | undefined;

  for (const stop of route.stops) {
    const count = stop.stations.length;
    const progress = activity.get(stop._id.toString());
    stationCount += count;
    if (!progress) continue;
    completedStations += progress.completed;
    exceptionStations += progress.exceptions;
    if (progress.completed === count) completedStops++;
    if (progress.completed + progress.exceptions === count) handledStops++;
    if (!lastActivityAt || progress.lastActivityAt > lastActivityAt) lastActivityAt = progress.lastActivityAt;
  }

  return {
    id: route.id,
    name: route.name,
    scheduledDate: route.scheduledDate,
    assignedTo: { id: route.assignedToId.toString(), name: route.assignedToName },
    status: routeStatus(completedStations, stationCount, exceptionStations),
    stopCount: route.stops.length,
    completedStops,
    stationCount,
    completedStations,
    exceptionStations,
    handledStops,
    lastActivityAt: lastActivityAt?.toISOString(),
  };
}

export async function listRoutes(assignedToId?: string) {
  const routes = await RouteModel.find(assignedToId ? { assignedToId } : {}).sort({ scheduledDate: -1, _id: -1 });
  if (routes.length === 0) return [];
  const activity = await InspectionModel.aggregate<StopActivity & {
    _id: { routeId: Types.ObjectId; stopId: Types.ObjectId };
  }>([
    { $match: { routeId: { $in: routes.map((route) => route._id) }, stopId: { $exists: true } } },
    {
      $group: {
        _id: { routeId: '$routeId', stopId: '$stopId' },
        completed: { $sum: { $cond: [{ $ifNull: ['$routeException.reason', false] }, 0, 1] } },
        exceptions: { $sum: { $cond: [{ $ifNull: ['$routeException.reason', false] }, 1, 0] } },
        lastActivityAt: { $max: '$completedAt' },
      },
    },
  ]);
  const byRoute = new Map<string, Map<string, StopActivity>>();
  for (const { _id, completed, exceptions, lastActivityAt } of activity) {
    const routeId = _id.routeId.toString();
    const byStop = byRoute.get(routeId) ?? new Map<string, StopActivity>();
    byStop.set(_id.stopId.toString(), { completed, exceptions, lastActivityAt });
    byRoute.set(routeId, byStop);
  }
  return routes.map((route) => toSummary(route, byRoute.get(route.id) ?? new Map()));
}

export async function getRoute(id: unknown, assignedToId?: string) {
  const _id = objectIdInput.parse(id);
  const route = await RouteModel.findOne(assignedToId ? { _id, assignedToId } : { _id });
  if (!route) throw new ApiError(404, 'not_found', 'Route not found.');
  return route;
}

export async function toRoute(route: RouteDocument, user?: User): Promise<MaintenanceRoute> {
  const includeInspections = hasPermission(user, 'inspections:read');
  const includeSchedules = includeInspections || hasPermission(user, 'inspections:write');
  const stations = new Map(route.stops.flatMap((stop) => stop.stations.map(({ stationId }) => [stationId.toString(), stationId])));
  const today = maintenanceDate();
  const [inspections, schedules] = await Promise.all([
    InspectionModel.find({ routeId: route._id, stopId: { $exists: true } }),
    includeSchedules ? stationSchedules([...stations.values()], route.scheduledDate > today ? route.scheduledDate : today) : undefined,
  ]);
  const byVisit = new Map(inspections.map((inspection) => [
    `${inspection.stopId}:${inspection.stationId}`, inspection,
  ]));
  const activity = new Map<string, StopActivity>();
  for (const inspection of inspections) {
    const stopId = inspection.stopId?.toString();
    if (!stopId) continue;
    const previous = activity.get(stopId);
    activity.set(stopId, {
      completed: (previous?.completed ?? 0) + (inspection.routeException ? 0 : 1),
      exceptions: (previous?.exceptions ?? 0) + (inspection.routeException ? 1 : 0),
      lastActivityAt: previous && previous.lastActivityAt > inspection.completedAt
        ? previous.lastActivityAt : inspection.completedAt,
    });
  }
  return {
    ...toSummary(route, activity),
    revision: route.revision,
    assignmentLocked: Boolean(route.startedAt || activity.size),
    lockedStopIds: [...new Set([...route.lockedStopIds.map(String), ...activity.keys()])],
    stops: route.stops.map((stop) => ({
      id: stop._id.toString(),
      name: stop.name,
      stations: stop.stations.map((station) => {
        const inspection = byVisit.get(`${stop._id}:${station.stationId}`);
        return {
          id: station.stationId.toString(),
          name: station.name,
          location: station.location,
          stationCode: station.stationCode,
          schedule: inspection ? undefined : schedules?.get(station.stationId.toString()),
          completed: Boolean(inspection && !inspection.routeException),
          inspection: includeInspections && inspection && !inspection.routeException ? toInspection(inspection) : undefined,
          exception: inspection ? toRouteException(inspection, includeInspections) : undefined,
        };
      }),
    })),
  };
}
