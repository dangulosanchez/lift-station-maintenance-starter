import { hasPermission, type RouteFollowUp, type User } from '@pm/contracts';
import type { Router } from 'express';
import { z } from 'zod';
import { requirePermission } from '../auth.js';
import { ApiError } from '../errors.js';
import { toRouteException } from '../inspection-record.js';
import { InspectionModel, RouteModel } from '../models.js';
import { publishRouteChange } from './progress-events.js';
import { objectIdInput } from '../validation.js';

export function registerRouteFollowUps(router: Router) {
  const read = requirePermission('routes:read', 'stations:read');
  const manage = requirePermission('routes:read', 'routes:manage', 'stations:read');

  router.get('/follow-ups', read, async (req, res) => {
    const status = z.enum(['open', 'resolved']).default('open').parse(req.query.status);
    const user: User = res.locals.user;
    const includeNotes = hasPermission(user, 'inspections:read');
    const records = await InspectionModel.find({
      'routeException.reason': { $exists: true },
      'routeException.resolvedAt': { $exists: status === 'resolved' },
    }).sort({ completedAt: -1, _id: -1 });

    const routes = await RouteModel.find({ _id: { $in: records.flatMap(({ routeId }) => routeId ? [routeId] : []) } });
    const byRoute = new Map(routes.map((route) => [route.id, route]));
    const followUps: RouteFollowUp[] = [];
    for (const record of records) {
      const route = byRoute.get(record.routeId?.toString() ?? '');
      const stop = route?.stops.find(({ _id }) => _id.equals(record.stopId));
      const station = stop?.stations.find(({ stationId }) => stationId.equals(record.stationId));
      const exception = toRouteException(record, includeNotes);
      if (!route || !station || !exception) continue;
      followUps.push({
        ...exception,
        routeId: route.id,
        routeName: route.name,
        scheduledDate: route.scheduledDate,
        station: { id: station.stationId.toString(), name: station.name, location: station.location, stationCode: station.stationCode },
      });
    }
    res.json({ followUps });
  });

  router.patch('/follow-ups/:id', manage, async (req, res) => {
    const _id = objectIdInput.parse(req.params.id);
    const { resolution } = z.strictObject({
      resolution: z.string().trim().min(1, 'Enter a resolution note.').max(4000),
    }).parse(req.body);
    const updated = await InspectionModel.findOneAndUpdate({
      _id, 'routeException.reason': { $exists: true }, 'routeException.resolvedAt': { $exists: false },
    }, {
      $set: {
        'routeException.resolvedAt': new Date(),
        'routeException.resolvedBy': res.locals.user.name,
        'routeException.resolvedById': res.locals.user.id,
        'routeException.resolution': resolution,
      },
    }, { returnDocument: 'after', runValidators: true });
    if (!updated) throw new ApiError(409, 'follow_up_unavailable', 'This follow-up is already resolved or no longer available. Refresh the list.');
    if (updated.routeId) publishRouteChange(updated.routeId);
    res.sendStatus(204);
  });
}
