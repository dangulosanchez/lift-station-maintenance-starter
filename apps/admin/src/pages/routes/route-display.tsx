import { ROUTE_STATUS_LABELS, type RouteSummary } from "@pm/contracts";
import { CircleAlert, CircleCheck, CircleDashed, Clock3 } from "lucide-react";
import { Icon } from "../../components/icon";

const scheduledDateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "long", timeZone: "UTC" });
const activityDateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const routeStatusIcons = { scheduled: CircleDashed, in_progress: Clock3, complete: CircleCheck, complete_with_exceptions: CircleAlert };

export function displayDate(value: string) {
  return scheduledDateFormat.format(new Date(value + "T00:00:00Z"));
}

export function ActivityTime({ value }: { value: string }) {
  return <time dateTime={value}>{activityDateFormat.format(new Date(value))}</time>;
}

export function RouteProgress({ route, announce = false }: { route: RouteSummary; announce?: boolean }) {
  const exceptions = route.exceptionStations ?? 0;
  const handled = route.completedStations + exceptions;
  const stations = handled + ' of ' + route.stationCount + ' stations accounted for. ' + route.completedStations +
    ' PM visits saved' + (exceptions ? ', ' + exceptions + ' exceptions.' : '.');
  return (
    <div className="route-progress">
      <p className={`route-progress-state route-state--${route.status}`}>
        <Icon glyph={routeStatusIcons[route.status]} size={16} />{ROUTE_STATUS_LABELS[route.status]}
      </p>
      <progress max={Math.max(1, route.stationCount)} value={handled}
        aria-label="Station progress" aria-valuetext={stations} />
      <div aria-live={announce ? "polite" : undefined} aria-atomic={announce || undefined}>
        <dl className="route-progress-counts">
          <div><dt>{exceptions ? "Stops accounted for" : "Stops complete"}</dt><dd>{route.handledStops ?? route.completedStops} of {route.stopCount}</dd></div>
          <div><dt>PM visits saved</dt><dd>{route.completedStations} of {route.stationCount}</dd></div>
          {exceptions > 0 && <div><dt>Exceptions</dt><dd>{exceptions}</dd></div>}
        </dl>
      </div>
    </div>
  );
}
