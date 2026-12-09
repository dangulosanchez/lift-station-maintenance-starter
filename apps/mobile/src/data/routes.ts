import { hasPermission, type MaintenanceRoute, type RouteSummary, type RouteVisitKey } from '@pm/contracts';
import { getRouteJourney, localDateKey, routeStatus } from '@pm/core';
import { fieldRoutes } from '@pm/services';
import { useMemo } from 'react';
import { useSession } from '@/auth/session';
import { useFieldResource, useOffline } from '@/data/offline';
import type { LocalVisit } from '@/data/offline-store';

export function findRouteVisit(visits: LocalVisit[], routeId: string, stopId: string, stationId: string) {
  const path = fieldRoutes.visitPath(routeId, stopId, stationId);
  return visits.find((visit) => visit.path === path);
}

export function countRouteUploads(visits: LocalVisit[], routeId: string) {
  const prefix = fieldRoutes.detail(routeId).path + '/';
  return visits.filter((visit) => visit.path.startsWith(prefix) && visit.state !== 'synced').length;
}

function applyLocalVisits(route: MaintenanceRoute, visits: LocalVisit[], includeInspection: boolean, includeSchedule: boolean): MaintenanceRoute {
  const byPath = new Map(visits.filter(({ state }) => state !== 'blocked').map((visit) => [visit.path, visit]));
  const stops = route.stops.map((stop) => ({
    ...stop,
    stations: stop.stations.map((station) => {
      const saved = station.completed || station.exception ? undefined : byPath.get(fieldRoutes.visitPath(route.id, stop.id, station.id));
      const localException = saved?.exceptionReason ? {
        id: saved.inspection?.id ?? saved.id,
        reason: saved.exceptionReason,
        reportedAt: saved.savedAt,
        reportedBy: saved.inspection?.completedBy ?? 'You',
        notes: saved.exceptionNotes,
        photos: saved.inspection?.photos,
        ...saved.inspection?.routeException,
      } : undefined;
      const exception = station.exception ?? localException;
      return {
        ...station,
        completed: station.completed || Boolean(saved && !exception),
        inspection: includeInspection && !exception ? station.inspection ?? saved?.inspection : undefined,
        exception: exception ? {
          ...exception,
          notes: includeInspection || localException ? exception.notes : undefined,
          resolution: includeInspection ? exception.resolution : undefined,
          photos: includeInspection ? exception.photos : undefined,
        } : undefined,
        schedule: includeSchedule ? station.schedule : undefined,
      };
    }),
  }));
  const journey = getRouteJourney(stops);
  return {
    ...route, stops, completedStops: journey.completedStops, handledStops: journey.handledStops,
    completedStations: journey.completedStations, exceptionStations: journey.exceptionStations,
    status: routeStatus(journey.completedStations, journey.stationCount, journey.exceptionStations),
  };
}

export function useAssignedRoute(routeId: string) {
  const { user } = useSession();
  const { visits } = useOffline();
  const { resource, reload } = useFieldResource(fieldRoutes.detail(routeId));
  const route = resource.status === 'ready' ? resource.data.route : undefined;
  const canRead = hasPermission(user, 'inspections:read');
  const canSeeSchedule = canRead || hasPermission(user, 'inspections:write');
  const withLocal = useMemo(
    () => route && applyLocalVisits(route, visits, canRead, canSeeSchedule),
    [route, visits, canRead, canSeeSchedule],
  );

  return { resource, reload, route: withLocal };
}

export function formatRouteDate(date: string) {
  return new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { dateStyle: 'long' });
}

export function visitHref(routeId: string, { stopId, stationId }: RouteVisitKey) {
  return {
    pathname: '/routes/[routeId]/stops/[stopId]/stations/[stationId]',
    params: { routeId, stopId, stationId },
  } as const;
}

export function groupAssignedRoutes(routes: readonly RouteSummary[], today = localDateKey()) {
  const current: RouteSummary[] = [];
  const earlier: RouteSummary[] = [];
  const upcoming: RouteSummary[] = [];
  const completed: RouteSummary[] = [];

  for (const route of routes) {
    if (route.scheduledDate === today) current.push(route);
    else if (route.status === 'complete' || route.status === 'complete_with_exceptions') completed.push(route);
    else if (route.scheduledDate < today) earlier.push(route);
    else upcoming.push(route);
  }

  const priority = { in_progress: 0, scheduled: 1, complete: 3, complete_with_exceptions: 2 };
  return [
    { title: 'Today', routes: current.sort((a, b) => priority[a.status] - priority[b.status]) },
    { title: 'Earlier unfinished', routes: earlier },
    { title: 'Upcoming', routes: upcoming.sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate)) },
    { title: 'Completed', routes: completed },
  ].filter((group) => group.routes.length > 0);
}
