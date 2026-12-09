import { SERVICE_TYPE_LABELS, type Inspection } from "@pm/contracts";

export const visitDay = new Intl.DateTimeFormat(undefined, {
  year: "numeric", month: "short", day: "numeric", timeZone: "America/New_York",
});
export const visitTime = new Intl.DateTimeFormat(undefined, {
  hour: "numeric", minute: "2-digit", timeZoneName: "short", timeZone: "America/New_York",
});
export function inspectionService(inspection: Inspection) {
  return inspection.maintenance ? SERVICE_TYPE_LABELS[inspection.maintenance.serviceType] : "General inspection";
}
