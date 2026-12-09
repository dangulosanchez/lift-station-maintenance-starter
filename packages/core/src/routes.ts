import type { RouteStation, RouteStatus, RouteStop, RouteVisitKey, StopStatus } from '@pm/contracts';

export const ROUTE_LIMITS = { stops: 50, stationsPerStop: 30, stationVisits: 300 } as const;

interface NextRouteVisit {
  stop: RouteStop;
  station: RouteStation;
  stopIndex: number;
  stationIndex: number;
}

export function routeStatus(completedStations: number, stationCount: number, exceptionStations = 0): RouteStatus {
  const handled = completedStations + exceptionStations;
  if (handled === 0) return 'scheduled';
  if (handled < stationCount) return 'in_progress';
  return exceptionStations > 0 ? 'complete_with_exceptions' : 'complete';
}

export function getRouteJourney(stops: readonly RouteStop[], recordedVisit?: RouteVisitKey) {
  let nextVisit: NextRouteVisit | undefined;
  let completedStops = 0;
  let completedStations = 0;
  let exceptionStations = 0;
  let handledStops = 0;
  let stationCount = 0;

  const stopProgress = stops.map((stop, stopIndex) => {
    let completed = 0;
    let exceptions = 0;
    for (const [stationIndex, station] of stop.stations.entries()) {
      if (station.completed || (recordedVisit?.stopId === stop.id && recordedVisit.stationId === station.id)) {
        completed++;
      } else if (station.exception) {
        exceptions++;
      } else {
        nextVisit ??= { stop, station, stopIndex, stationIndex };
      }
    }

    const total = stop.stations.length;
    const handled = completed + exceptions;
    const routeState = routeStatus(completed, total, exceptions);
    const status: StopStatus = routeState === 'scheduled' ? 'pending' : routeState;
    if (status === 'complete') completedStops++;
    if (handled === total && total > 0) handledStops++;
    completedStations += completed;
    exceptionStations += exceptions;
    stationCount += total;
    return { completed, exceptions, handled, total, status };
  });

  return { nextVisit, stopProgress, completedStops, handledStops, completedStations, exceptionStations, stationCount };
}

export function localDateKey(date = new Date()): string {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, '0')).join('-');
}
