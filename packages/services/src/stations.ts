import type { Inspection, Station, StationDetails, StationInput } from '@pm/contracts';
import { mutation, query } from './endpoint.js';

const fieldPath = '/stations';
const adminPath = '/admin/stations';

function stationPath(base: string, stationId: string) {
  return base + '/' + encodeURIComponent(stationId);
}

function historyPath(base: string, stationId: string) {
  return stationPath(base, stationId) + '/inspections';
}

function inspectionPath(base: string, stationId: string, inspectionId: string) {
  return historyPath(base, stationId) + '/' + encodeURIComponent(inspectionId);
}

function photoPath(base: string, stationId: string, inspectionId: string, photoId: string) {
  return inspectionPath(base, stationId, inspectionId) + '/photos/' + encodeURIComponent(photoId);
}

function fieldVisitPath(stationId: string) {
  return historyPath(fieldPath, stationId);
}

export const adminStations = {
  list: query<{ stations: Station[] }>(adminPath),
  detail: (id: string) => query<{ station: StationDetails }>(stationPath(adminPath, id)),
  create: (input: StationInput) => mutation<{ station: Station }>(adminPath, 'POST', input),
  history: (id: string, params?: URLSearchParams) => {
    const search = params?.toString();
    return query<{ inspections: Inspection[]; nextCursor: string | null }>(
      historyPath(adminPath, id) + (search ? '?' + search : ''),
    );
  },
  inspection: (stationId: string, inspectionId: string) =>
    query<{ inspection: Inspection }>(inspectionPath(adminPath, stationId, inspectionId)),
  photoUrl: (stationId: string, inspectionId: string, photoId: string) =>
    '/api' + photoPath(adminPath, stationId, inspectionId, photoId),
};

export const fieldStations = {
  list: query<{ stations: Station[] }>(fieldPath),
  detail: (id: string) => query<{ station: StationDetails }>(stationPath(fieldPath, id)),
  history: (id: string) => query<{ inspections: Inspection[] }>(fieldVisitPath(id)),
  visitPath: fieldVisitPath,
  photoPath: (stationId: string, inspectionId: string, photoId: string) =>
    photoPath(fieldPath, stationId, inspectionId, photoId),
};
