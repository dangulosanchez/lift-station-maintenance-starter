import { CHECKLIST_ITEMS, CHECK_RESULT_LABELS, type ChecklistItem, type Inspection } from "@pm/contracts";
import { CalendarDays, ChevronDown, CircleAlert, UserRound } from "lucide-react";
import { useId } from "react";
import { Icon } from "../../../components/icon";
import { InspectionConditionBadge } from "../../../components/inspection-condition-badge";
import { VisitPhotos } from "../../../components/visit-photos";
import { inspectionService, visitDay, visitTime } from "./visit-format";
import { VisitMeasurements } from "./visit-measurements";

const checkGroups = [
  ["routine", "Monthly checklist"],
  ["biannual", "Biannual checklist"],
  ["annual", "Annual checklist"],
] as const;

export function InspectionRecord({ inspection }: { inspection: Inspection }) {
  const titleId = useId();
  const maintenance = inspection.maintenance;
  const date = new Date(inspection.completedAt);
  const checklists = checkGroups.map(([group, label]) => ({
    group,
    label,
    checks: (Object.keys(CHECKLIST_ITEMS) as ChecklistItem[]).flatMap((id) => {
      const result = maintenance?.checklist[id];
      return result && CHECKLIST_ITEMS[id].group === group ? [{ id, text: CHECKLIST_ITEMS[id].label, result }] : [];
    }),
  })).filter(({ checks }) => checks.length > 0);
  const attention = checklists.flatMap(({ checks }) => checks.filter(({ result }) => result === "needs_attention"));
  const hasMeasurements = Boolean(maintenance && (maintenance.pumpReadings.length || maintenance.equipment || maintenance.legacyMeasurements?.length));

  return (
    <article className="visit-record" aria-labelledby={titleId}>
      <header className="visit-record-header">
        <div className="visit-record-title">
          <h3 id={titleId}>{inspectionService(inspection)}</h3>
          <InspectionConditionBadge condition={inspection.condition} />
        </div>
        <div className="visit-record-meta">
          <span><Icon glyph={CalendarDays} size={16} />
            <time dateTime={inspection.completedAt}>{visitDay.format(date)} · {visitTime.format(date)}</time>
          </span>
          <span><Icon glyph={UserRound} size={16} />{inspection.completedBy}</span>
        </div>
      </header>

      {inspection.notes.trim() && (
        <section className="visit-section">
          <h4>Technician notes</h4>
          <p className="visit-notes">{inspection.notes}</p>
        </section>
      )}

      {attention.length > 0 && (
        <section className="visit-section visit-attention">
          <h4><Icon glyph={CircleAlert} size={18} /> Checks needing attention</h4>
          <ul>{attention.map(({ id, text }) => <li key={id}>{text}</li>)}</ul>
        </section>
      )}

      {inspection.photos && inspection.photos.length > 0 && <VisitPhotos inspection={inspection} />}

      {checklists.length > 0 && (
        <section className="visit-section">
          <h4>Work recorded</h4>
          <div className="visit-checklists">
            {checklists.map(({ group, label, checks }) => (
              <details key={group} className="visit-checklist">
                <summary>
                  <span>
                    <span className="visit-checklist-name">{label}</span>{" "}
                    <span className="visit-checklist-count">{checks.length} {checks.length === 1 ? "result" : "results"}</span>
                  </span>
                  <Icon glyph={ChevronDown} size={17} />
                </summary>
                <dl>
                  {checks.map(({ id, text, result }) => (
                    <div key={id}><dt>{text}</dt><dd className={`check-result check-result--${result}`}>{CHECK_RESULT_LABELS[result]}</dd></div>
                  ))}
                </dl>
              </details>
            ))}
          </div>
        </section>
      )}

      {maintenance && hasMeasurements && <VisitMeasurements maintenance={maintenance} />}

      {!inspection.notes.trim() && !checklists.length && !hasMeasurements && !inspection.photos?.length && (
        <p className="visit-empty-detail">There are no notes, checklists, readings, or photos for this visit.</p>
      )}
    </article>
  );
}
