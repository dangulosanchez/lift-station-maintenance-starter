import { hasPermission, type MaintenanceRoute, type RouteAssignee, type Station, type User } from "@pm/contracts";
import { ROUTE_LIMITS } from "@pm/core";
import { adminRoutes } from "@pm/services";
import { useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { errorMessage } from "../../api";
import { Button, Notice, SelectField, TextField } from "../../components/controls";
import { StationPicker } from "./station-picker";
import { useApiMutation } from "../../use-api-mutation";

type StopDraft = { key: number; id?: string; name: string; stationIds: string[] };

export function RouteForm({ user, stations, assignees, initial, template, returnStation }: {
  user: User; stations: Station[]; assignees: RouteAssignee[]; initial?: MaintenanceRoute; template?: MaintenanceRoute; returnStation?: Station;
}) {
  const sendRouteMutation = useApiMutation();
  const navigate = useNavigate();
  const [stops, setStops] = useState<StopDraft[]>(() => {
    const copiedStops = (initial ?? template)?.stops;
    return copiedStops
      ? copiedStops.map((stop, key) => ({ key, id: initial ? stop.id : undefined, name: stop.name, stationIds: stop.stations.map(({ id }) => id) }))
      : [{ key: 0, name: returnStation?.name ?? "", stationIds: returnStation ? [returnStation.id] : [] }];
  });
  const nextKey = useRef(stops.length);
  const locked = Boolean(initial?.assignmentLocked);
  const lockedStops = new Set(initial?.lockedStopIds ?? []);
  const sourceRoute = initial ?? template;
  const back = sourceRoute ? "/routes/" + sourceRoute.id : hasPermission(user, "routes:read") ? "/routes" : "/";
  const defaultAssignee = initial?.assignedTo.id ?? assignees.find(({ id }) => id === template?.assignedTo.id)?.id ?? "";
  const [submitting, setSubmitting] = useState(false);
  const [problem, setProblem] = useState("");
  const [update, setUpdate] = useState("");
  const visits = stops.reduce((count, stop) => count + stop.stationIds.length, 0);

  function editStop(key: number, change: Partial<Omit<StopDraft, "key">>) {
    setStops((current) => current.map((stop) => stop.key === key ? { ...stop, ...change } : stop));
  }

  function canMove(index: number, target: number) {
    if (!stops[target] || !stops[index]) return false;
    return ![stops[index], stops[target]].some(({ id }) => id && lockedStops.has(id));
  }

  function moveStop(index: number, offset: number) {
    const target = index + offset;
    if (!canMove(index, target)) return;
    setStops((current) => {
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
    setUpdate("Stop moved to position " + (target + 1) + ".");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const empty = stops.findIndex((stop) => !stop.name.trim() || !stop.stationIds.length);
    if (empty >= 0) {
      setProblem("Enter a name and select at least one station for stop " + (empty + 1) + ".");
      return;
    }

    const inputs = new FormData(event.currentTarget);
    setSubmitting(true);
    setProblem("");
    try {
      const assignment = {
        name: String(inputs.get("name") ?? "").trim(),
        scheduledDate: String(inputs.get("scheduledDate") ?? initial?.scheduledDate ?? ""),
        assignedTo: String(inputs.get("assignedTo") ?? initial?.assignedTo.id ?? ""),
        stops: stops.map(({ id, name, stationIds }) => ({ id, name: name.trim(), stationIds })),
      };
      const endpoint = initial
        ? adminRoutes.update(initial.id, { ...assignment, revision: initial.revision })
        : adminRoutes.create(assignment);
      const { route } = await sendRouteMutation(endpoint);
      navigate(hasPermission(user, "routes:read") ? "/routes/" + route.id : "/", {
        replace: true, state: { notice: initial ? "Route changes saved." : "Route created and assigned." },
      });
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="panel form-panel route-form" onSubmit={submit} aria-busy={submitting}>
      <Notice kind="error">{problem}</Notice>
      <fieldset className="form-section" disabled={submitting}>
        <legend>Assignment</legend>
        <TextField name="name" label="Route name" required maxLength={120}
          defaultValue={sourceRoute?.name ?? (returnStation ? ("Return visit · " + returnStation.name).slice(0, 120) : "")} />
        <TextField name="scheduledDate" label="Scheduled date" type="date" required defaultValue={initial?.scheduledDate} disabled={locked} />
        <SelectField name="assignedTo" label="Assigned technician" required defaultValue={defaultAssignee} disabled={locked}
          hint={initial && !locked ? "Confirm the current technician has synced any saved visits before reassigning." : undefined}>
          <option value="" disabled>Select a technician</option>
          {initial && !assignees.some(({ id }) => id === initial.assignedTo.id) &&
            <option value={initial.assignedTo.id} disabled={!locked}>{initial.assignedTo.name}</option>}
          {assignees.map((assignee) => <option key={assignee.id} value={assignee.id}>{assignee.name}</option>)}
        </SelectField>
      </fieldset>
      <fieldset className="form-section" disabled={submitting}>
        <legend>Ordered stops</legend>
        <p className="record-meta">{locked
          ? "Work has started. You can rename stops and reorder stops that haven’t started. The assignment, date, and station membership are fixed."
          : "Use one stop for stations the technician visits together."}</p>
        <p className="visually-hidden" role="status">{update}</p>
        {stops.map((stop, index) => (
          <fieldset className="route-stop-editor" key={stop.key}>
            <legend>Stop {index + 1}</legend>
            <TextField label="Stop name" value={stop.name} required maxLength={120}
              onChange={(event) => editStop(stop.key, { name: event.currentTarget.value })} />
            {locked ? (
              <ul className="route-readonly-stations">
                {stop.stationIds.map((id) => (
                  <li key={id}>{initial?.stops.find((item) => item.id === stop.id)?.stations.find((station) => station.id === id)?.name ?? id}</li>
                ))}
              </ul>
            ) : <StationPicker stations={stations} selected={stop.stationIds}
              onSelect={(stationIds) => editStop(stop.key, { stationIds })}
              limitReached={stop.stationIds.length >= ROUTE_LIMITS.stationsPerStop || visits >= ROUTE_LIMITS.stationVisits} />}
            {stops.length > 1 && (
              <div className="route-stop-actions">
                <Button variant="secondary" aria-label={"Move up stop " + (index + 1)} disabled={!canMove(index, index - 1)} onClick={() => moveStop(index, -1)}>Move up</Button>
                <Button variant="secondary" aria-label={"Move down stop " + (index + 1)} disabled={!canMove(index, index + 1)} onClick={() => moveStop(index, 1)}>Move down</Button>
                {!locked && <Button variant="secondary" aria-label={"Remove stop " + (index + 1)}
                  onClick={() => setStops((current) => current.filter(({ key }) => key !== stop.key))}>Remove stop</Button>}
              </div>
            )}
          </fieldset>
        ))}
        {!locked && <Button variant="secondary" className="fit-content" disabled={stops.length >= ROUTE_LIMITS.stops}
          onClick={() => {
            const key = nextKey.current++;
            setStops((current) => [...current, { key, name: "", stationIds: [] }]);
          }}>Add another stop</Button>}
      </fieldset>
      <div className="form-actions">
        <Button type="submit" disabled={submitting}>{submitting ? "Saving…" : initial ? "Save changes" : "Create route"}</Button>
        <Link to={back}>Cancel</Link>
      </div>
    </form>
  );
}
