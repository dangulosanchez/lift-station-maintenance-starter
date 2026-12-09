import type { Inspection, MaintenanceDetails, RouteException } from '@pm/contracts';
import { isDeepStrictEqual } from 'node:util';
import type { InspectionDocument } from './models.js';

function toMaintenanceDetails(details: MaintenanceDetails): MaintenanceDetails {
  const equipment = details.equipment;
  return {
    serviceType: details.serviceType,
    checklist: details.checklist ?? {},
    pumpReadings: details.pumpReadings.map(({ label, previousRunHours, runHours, amperage, voltage }) =>
      ({ label, previousRunHours, runHours, amperage, voltage })),
    legacyMeasurements: details.legacyMeasurements?.map(({ label, value }) => ({ label, value })),
    equipment: equipment ? {
      brand: equipment.brand,
      horsepower: equipment.horsepower,
      ratedVoltage: equipment.ratedVoltage,
      phases: equipment.phases,
    } : undefined,
  };
}

export function toInspection(inspection: InspectionDocument): Inspection {
  return {
    id: inspection.id,
    stationId: inspection.stationId.toString(),
    condition: inspection.condition,
    notes: inspection.notes,
    completedAt: inspection.completedAt.toISOString(),
    completedBy: inspection.completedBy,
    maintenance: inspection.maintenance ? toMaintenanceDetails(inspection.maintenance) : undefined,
    photos: inspection.photos?.map(({ id, width, height }) => ({ id, width, height })),
    routeException: inspection.routeException ? {
      reason: inspection.routeException.reason,
      resolvedAt: inspection.routeException.resolvedAt?.toISOString(),
      resolvedBy: inspection.routeException.resolvedBy,
      resolution: inspection.routeException.resolution,
    } : undefined,
    routeId: inspection.routeId?.toString(),
    stopId: inspection.stopId?.toString(),
  };
}

export function matchesInspection(
  previous: InspectionDocument,
  input: Pick<Inspection, 'condition' | 'notes' | 'maintenance'>,
  photoDigests: string[],
) {
  return previous.condition === input.condition && previous.notes === input.notes &&
    isDeepStrictEqual(previous.photos?.map(({ digest }) => digest) ?? [], photoDigests) &&
    isDeepStrictEqual(
      previous.maintenance ? toMaintenanceDetails(previous.maintenance) : undefined,
      input.maintenance ? toMaintenanceDetails(input.maintenance) : undefined,
    );
}

export function toRouteException(inspection: InspectionDocument, includeNotes: boolean): RouteException | undefined {
  const exception = inspection.routeException;
  if (!exception) return undefined;
  return {
    id: inspection.id,
    reason: exception.reason,
    reportedAt: inspection.completedAt.toISOString(),
    reportedBy: inspection.completedBy,
    notes: includeNotes ? inspection.notes : undefined,
    photos: includeNotes ? inspection.photos?.map(({ id, width, height }) => ({ id, width, height })) : undefined,
    resolvedAt: exception.resolvedAt?.toISOString(),
    resolvedBy: exception.resolvedBy,
    resolution: includeNotes ? exception.resolution : undefined,
  };
}
