import {
  CHECKLIST_ITEMS, PERIODIC_MAINTENANCE, type ChecklistItem, type CheckResult, type MaintenancePeriod,
  type MaintenanceSchedule, type PeriodicMaintenance,
} from '@pm/contracts';

export const PERIODIC_CHECKLIST_ITEMS: readonly ChecklistItem[] = (Object.keys(CHECKLIST_ITEMS) as ChecklistItem[]).filter((id) => CHECKLIST_ITEMS[id].group !== 'routine');
const serviceDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
});

export interface MaintenanceCheckRecord {
  completedOn: string;
  result: CheckResult;
}

export function maintenanceDate(date = new Date()) {
  const parts = serviceDate.formatToParts(date);
  return ['year', 'month', 'day'].map((name) => parts.find(({ type }) => type === name)?.value).join('-');
}

function addMonths(date: string, months: number) {
  const [year, month, day] = date.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + months, Math.min(day, lastDay))).toISOString().slice(0, 10);
}

export function maintenanceSchedule(records: Partial<Record<ChecklistItem, MaintenanceCheckRecord>>, asOf: string): MaintenanceSchedule {
  function forPeriod(period: MaintenancePeriod): PeriodicMaintenance {
    const checks = PERIODIC_CHECKLIST_ITEMS.filter((id) => CHECKLIST_ITEMS[id].group === period).map((id) => records[id]);
    if (checks.every((check) => check?.result === 'not_applicable')) return { status: 'not_applicable' };

    const months = PERIODIC_MAINTENANCE[period].months;
    const dueOn = checks.flatMap((check) => {
      if (!check || check.result === 'not_applicable') return [];
      return [check.result === 'completed' ? addMonths(check.completedOn, months) : check.completedOn];
    }).sort()[0];

    if (dueOn && dueOn <= asOf) return { status: 'due', dueOn };
    if (checks.some((check) => !check)) return { status: 'unverified' };
    return { status: 'upcoming', dueOn };
  }

  return { biannual: forPeriod('biannual'), annual: forPeriod('annual') };
}
