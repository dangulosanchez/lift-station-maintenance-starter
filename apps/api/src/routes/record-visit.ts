import type { User } from '@pm/contracts';
import { Types } from 'mongoose';
import { ApiError } from '../errors.js';
import type { RouteVisitInput } from '../inspection-input.js';
import { decodeInspectionPhotos, storeInspectionPhotos } from '../inspection-photos.js';
import { matchesInspection, toInspection } from '../inspection-record.js';
import { InspectionModel, RouteModel, type InspectionDocument } from '../models.js';
import { objectIdInput } from '../validation.js';
import { publishRouteProgress } from './progress-events.js';
import { getRoute } from './queries.js';

export async function recordRouteVisit(
  params: { routeId: unknown; stopId: unknown; stationId: unknown },
  input: RouteVisitInput,
  user: User,
) {
  const route = await getRoute(params.routeId, user.id);
  const stopId = new Types.ObjectId(objectIdInput.parse(params.stopId));
  const stationId = new Types.ObjectId(objectIdInput.parse(params.stationId));
  const stop = route.stops.find(({ _id }) => _id.equals(stopId));
  if (!stop?.stations.some(({ stationId: id }) => id.equals(stationId))) {
    throw new ApiError(404, 'not_found', 'This station is no longer scheduled at that stop.');
  }
  const slot = { routeId: route._id, stopId, stationId };
  const exceptionReason = 'exceptionReason' in input ? input.exceptionReason : undefined;
  const maintenance = 'maintenance' in input ? input.maintenance : undefined;
  const record = { condition: 'condition' in input ? input.condition : 'not_recorded' as const, notes: input.notes, maintenance };
  const uploads = decodeInspectionPhotos(input.photos);
  function existingVisit(previous: InspectionDocument) {
    if (previous.routeException?.reason !== exceptionReason ||
        !matchesInspection(previous, record, uploads.map(({ digest }) => digest))) {
      throw new ApiError(409, 'visit_already_recorded', 'This station visit already has a different result.');
    }
    return { inspection: toInspection(previous), created: false };
  }
  const previous = await InspectionModel.findOne(slot);
  if (previous) {
    return existingVisit(previous);
  }

  const attachments = await storeInspectionPhotos(uploads);
  const receivedAt = new Date();
  // Make the dispatch edit and the first claim of a stop compete on the same MongoDB document.
  const claim = await RouteModel.updateOne({
    _id: route._id,
    assignedToId: user.id,
    stops: { $elemMatch: { _id: stopId, 'stations.stationId': stationId } },
  }, {
    $min: { startedAt: receivedAt },
    $addToSet: { lockedStopIds: stopId },
    $inc: { revision: 1 },
  });
  if (!claim.matchedCount) {
    throw new ApiError(409, 'route_updated', 'This assignment changed before the visit reached the server. Review the current route.');
  }
  let inspection;
  try {
    inspection = await InspectionModel.create({
      ...slot,
      ...record,
      ...attachments,
      routeException: exceptionReason ? { reason: exceptionReason } : undefined,
      clientVisitId: input.clientVisitId,
      completedAt: input.recordedAt ? new Date(input.recordedAt) : receivedAt,
      receivedAt,
      completedById: user.id,
      completedBy: user.name,
    });
  } catch (error) {
    if (!(error && typeof error === 'object' && 'code' in error && error.code === 11000)) throw error;
    const concurrent = await InspectionModel.findOne(slot);
    if (!concurrent) throw error;
    return existingVisit(concurrent);
  }

  publishRouteProgress(inspection);
  return { inspection: toInspection(inspection), created: true };
}
