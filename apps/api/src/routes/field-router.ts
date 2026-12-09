import { Router } from 'express';
import { requirePermission } from '../auth.js';
import { routeExceptionInput, routeInspectionInput } from '../inspection-input.js';
import { inspectionJson } from '../inspection-photos.js';
import { getRoute, listRoutes, toRoute } from './queries.js';
import { recordRouteVisit } from './record-visit.js';

export function createFieldRouteRouter() {
  const router = Router();
  router.use(requirePermission('routes:read', 'stations:read'));

  router.get('/', async (_req, res) => {
    res.json({ routes: await listRoutes(res.locals.user.id) });
  });

  router.get('/:id', async (req, res) => {
    const user = res.locals.user;
    const route = await getRoute(req.params.id, user.id);
    res.json({ route: await toRoute(route, user) });
  });

  router.post('/:routeId/stops/:stopId/stations/:stationId/inspection',
    requirePermission('inspections:write'), inspectionJson, async (req, res) => {
      const input = req.body && 'exceptionReason' in Object(req.body)
        ? routeExceptionInput.parse(req.body)
        : routeInspectionInput.parse(req.body);
      const { routeId, stopId, stationId } = req.params;
      const { inspection, created } = await recordRouteVisit({ routeId, stopId, stationId }, input, res.locals.user);
      res.status(created ? 201 : 200).json({ inspection });
    });

  return router;
}
