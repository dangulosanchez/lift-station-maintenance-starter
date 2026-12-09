import {
  CHECKLIST_ITEMS, type ChecklistItem, type Condition, type MaintenanceDetails, type PumpEquipment, type PumpReading, type ServiceType,
} from '@pm/contracts';

export const CHECKLIST_SECTIONS = [
  { group: 'routine', title: 'Monthly checklist' },
  { group: 'biannual', title: 'Biannual checklist' },
  { group: 'annual', title: 'Annual checklist' },
] as const;

export const checklistItems = (Object.keys(CHECKLIST_ITEMS) as ChecklistItem[]).map((id) => ({
  id,
  ...CHECKLIST_ITEMS[id],
}));

export const monthlyChecklistItems = checklistItems.filter(({ group }) => group === 'routine');

export const pumpFields = [
  { id: 'previousRunHours', label: 'Previous run hours', max: 1e9 },
  { id: 'runHours', label: 'Current run hours', max: 1e9 },
  { id: 'amperage', label: 'Current (amps)', max: 1e6 },
  { id: 'voltage', label: 'Voltage (volts)', max: 1e6 },
] as const;

export const equipmentFields = [
  { id: 'horsepower', label: 'Horsepower', max: 1e6, inputMode: 'decimal' },
  { id: 'ratedVoltage', label: 'Rated voltage (volts)', max: 1e6, inputMode: 'decimal' },
  { id: 'phases', label: 'Phase count', min: 1, max: 3, integer: true, inputMode: 'numeric' },
] as const;

export const pumpLimit = 12;

export type PumpDraft = {
  id: number;
  label: string;
} & Record<(typeof pumpFields)[number]['id'], string>;

export type EquipmentDraft = Record<keyof PumpEquipment, string>;
export const emptyEquipment: EquipmentDraft = { brand: '', horsepower: '', ratedVoltage: '', phases: '' };

export interface InspectionInput {
  condition: Condition;
  notes: string;
  maintenance?: MaintenanceDetails;
}

export interface InspectionDraft {
  condition?: Condition;
  notes: string;
  serviceType?: ServiceType;
  checklist: MaintenanceDetails['checklist'];
  pumps: PumpDraft[];
  equipment?: EquipmentDraft;
}

function readMeasurement(input: string, {
  label, min = 0, max, integer = false,
}: { label: string; min?: number; max: number; integer?: boolean }, context = '') {
  const text = input.trim();
  if (!text) return undefined;
  const number = Number(text.replace(',', '.'));
  if (!/^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(text) || !Number.isFinite(number) || number < min || number > max
      || (integer && !Number.isInteger(number))) {
    throw new Error(`Enter ${label.toLowerCase()}${context} as ${integer ? 'a whole number' : 'a number'} from ${min} to ${max.toLocaleString()}.`);
  }
  return number;
}

function toPumpReading(pump: PumpDraft, index: number): PumpReading {
  const label = pump.label.trim();
  if (!label || label.length > 48) {
    throw new Error(`Enter a pump label of 1–48 characters for reading ${index + 1}.`);
  }

  const reading: PumpReading = { label };
  for (const field of pumpFields) {
    const value = readMeasurement(pump[field.id], field, ` for ${label}`);
    if (value !== undefined) reading[field.id] = value;
  }
  if (Object.keys(reading).length === 1) throw new Error(`Enter at least one reading for ${label}, or remove it.`);
  return reading;
}

function toEquipment(draft: EquipmentDraft): PumpEquipment | undefined {
  const equipment: PumpEquipment = {};
  const brand = draft.brand.trim();
  if (brand.length > 120) throw new Error('Enter a pump brand of no more than 120 characters.');
  if (brand) equipment.brand = brand;
  for (const field of equipmentFields) {
    const value = readMeasurement(draft[field.id], field);
    if (value !== undefined) equipment[field.id] = value;
  }
  if (Object.keys(equipment).length > 0) return equipment;
}

export function inspectionInput(draft: InspectionDraft, routed: boolean): InspectionInput {
  if (!draft.condition) throw new Error('Choose the condition you observed.');
  if (routed) {
    const missing = monthlyChecklistItems.find(({ id }) => !draft.checklist[id]);
    if (missing) throw new Error(`Record a result for “${missing.label}” before saving.`);
  }
  const input: InspectionInput = { condition: draft.condition, notes: draft.notes.trim() };

  const serviceType = routed ? 'preventive_maintenance' : draft.serviceType;
  if (serviceType) {
    if (draft.pumps.length > pumpLimit) throw new Error(`Enter no more than ${pumpLimit} pump readings.`);
    input.maintenance = {
      serviceType,
      checklist: draft.checklist,
      pumpReadings: draft.pumps.map(toPumpReading),
    };
    const equipment = draft.equipment && toEquipment(draft.equipment);
    if (equipment) input.maintenance.equipment = equipment;
  }

  return input;
}
