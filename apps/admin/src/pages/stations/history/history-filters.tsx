import { INSPECTION_CONDITION_LABELS, SERVICE_TYPE_LABELS } from "@pm/contracts";
import { Search } from "lucide-react";
import type { FormEvent } from "react";
import { Button, SelectField, TextField } from "../../../components/controls";

export function HistoryFilters({ values, onSubmit, onClear }: {
  values: URLSearchParams;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onClear: () => void;
}) {
  return (
    <form className="history-filters" role="search" aria-label="Search maintenance history" onSubmit={onSubmit}>
      <TextField label="Search visits" name="q" type="search" autoComplete="off" maxLength={120}
        placeholder="Technician or notes" defaultValue={values.get("q") ?? ""} />
      <SelectField label="Service" name="service" defaultValue={values.get("service") ?? ""}>
        <option value="">All services</option>
        <option value="general">General inspection</option>
        {Object.entries(SERVICE_TYPE_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </SelectField>
      <SelectField label="Condition" name="condition" defaultValue={values.get("condition") ?? ""}>
        <option value="">All conditions</option>
        {Object.entries(INSPECTION_CONDITION_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </SelectField>
      <div className="history-filter-actions">
        <Button type="submit" icon={Search}>Search</Button>
        {values.size > 0 && <Button variant="secondary" onClick={onClear}>Clear</Button>}
      </div>
    </form>
  );
}
