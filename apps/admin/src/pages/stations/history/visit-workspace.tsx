import { adminStations } from "@pm/services";
import { ArrowLeft, CalendarDays, ChevronLeft, ChevronRight, ClipboardList } from "lucide-react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "../../../components/controls";
import { Icon } from "../../../components/icon";
import { InspectionConditionBadge } from "../../../components/inspection-condition-badge";
import { ResourceState } from "../../../components/resource-state";
import { useResource } from "../../../use-resource";
import { InspectionRecord } from "./inspection-record";
import { inspectionService, visitDay } from "./visit-format";

export function VisitWorkspace({ stationId, filters, filterForm, selectedId, onSelect }: {
  stationId: string;
  filters: string;
  filterForm: ReactNode;
  selectedId: string | null;
  onSelect: (id?: string) => void;
}) {
  const [pages, setPages] = useState<string[]>([]);
  const focusNext = useRef<"list" | "detail">(undefined);
  const listHeading = useRef<HTMLHeadingElement>(null);
  const detail = useRef<HTMLElement>(null);
  const query = new URLSearchParams(filters);
  const cursor = pages.at(-1);
  if (cursor) query.set("before", cursor);
  const { resource, retry } = useResource(adminStations.history(stationId, query));
  const visits = resource.status === "ready" ? resource.data.inspections : [];
  const nextCursor = resource.status === "ready" ? resource.data.nextCursor : null;
  const listVisit = selectedId ? visits.find(({ id }) => id === selectedId) : visits[0];
  const detailRequest = selectedId && !listVisit && resource.status !== "loading"
    ? adminStations.inspection(stationId, selectedId)
    : null;
  const selectedVisit = useResource(detailRequest);
  const inspection = listVisit ?? (selectedVisit.resource.status === "ready" ? selectedVisit.resource.data.inspection : undefined);
  const currentId = selectedId ?? inspection?.id;

  useLayoutEffect(() => {
    if (focusNext.current === "list") listHeading.current?.focus();
    if (focusNext.current === "detail") detail.current?.focus();
    focusNext.current = undefined;
  }, [selectedId, pages]);

  function openVisit(id: string) {
    if (selectedId === id) detail.current?.focus();
    else {
      focusNext.current = "detail";
      onSelect(id);
    }
  }

  function backToVisits() {
    focusNext.current = "list";
    onSelect();
  }

  function changePage(next: string[]) {
    focusNext.current = "list";
    setPages(next);
    if (selectedId) onSelect();
  }

  return (
    <div className="history-layout" data-visit-open={Boolean(selectedId)}>
      <div className="history-filter-panel">{filterForm}</div>
      <section className="history-list" aria-labelledby="visit-list-heading">
        <header className="history-list-header">
          <h3 id="visit-list-heading" ref={listHeading} tabIndex={-1}><Icon glyph={ClipboardList} size={17} /> Visits</h3>
          <p>Newest first</p>
        </header>
        {resource.status === "loading" && <ResourceState loading="Loading visits…" retry={retry} />}
        {resource.status === "failed" && <ResourceState error={resource.message} retry={retry} />}
        {resource.status === "ready" && (visits.length ? (
          <ol className="history-visits" role="list">
            {visits.map((visit) => (
              <li key={visit.id}>
                <button type="button" className="history-visit" aria-current={currentId === visit.id ? "true" : undefined}
                  aria-controls="selected-visit" onClick={() => openVisit(visit.id)}>
                  <span className="history-visit-main">
                    <time dateTime={visit.completedAt}>{visitDay.format(new Date(visit.completedAt))}</time>
                    <InspectionConditionBadge condition={visit.condition} />
                    <span className="history-visit-service">{inspectionService(visit)}</span>
                    <span className="history-visit-technician">{visit.completedBy}</span>
                  </span>
                  <Icon glyph={ChevronRight} size={17} />
                </button>
              </li>
            ))}
          </ol>
        ) : (
          <div className="history-list-state" role="status">
            <p>{filters ? "No visits match your filters." : "No maintenance visits recorded."}</p>
          </div>
        ))}
        {(pages.length > 0 || nextCursor) && (
          <nav className="history-pages" aria-label="Maintenance history pages">
            <Button variant="secondary" icon={ChevronLeft} disabled={!pages.length || resource.status === "loading"}
              onClick={() => changePage(pages.slice(0, -1))}>Newer</Button>
            <Button variant="secondary" disabled={!nextCursor}
              onClick={() => { if (nextCursor) changePage([...pages, nextCursor]); }}>Older <Icon glyph={ChevronRight} size={16} /></Button>
          </nav>
        )}
      </section>
      <section className="history-detail" id="selected-visit" aria-label="Selected visit" ref={detail} tabIndex={-1}>
        {selectedId && (
          <Button className="history-back" variant="secondary" icon={ArrowLeft} onClick={backToVisits}>Back to visits</Button>
        )}
        {inspection ? <InspectionRecord key={inspection.id} inspection={inspection} /> : (
          <div className="history-detail-state">
            {detailRequest && selectedVisit.resource.status === "failed" ? (
              <ResourceState error={selectedVisit.resource.message} retry={selectedVisit.retry} />
            ) : detailRequest || resource.status === "loading" ? (
              <p role="status">Loading visit details…</p>
            ) : (
              <><Icon glyph={CalendarDays} size={24} /><p>Visit details will appear here.</p></>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
