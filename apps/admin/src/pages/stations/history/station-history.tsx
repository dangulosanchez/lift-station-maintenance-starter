import { useRef, type FormEvent } from "react";
import { useSearchParams } from "react-router";
import { HistoryFilters } from "./history-filters";
import { VisitWorkspace } from "./visit-workspace";
import "./station-history.css";

const filterNames = ["q", "service", "condition"] as const;

export function StationHistory({ stationId }: { stationId: string }) {
  const [params, setParams] = useSearchParams();
  const heading = useRef<HTMLHeadingElement>(null);
  const filters = new URLSearchParams();
  for (const name of filterNames) {
    const value = params.get(name);
    if (value) filters.set(name, value);
  }
  const filterKey = filters.toString();

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const values = new URLSearchParams(params);
    values.delete("visit");
    for (const name of filterNames) {
      const value = String(data.get(name) ?? "").trim();
      if (value) values.set(name, value);
      else values.delete(name);
    }
    setParams(values, { preventScrollReset: true });
    heading.current?.focus();
  }

  function clearFilters() {
    const values = new URLSearchParams(params);
    for (const name of filterNames) values.delete(name);
    values.delete("visit");
    setParams(values, { preventScrollReset: true });
    heading.current?.focus();
  }

  function changeSelection(id?: string) {
    const next = new URLSearchParams(params);
    if (id) next.set("visit", id);
    else next.delete("visit");
    setParams(next, { preventScrollReset: true });
  }

  return (
    <section className="station-history" aria-labelledby="inspection-heading">
      <h2 id="inspection-heading" ref={heading} tabIndex={-1}>Maintenance history</h2>
      <VisitWorkspace key={filterKey} stationId={stationId} filters={filterKey}
        selectedId={params.get("visit")} onSelect={changeSelection}
        filterForm={<HistoryFilters values={filters} onSubmit={applyFilters} onClear={clearFilters} />} />
    </section>
  );
}
