import type {
  MaintenanceRoute, RouteAssignee, RouteAssignmentInput, RouteFollowUp, RouteSummary, RouteUpdateInput,
} from '@pm/contracts';
import { mutation, query } from './endpoint.js';

const fieldPath = '/routes';
const adminPath = '/admin/routes';
const followUpPath = adminPath + '/follow-ups';

function fieldRoutePath(id: string) {
  return fieldPath + '/' + encodeURIComponent(id);
}

function adminRoutePath(id: string) {
  return adminPath + '/' + encodeURIComponent(id);
}

export const adminRoutes = {
  list: query<{ routes: RouteSummary[] }>(adminPath),
  detail: (id: string) => query<{ route: MaintenanceRoute }>(adminRoutePath(id)),
  assignees: query<{ assignees: RouteAssignee[] }>(adminPath + '/assignees'),
  followUps: (status: 'open' | 'resolved') => query<{ followUps: RouteFollowUp[] }>(followUpPath + '?status=' + status),
  eventsPath: '/api' + adminPath + '/events',
  create: (input: RouteAssignmentInput) => mutation<{ route: MaintenanceRoute }>(adminPath, 'POST', input),
  update: (id: string, input: RouteUpdateInput) => mutation<{ route: MaintenanceRoute }>(adminRoutePath(id), 'PATCH', input),
  resolveFollowUp: (id: string, resolution: string | null) => mutation<void>(
    followUpPath + '/' + encodeURIComponent(id), 'PATCH', { resolution },
  ),
};

export const fieldRoutes = {
  list: query<{ routes: RouteSummary[] }>(fieldPath),
  detail: (id: string) => query<{ route: MaintenanceRoute }>(fieldRoutePath(id)),
  visitPath: (routeId: string, stopId: string, stationId: string) =>
    fieldRoutePath(routeId) + '/stops/' + encodeURIComponent(stopId) + '/stations/' + encodeURIComponent(stationId) + '/inspection',
};
