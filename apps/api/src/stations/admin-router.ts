import { Router } from 'express';
import { requirePermission } from '../auth.js';
import { sendInspectionPhoto } from '../inspection-photos.js';
import { getInspection, listInspectionHistory } from './history.js';
import { createStation, getStationDetails, listStations } from './station-records.js';

export function createAdminStationRouter() {
  const router = Router();
  router.get('/', requirePermission('stations:read'), listStations);
  router.get('/:id', requirePermission('stations:read'), getStationDetails);
  router.get('/:id/inspections/:inspectionId/photos/:photoId',
    requirePermission('stations:read', 'inspections:read'), sendInspectionPhoto);
  router.get('/:id/inspections/:inspectionId', requirePermission('stations:read', 'inspections:read'), getInspection);
  router.get('/:id/inspections', requirePermission('stations:read', 'inspections:read'), listInspectionHistory);
  router.post('/', requirePermission('stations:write'), createStation);
  return router;
}
