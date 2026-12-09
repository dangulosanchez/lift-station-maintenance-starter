import { ROUTE_LIMITS } from '@pm/core';
import { z } from 'zod';
import { nameInput, objectIdInput } from '../validation.js';

const routeStopInput = z.strictObject({
  name: nameInput,
  stationIds: z.array(objectIdInput).min(1, 'Add at least one station to each stop.').max(ROUTE_LIMITS.stationsPerStop)
    .transform((ids) => ids.map((id) => id.toLowerCase()))
    .refine((ids) => new Set(ids).size === ids.length, 'A station can only appear once in a stop.'),
});

const assignmentFields = {
  name: nameInput,
  scheduledDate: z.iso.date('Choose a valid route date.'),
  assignedTo: objectIdInput.transform((id) => id.toLowerCase()),
};
const limitVisits = { message: `A route can include up to ${ROUTE_LIMITS.stationVisits} station visits.` };
function withinVisitLimit({ stops }: { stops: { stationIds: string[] }[] }) {
  return stops.reduce((count, stop) => count + stop.stationIds.length, 0) <= ROUTE_LIMITS.stationVisits;
}

export const newRouteInput = z.strictObject({
  ...assignmentFields,
  stops: z.array(routeStopInput).min(1, 'Add at least one stop.').max(ROUTE_LIMITS.stops),
}).refine(withinVisitLimit, limitVisits);

export const editRouteInput = z.strictObject({
  ...assignmentFields,
  revision: z.number().int().nonnegative(),
  stops: z.array(routeStopInput.safeExtend({
    id: objectIdInput.transform((id) => id.toLowerCase()).optional(),
  })).min(1, 'Add at least one stop.').max(ROUTE_LIMITS.stops),
}).refine(withinVisitLimit, limitVisits).refine(({ stops }) => {
  const ids = stops.flatMap(({ id }) => id ? [id] : []);
  return ids.length === new Set(ids).size;
}, 'A stop cannot appear twice on a route.');
