import { Router } from 'express';
import { requirePermission } from '../auth.js';
import { inspectionJson, sendInspectionPhoto } from '../inspection-photos.js';
import { listRecentInspections } from './history.js';
import { recordStationInspection } from './record-inspection.js';
import { getStationDetails, listStations } from './station-records.js';

export function createFieldStationRouter() {
  const router = Router();
  router.use(requirePermission('stations:read'));

  router.get('/', listStations);
  router.get('/:id', getStationDetails);
  router.get('/:id/inspections/:inspectionId/photos/:photoId', requirePermission('inspections:read'), sendInspectionPhoto);
  router.get('/:id/inspections', requirePermission('inspections:read'), listRecentInspections);
  router.post('/:id/inspections', requirePermission('inspections:write'), inspectionJson, recordStationInspection);

  return router;
}
