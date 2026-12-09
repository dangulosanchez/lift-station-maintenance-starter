import { hasPermission, ROUTE_EXCEPTION_REASONS, type RouteFollowUp, type User } from "@pm/contracts";
import { adminRoutes } from "@pm/services";
import { ArrowLeft, CalendarPlus, Check, CircleAlert } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { errorMessage } from "../api";
import { Button, Notice, SelectField, TextField } from "../components/controls";
import { matchesDirectoryQuery } from "../components/directory";
import { Icon } from "../components/icon";
import { VisitPhotos } from "../components/visit-photos";
import { PageHeading } from "../components/layout";
import { ResourceState } from "../components/resource-state";
import { useResource } from "../use-resource";
import { useApiMutation } from "../use-api-mutation";
import { useRouteUpdates } from "./routes/use-route-updates";

const date = new Intl.DateTimeFormat(undefined, {
  timeZone: "America/New_York", dateStyle: "medium", timeStyle: "short",
});

export function FollowUpsPage({ user }: { user: User }) {
  const [params, setParams] = useSearchParams();
  const status = params.get("status") === "resolved" ? "resolved" : "open";
  const routeId = params.get("route");
  const query = params.get("q") ?? "";
  const { resource, refresh, retry } = useResource(adminRoutes.followUps(status));
  const [notice, setNotice] = useState("");
  const resultsHeading = useRef<HTMLHeadingElement>(null);
  useRouteUpdates(refresh, routeId ?? undefined);
  const items = resource.status === "ready" ? resource.data.followUps : [];
  const filtered = items.filter((item) => (!routeId || item.routeId === routeId) && matchesDirectoryQuery(
    query, item.station.name, item.station.location, item.station.stationCode ?? "", item.routeName,
    ROUTE_EXCEPTION_REASONS[item.reason], item.reportedBy, item.notes ?? "",
  ));

  function setFilter(name: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    setParams(next, { replace: true });
  }

  return (
    <>
      <Link className="back-link" to={routeId ? "/routes/" + routeId : "/routes"}>
        <Icon glyph={ArrowLeft} size={16} />{routeId ? "Back to route" : "Back to routes"}
      </Link>
      <PageHeading title="Visit follow-ups" description="Review stations that could not be serviced and record how each exception was handled." />
      <Notice>{notice}</Notice>
      <div className="route-stop-actions follow-up-filters">
        <SelectField label="Follow-up status" value={status} onChange={(event) => setFilter("status", event.currentTarget.value)}>
          <option value="open">Open</option><option value="resolved">Resolved</option>
        </SelectField>
        <TextField label="Search follow-ups" type="search" value={query} placeholder="Station, route, reason, or technician"
          onChange={(event) => setFilter("q", event.currentTarget.value)} />
        {routeId && <Button variant="secondary" onClick={() => setFilter("route", "")}>Show all routes</Button>}
      </div>
      <h2 className="follow-up-results-heading" ref={resultsHeading} tabIndex={-1}>{status === "open" ? "Open follow-ups" : "Resolved follow-ups"}</h2>
      {resource.status === "loading" && <ResourceState loading="Loading follow-ups…" retry={retry} />}
      {resource.status === "failed" && <ResourceState error={resource.message} retry={retry} />}
      {resource.status === "ready" && (
        filtered.length ? <ol className="follow-up-list" role="list" aria-label={status === "open" ? "Open visit follow-ups" : "Resolved visit follow-ups"}>
          {filtered.map((item) => <FollowUpCard key={item.id} item={item} canManage={hasPermission(user, "routes:manage")}
            onResolved={() => {
              setNotice("Follow-up resolved for " + item.station.name + ".");
              resultsHeading.current?.focus();
              refresh();
            }} />)}
        </ol> : <p className="panel directory-empty">{query ? "No follow-ups match this search." : "No " + status + " follow-ups" + (routeId ? " for this route." : ".")}</p>
      )}
    </>
  );
}

function FollowUpCard({ item, canManage, onResolved }: { item: RouteFollowUp; canManage: boolean; onResolved: () => void }) {
  const sendRouteMutation = useApiMutation();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  async function resolve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setProblem("");
    try {
      const resolution = data.get("resolution");
      await sendRouteMutation(adminRoutes.resolveFollowUp(item.id, typeof resolution === "string" ? resolution : null));
      onResolved();
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="panel follow-up-card">
      <header className="route-stop-heading">
        <h2><Link to={"/stations/" + item.station.id}>{item.station.name}</Link></h2>
        <span className={"route-progress-state " + (item.resolvedAt ? "route-state--complete" : "route-state--complete_with_exceptions")}>
          <Icon glyph={item.resolvedAt ? Check : CircleAlert} size={16} />{item.resolvedAt ? "Resolved" : ROUTE_EXCEPTION_REASONS[item.reason]}
        </span>
      </header>
      <p className="record-meta">{item.station.location}{item.station.stationCode ? " · Code " + item.station.stationCode : ""}</p>
      <p><Link to={"/routes/" + item.routeId}>{item.routeName}</Link> · Reported by {item.reportedBy} ·{" "}
        <time dateTime={item.reportedAt}>{date.format(new Date(item.reportedAt))}</time></p>
      {item.notes && <p className="route-exception-note">{item.notes}</p>}
      {Boolean(item.photos?.length) && <VisitPhotos heading="h3" inspection={{ id: item.id, stationId: item.station.id, photos: item.photos }} />}
      {item.resolvedAt ? (
        <p>Resolved by {item.resolvedBy} · <time dateTime={item.resolvedAt}>{date.format(new Date(item.resolvedAt))}</time>
          {item.resolution ? " · " + item.resolution : ""}</p>
      ) : canManage && (
        <div className="follow-up-actions">
          <Link className="button button--secondary" to={{ pathname: "/routes/new", search: "?station=" + item.station.id }}>
            <Icon glyph={CalendarPlus} size={16} />Schedule return visit
          </Link>
          <details className="permission-details">
            <summary>Record resolution</summary>
            <form onSubmit={(event) => void resolve(event)} aria-busy={busy}>
              <Notice kind="error">{problem}</Notice>
              <TextField name="resolution" label="Resolution note" required maxLength={4000} disabled={busy} />
              <Button type="submit" className="fit-content" disabled={busy}>{busy ? "Saving…" : "Mark resolved"}</Button>
            </form>
          </details>
        </div>
      )}
    </li>
  );
}
