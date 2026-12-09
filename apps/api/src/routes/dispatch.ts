import { hasPermission, type RouteAssignee, type RouteAssignmentInput, type RouteUpdateInput, type User } from '@pm/contracts';
import { Types } from 'mongoose';
import { makeAuditEvent } from '../audit/events.js';
import { toUser } from '../auth.js';
import { ApiError } from '../errors.js';
import { AccountModel, InspectionModel, RouteModel, StationModel } from '../models.js';
import { publishRouteChange } from './progress-events.js';
import { getRoute } from './queries.js';

function revisionFilter(revision: number) {
  return revision === 0 ? { $or: [{ revision: 0 }, { revision: { $exists: false } }] } : { revision };
}

async function eligibleAssignee(id: string) {
  const assignee = await AccountModel.findById(id);
  if (!assignee || !canCompleteRoute(toUser(assignee))) {
    throw new ApiError(400, 'invalid_assignee', 'Choose an active account with mobile route and inspection access.');
  }
  return { assignedToId: assignee._id, assignedToName: assignee.name };
}

async function buildStops(stops: RouteUpdateInput['stops']) {
  const stationIds = [...new Set(stops.flatMap((stop) => stop.stationIds))];
  const stations = await StationModel.find({ _id: { $in: stationIds } });
  const byId = new Map(stations.map(({ _id, id, name, location, stationCode }) => [
    id, { stationId: _id, name, location, stationCode: stationCode ?? undefined },
  ]));
  return stops.map(({ id, name, stationIds }) => ({
    _id: new Types.ObjectId(id),
    name,
    stations: stationIds.map((stationId) => {
      const station = byId.get(stationId);
      if (!station) throw new ApiError(400, 'invalid_station', 'One of the selected stations could not be found.');
      return station;
    }),
  }));
}

function canCompleteRoute(user: User) {
  return hasPermission(user, 'routes:read') && hasPermission(user, 'stations:read')
    && hasPermission(user, 'inspections:write');
}

export async function listRouteAssignees(): Promise<RouteAssignee[]> {
  const accounts = await AccountModel.find({ active: true }).sort({ name: 1, _id: 1 });
  return accounts.map(toUser).filter(canCompleteRoute).map(({ id, name }) => ({ id, name }));
}

export async function createRoute(input: RouteAssignmentInput) {
  const [assignment, stops] = await Promise.all([eligibleAssignee(input.assignedTo), buildStops(input.stops)]);
  const route = await RouteModel.create({ name: input.name, scheduledDate: input.scheduledDate, ...assignment, stops });
  publishRouteChange(route._id);
  return route;
}

export async function updateRoute(id: unknown, input: RouteUpdateInput, actorId: string) {
  const route = await getRoute(id);
  const conflict = () => new ApiError(409, 'route_updated', 'This route changed while you were editing it. Reopen the editor for the latest assignment.');
  if (input.revision !== route.revision) throw conflict();

  const oldStops = new Map(route.stops.map((stop) => [stop._id.toString(), stop]));
  if (input.stops.some(({ id }) => id && !oldStops.has(id))) {
    throw new ApiError(400, 'invalid_stop', 'One of these stops does not belong to this route.');
  }
  const recordedStops = await InspectionModel.distinct('stopId', { routeId: route._id, stopId: { $exists: true } });
  const lockedStops = new Set([...route.lockedStopIds, ...recordedStops].map(String));
  const assignmentLocked = Boolean(route.startedAt || lockedStops.size);
  let stops;
  let assignment = { assignedToId: route.assignedToId, assignedToName: route.assignedToName };
  if (assignmentLocked) {
    const membershipChanged = input.stops.length !== route.stops.length || input.stops.some((stop, index) => {
      const original = stop.id && oldStops.get(stop.id);
      const lockedPosition = lockedStops.has(route.stops[index]?._id.toString());
      return !original || (lockedPosition && stop.id !== route.stops[index]._id.toString()) ||
        original.stations.length !== stop.stationIds.length ||
        original.stations.some((station, stationIndex) => !station.stationId.equals(stop.stationIds[stationIndex]));
    });
    if (membershipChanged || input.assignedTo !== route.assignedToId.toString() || input.scheduledDate !== route.scheduledDate) {
      throw new ApiError(409, 'route_started', 'Work has started. You can rename the route or reorder stops that have not started.');
    }
    stops = input.stops.map(({ id, name }) => {
      const original = oldStops.get(id!);
      return { _id: original!._id, name, stations: original!.stations };
    });
  } else {
    [assignment, stops] = await Promise.all([eligibleAssignee(input.assignedTo), buildStops(input.stops)]);
  }
  const reassignment = !route.assignedToId.equals(assignment.assignedToId)
    ? makeAuditEvent(actorId, 'route.reassign', route._id, 'succeeded', {
      previousAssigneeId: route.assignedToId, assigneeId: assignment.assignedToId,
    })
    : undefined;
  const updated = await RouteModel.findOneAndUpdate({ _id: route._id, ...revisionFilter(input.revision) }, {
    $set: { ...assignment, name: input.name, scheduledDate: input.scheduledDate, stops },
    $inc: { revision: 1 },
    ...(reassignment && { $push: { pendingAuditEvents: reassignment } }),
  }, { returnDocument: 'after', runValidators: true });
  if (!updated) throw conflict();
  publishRouteChange(updated._id);
  return updated;
}
