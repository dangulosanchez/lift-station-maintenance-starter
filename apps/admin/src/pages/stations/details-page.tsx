import { hasPermission, maintenanceStatusLabel, MAINTENANCE_PERIODS, PERIODIC_MAINTENANCE, type User } from "@pm/contracts";
import { adminStations } from "@pm/services";
import { ArrowLeft, CalendarClock, CalendarDays, MapPin } from "lucide-react";
import { Link, useLocation, useParams } from "react-router";
import { Icon } from "../../components/icon";
import { PageHeading } from "../../components/layout";
import { ResourceState } from "../../components/resource-state";
import { useResource } from "../../use-resource";
import { StationHistory } from "./history/station-history";

const dueDate = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: "UTC" });

export function StationDetailsPage({ user }: { user: User }) {
  const { id } = useParams();
  const { state } = useLocation();
  const canReadHistory = hasPermission(user, "inspections:read");
  const { resource, retry } = useResource(id ? adminStations.detail(id) : null);
  const station = resource.status === "ready" ? resource.data.station : undefined;
  const schedule = station?.schedule;
  const previousSearch: unknown = state?.stationDirectorySearch;
  const routeId = typeof state?.returnRouteId === "string" ? state.returnRouteId : undefined;
  const returnTo = routeId ? `/routes/${encodeURIComponent(routeId)}` : {
    pathname: "/stations", search: typeof previousSearch === "string" && previousSearch.startsWith("?") ? previousSearch : "",
  };

  return (
    <>
      <Link className="back-link" to={returnTo}><Icon glyph={ArrowLeft} size={16} />{routeId ? "Back to route" : "All lift stations"}</Link>
      {!station && <PageHeading title="Lift station" />}
      {resource.status === "loading" && <ResourceState loading="Loading station…" retry={retry} />}
      {resource.status === "failed" && <ResourceState error={resource.message} retry={retry} />}
      {station && (
        <>
          <div className="station-masthead">
            <div className="station-identity">
              <PageHeading title={station.name} />
              <p className="station-address"><Icon glyph={MapPin} size={18} />{station.location}</p>
              {station.stationCode && <p className="station-identifier">Code {station.stationCode}</p>}
            </div>
            {schedule && (
              <dl className="station-schedule" aria-label="Maintenance schedule">
                {MAINTENANCE_PERIODS.map((period) => {
                  const cycle = schedule[period];
                  const isDue = cycle.status === "due";
                  return (
                    <div key={period} className="station-cycle" data-due={isDue}>
                      <dt><Icon glyph={isDue ? CalendarClock : CalendarDays} size={17} />{PERIODIC_MAINTENANCE[period].label}</dt>
                      <dd>{cycle.dueOn ? (
                        <><span>{isDue ? "Due since" : "Next due"}</span>
                          <time dateTime={cycle.dueOn}>{dueDate.format(new Date(`${cycle.dueOn}T00:00:00Z`))}</time>
                        </>
                      ) : maintenanceStatusLabel(cycle)}</dd>
                    </div>
                  );
                })}
              </dl>
            )}
          </div>
          {canReadHistory && <StationHistory stationId={station.id} key={station.id} />}
        </>
      )}
    </>
  );
}
