import { CHECKLIST_ITEMS, CHECK_RESULT_LABELS, CONDITIONS, ROUTE_EXCEPTION_REASONS, SERVICE_TYPE_LABELS } from '@pm/contracts';
import type { CheckResult, ChecklistItem, RouteExceptionReason, ServiceType } from '@pm/contracts';
import { z } from 'zod';
import { inspectionPhotoInput } from './inspection-photos.js';

const checklistItems = Object.keys(CHECKLIST_ITEMS) as ChecklistItem[];
const results = Object.keys(CHECK_RESULT_LABELS) as CheckResult[];
const services = Object.keys(SERVICE_TYPE_LABELS) as ServiceType[];

const pumpReadingInput = z.strictObject({
  label: z.string().trim().min(1, 'Enter a label for each pump.').max(48),
  previousRunHours: z.number().nonnegative().max(1e9).optional(),
  runHours: z.number().nonnegative().max(1e9).optional(),
  amperage: z.number().nonnegative().max(1e6).optional(),
  voltage: z.number().nonnegative().max(1e6).optional(),
}).refine((reading) => [reading.previousRunHours, reading.runHours, reading.amperage, reading.voltage].some((reading) => reading !== undefined), {
  message: 'Enter at least one reading for each pump.',
});

const maintenanceInput = z.strictObject({
  serviceType: z.enum(services),
  checklist: z.partialRecord(z.enum(checklistItems), z.enum(results)),
  pumpReadings: z.array(pumpReadingInput).max(12),
  equipment: z.strictObject({
    brand: z.string().trim().min(1).max(120).optional(),
    horsepower: z.number().nonnegative().max(1e6).optional(),
    ratedVoltage: z.number().nonnegative().max(1e6).optional(),
    phases: z.number().int().min(1).max(3).optional(),
  }).optional(),
});

const visitMetadata = {
  notes: z.string().trim().max(4000),
  photos: inspectionPhotoInput,
  clientVisitId: z.string().regex(/^[a-f0-9]{32}$/).optional(),
  recordedAt: z.iso.datetime().refine(
    (value) => Date.parse(value) <= Date.now() + 5 * 60_000,
    'The visit time is in the future. Verify the time on your phone.',
  ).optional(),
};

const inspectionFields = { ...visitMetadata, condition: z.enum(CONDITIONS) };

export const routeExceptionInput = z.strictObject({
  ...visitMetadata,
  exceptionReason: z.enum(Object.keys(ROUTE_EXCEPTION_REASONS) as RouteExceptionReason[]),
}).refine(({ exceptionReason, notes }) => exceptionReason !== 'other' || Boolean(notes), {
  message: 'Add a note when you select Other reason.',
});

export const inspectionInput = z.strictObject({ ...inspectionFields, maintenance: maintenanceInput.optional() });

export const routeInspectionInput = z.strictObject({
  ...inspectionFields,
  maintenance: maintenanceInput
    .refine((details) => details.serviceType === 'preventive_maintenance', {
      message: 'Route visits must be preventive maintenance.',
    })
    .refine((details) => checklistItems.every((item) => CHECKLIST_ITEMS[item].group !== 'routine' || details.checklist[item]), {
      message: 'Answer every routine checklist item.',
    }),
});

export type RouteVisitInput = z.infer<typeof routeInspectionInput> | z.infer<typeof routeExceptionInput>;
