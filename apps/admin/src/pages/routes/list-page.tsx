import { hasPermission, ROUTE_STATUS_LABELS, type User } from "@pm/contracts";
import { localDateKey } from "@pm/core";
import { adminRoutes } from "@pm/services";
import { CircleAlert, Plus, RefreshCw } from "lucide-react";
import { Link, useLocation, useSearchParams } from "react-router";
import { Button, Notice, SelectField, TextField } from "../../components/controls";
import { DirectorySearch, matchesDirectoryQuery } from "../../components/directory";
import { Icon } from "../../components/icon";
import { PageHeading } from "../../components/layout";
import { ResourceState } from "../../components/resource-state";
import { useResource } from "../../use-resource";
import { ActivityTime, displayDate, RouteProgress } from "./route-display";
import { useRouteUpdates } from "./use-route-updates";

const routePriority = { in_progress: 0, scheduled: 1, complete: 3, complete_with_exceptions: 2 };

export function RoutesPage({ user }: { user: User }) {
  const { resource, retry, refresh } = useResource(adminRoutes.list);
  const { state, search } = useLocation();
  const [filters, setFilters] = useSearchParams();
  const query = filters.get("q") ?? "";
  const requestedRange = filters.get("dates");
  const dateRange = requestedRange === "upcoming" || requestedRange === "day" || requestedRange === "all"
    ? requestedRange
    : "today";
  const today = localDateKey();
  const chosenDay = filters.get("day") || today;
  useRouteUpdates(refresh);

  const routes = resource.status === "ready" ? resource.data.routes : [];
  const dailyRoutes = routes.filter((route) => {
    if (dateRange === "all") return true;
    if (dateRange === "upcoming") return route.scheduledDate > today;
    return route.scheduledDate === (dateRange === "day" ? chosenDay : today);
  });
  const matches = dailyRoutes.filter((route) => matchesDirectoryQuery(
    query, route.name, route.assignedTo.name, route.scheduledDate, displayDate(route.scheduledDate), ROUTE_STATUS_LABELS[route.status],
  )).sort((a, b) => {
    if (dateRange === "upcoming") return a.scheduledDate.localeCompare(b.scheduledDate);
    if (dateRange === "all" && a.scheduledDate !== b.scheduledDate) return b.scheduledDate.localeCompare(a.scheduledDate);
    return routePriority[a.status] - routePriority[b.status];
  });

  function updateFilter(key: string, value: string) {
    const next = new URLSearchParams(filters);
    if (value) next.set(key, value);
    else next.delete(key);
    setFilters(next, { replace: true });
  }

  return (
    <>
      <PageHeading
        title="Routes"
        description="View assignments, stop order, and inspection progress."
        actions={
          <div className="route-stop-actions">
            <Button variant="secondary" icon={RefreshCw} onClick={refresh}>Refresh</Button>
            <Link className="button button--secondary" to="/routes/follow-ups"><Icon glyph={CircleAlert} size={16} />Follow-ups</Link>
            {hasPermission(user, "routes:manage") && (
              <Link className="button button--primary" to="/routes/new"><Icon glyph={Plus} size={16} />Create route</Link>
            )}
          </div>
        }
      />
      <Notice>{typeof state?.notice === "string" && state.notice}</Notice>
      {resource.status === "loading" && <ResourceState loading="Loading routes…" retry={retry} />}
      {resource.status === "failed" && <ResourceState error={resource.message} retry={retry} />}
      {resource.status === "ready" && (
        <div className="directory">
          <div className="route-date-filters">
            <SelectField label="Route dates" value={dateRange} onChange={(event) => updateFilter("dates", event.currentTarget.value)}>
              <option value="today">Today</option>
              <option value="upcoming">Upcoming</option>
              <option value="day">Specific day</option>
              <option value="all">All dates</option>
            </SelectField>
            {dateRange === "day" && <TextField label="Scheduled date" type="date" value={chosenDay}
              onChange={(event) => updateFilter("day", event.currentTarget.value)} />}
          </div>
          {dailyRoutes.length > 0 && (
            <DirectorySearch label="Search routes" hint="Route, technician, date, or status" value={query}
              onChange={(value) => updateFilter("q", value)} count={matches.length} total={dailyRoutes.length} noun="route" />
          )}
          {matches.length ? (
            <ul className="directory-list" role="list" aria-label="Routes">
              {matches.map((route) => (
                <li key={route.id} className="directory-row route-row">
                  <div className="directory-identity">
                    <h2><Link to={"/routes/" + route.id} state={{ routeListSearch: search }}>{route.name}</Link></h2>
                    <p><time dateTime={route.scheduledDate}>{displayDate(route.scheduledDate)}</time> · {route.assignedTo.name}</p>
                    {route.lastActivityAt && <p>Last field activity <ActivityTime value={route.lastActivityAt} /></p>}
                  </div>
                  <RouteProgress route={route} />
                </li>
              ))}
            </ul>
          ) : <p className="panel directory-empty">{dailyRoutes.length
            ? "No routes match this search."
            : "No routes are scheduled in this date range."}</p>}
        </div>
      )}
    </>
  );
}
