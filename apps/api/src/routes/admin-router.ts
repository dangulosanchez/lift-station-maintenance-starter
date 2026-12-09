import { Router, type Request, type Response } from 'express';
import { auditRejectedWrite } from '../audit/rejected-write.js';
import { requirePermission } from '../auth.js';
import { RouteModel } from '../models.js';
import { objectIdInput } from '../validation.js';
import { editRouteInput, newRouteInput } from './assignment-input.js';
import { createRoute, listRouteAssignees, updateRoute } from './dispatch.js';
import { registerRouteFollowUps } from './follow-ups.js';
import { sendRouteProgress } from './progress-events.js';
import { getRoute, listRoutes, toRoute } from './queries.js';

export function createAdminRouteRouter() {
  const router = Router();
  const read = requirePermission('routes:read', 'stations:read');
  const manage = requirePermission('routes:manage', 'stations:read');

  router.get('/', read, async (_req, res) => {
    res.json({ routes: await listRoutes() });
  });

  router.get('/events', read, sendRouteProgress);

  router.get('/assignees', manage, async (_req, res) => {
    res.json({ assignees: await listRouteAssignees() });
  });

  registerRouteFollowUps(router);

  router.get('/:id', read, async (req, res) => {
    const route = await getRoute(req.params.id);
    res.json({ route: await toRoute(route, res.locals.user) });
  });

  router.post('/', manage, async (req, res) => {
    const route = await createRoute(newRouteInput.parse(req.body));
    res.status(201).json({ route: await toRoute(route, res.locals.user) });
  });

  router.patch('/:id', requirePermission('routes:read', 'routes:manage', 'stations:read'), async (req: Request, res: Response) => {
    const route = await updateRoute(req.params.id, editRouteInput.parse(req.body), res.locals.user.id);
    res.json({ route: await toRoute(route, res.locals.user) });
  }, auditRejectedWrite('route.reassign', async (req, id) => {
    const assignee = objectIdInput.safeParse(req.body?.assignedTo);
    if (!assignee.success) return false;
    return Boolean(await RouteModel.exists({ _id: id, assignedToId: { $ne: assignee.data } }));
  }));

  return router;
}
