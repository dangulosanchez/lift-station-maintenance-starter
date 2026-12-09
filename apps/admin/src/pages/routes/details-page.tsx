import { hasPermission, ROUTE_EXCEPTION_REASONS, STOP_STATUS_LABELS, type User } from "@pm/contracts";
import { getRouteJourney } from "@pm/core";
import { adminRoutes } from "@pm/services";
import { ArrowLeft, Check, ChevronRight, CircleAlert, Copy as CopyIcon, Navigation, Pencil, RefreshCw } from "lucide-react";
import { Link, useLocation, useParams } from "react-router";
import { Button, Notice } from "../../components/controls";
import { Icon } from "../../components/icon";
import { InspectionConditionBadge } from "../../components/inspection-condition-badge";
import { PageHeading } from "../../components/layout";
import { ResourceState } from "../../components/resource-state";
import { useResource } from "../../use-resource";
import { ActivityTime, displayDate, RouteProgress } from "./route-display";
import { useRouteUpdates } from "./use-route-updates";

export function RouteDetailsPage({ user }: { user: User }) {
  const { id } = useParams();
  const { state } = useLocation();
  const { resource, retry, refresh } = useResource(id ? adminRoutes.detail(id) : null);
  const route = resource.status === "ready" ? resource.data.route : undefined;
  const canReadInspections = hasPermission(user, "inspections:read");
  const journey = route && getRouteJourney(route.stops);
  const next = journey?.nextVisit;
  const previousSearch: unknown = state?.routeListSearch;
  const returnTo = { pathname: "/routes", search: typeof previousSearch === "string" && previousSearch.startsWith("?") ? previousSearch : "" };
  useRouteUpdates(refresh, id);

  return (
    <>
      <Link className="back-link" to={returnTo}><Icon glyph={ArrowLeft} size={16} />Back to routes</Link>
      <PageHeading title={route?.name ?? "Route"} actions={(
        <div className="route-stop-actions">
          <Button variant="secondary" icon={RefreshCw} onClick={refresh}>Refresh</Button>
          {route && hasPermission(user, "routes:manage") && (
            <>
              <Link className="button button--secondary" to={{ pathname: "/routes/new", search: "?copy=" + route.id }}>
                <Icon glyph={CopyIcon} size={16} />Copy route
              </Link>
              <Link className="button button--primary" to={"/routes/" + route.id + "/edit"}>
                <Icon glyph={Pencil} size={16} />Edit route
              </Link>
            </>
          )}
        </div>
      )} />
      <Notice>{typeof state?.notice === "string" && state.notice}</Notice>
      {resource.status === "loading" && <ResourceState loading="Loading route…" retry={retry} />}
      {resource.status === "failed" && <ResourceState error={resource.message} retry={retry} />}
      {route && journey && (
        <>
          <section className="panel route-summary" aria-label="Route assignment and progress">
            <dl className="record-facts">
              <div><dt>Scheduled date</dt><dd><time dateTime={route.scheduledDate}>{displayDate(route.scheduledDate)}</time></dd></div>
              <div><dt>Assigned technician</dt><dd>{route.assignedTo.name}</dd></div>
              {route.lastActivityAt && <div><dt>Last field activity</dt><dd><ActivityTime value={route.lastActivityAt} /></dd></div>}
            </dl>
            <RouteProgress route={route} announce />
          </section>
          {Boolean(route.exceptionStations) && (
            <Link className="button button--secondary" to={{ pathname: "/routes/follow-ups", search: "?route=" + route.id }}>
              <Icon glyph={CircleAlert} size={16} />Review route follow-ups
            </Link>
          )}
          {next && (
            <section className="panel route-next" aria-labelledby="route-next-heading">
              <div className="route-next-heading">
                <span className="route-next-icon"><Icon glyph={Navigation} size={18} /></span>
                <div>
                  <h2 id="route-next-heading">Next scheduled visit</h2>
                  <p className="record-meta">Stop {next.stopIndex + 1} of {route.stopCount} · Station {next.stationIndex + 1} of {next.stop.stations.length}</p>
                </div>
              </div>
              <div className="directory-identity">
                <p><Link to={"/stations/" + next.station.id} state={{ returnRouteId: route.id }}>{next.station.name}</Link></p>
                <p>{next.station.location}{next.station.stationCode && (" · Code " + next.station.stationCode)}</p>
              </div>
            </section>
          )}
          <section className="stack route-stops" aria-labelledby="route-stops-heading">
            <h2 id="route-stops-heading">Stops in order</h2>
            <ol className="route-stop-list" role="list">
              {route.stops.map((stop, index) => {
                const progress = journey.stopProgress[index];
                const nextAtStop = next?.stop.id === stop.id;
                return (
                  <li
                    className="route-stop-item"
                    data-status={progress.status}
                    data-next={nextAtStop || undefined}
                    key={stop.id}
                  >
                    <span className="route-stop-marker" aria-hidden="true">
                      {progress.status === "complete" ? <Icon glyph={Check} size={17} /> : index + 1}
                    </span>
                    <div className="panel route-stop-panel">
                      <div className="route-stop-heading">
                        <h3><span className="visually-hidden">Stop {index + 1}: </span>{stop.name}</h3>
                        <p className="record-meta">
                          <span className="route-stop-status">{STOP_STATUS_LABELS[progress.status]}</span>
                          {" · "}{progress.handled} of {progress.total} stations accounted for
                          {progress.exceptions > 0 && (" · " + progress.exceptions + " exceptions")}
                        </p>
                      </div>
                      <ul className="route-station-list" role="list">
                        {stop.stations.map((station) => (
                          <li key={station.id}>
                            <div className="inspection-heading">
                              <Link to={"/stations/" + station.id} state={{ returnRouteId: route.id }}
                                aria-label={station.stationCode ? station.name + ", Code " + station.stationCode : undefined}>{station.name}</Link>
                              <span className="route-station-status record-meta">
                                {station.completed ? <><Icon glyph={Check} size={15} /> PM saved</> :
                                  station.exception ? <><Icon glyph={CircleAlert} size={15} /> {station.exception.resolvedAt ? "Exception resolved" : "Return visit needed"}</> :
                                  nextAtStop && next.station.id === station.id ? "Up next" : "Pending"}
                              </span>
                            </div>
                            <p className="record-meta">{station.location}{station.stationCode && (" · Code " + station.stationCode)}</p>
                            {station.exception && (
                              <div className="route-exception-note">
                                <p>{ROUTE_EXCEPTION_REASONS[station.exception.reason]}</p>
                                {station.exception.notes && <p>{station.exception.notes}</p>}
                              </div>
                            )}
                            {canReadInspections && station.inspection && (
                              <div className="route-visit-link">
                                <InspectionConditionBadge condition={station.inspection.condition} />
                                <Link to={{ pathname: `/stations/${station.id}`, search: `?visit=${station.inspection.id}` }}
                                  state={{ returnRouteId: route.id }} aria-label={`View visit record for ${station.name}`}>
                                  View visit record <Icon glyph={ChevronRight} size={16} />
                                </Link>
                              </div>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        </>
      )}
    </>
  );
}
