import type { RequestHandler } from 'express';
import { ApiError } from '../errors.js';
import { inspectionInput } from '../inspection-input.js';
import { decodeInspectionPhotos, storeInspectionPhotos } from '../inspection-photos.js';
import { matchesInspection, toInspection } from '../inspection-record.js';
import { InspectionModel } from '../models.js';
import { getStation } from './station-records.js';

export const recordStationInspection: RequestHandler = async (req, res) => {
  const { photos, recordedAt, ...input } = inspectionInput.parse(req.body);
  const station = await getStation(req.params.id);
  const user = res.locals.user;
  const uploads = decodeInspectionPhotos(photos);
  const receivedAt = new Date();

  try {
    const inspection = await InspectionModel.create({
      ...input,
      ...await storeInspectionPhotos(uploads),
      stationId: station._id,
      completedAt: recordedAt ? new Date(recordedAt) : receivedAt,
      receivedAt,
      completedById: user.id,
      completedBy: user.name,
    });
    res.status(201).json({ inspection: toInspection(inspection) });
  } catch (error) {
    if (!input.clientVisitId || !(error && typeof error === 'object' && 'code' in error && error.code === 11000)) throw error;
    const previous = await InspectionModel.findOne({ completedById: user.id, clientVisitId: input.clientVisitId });
    if (!previous || previous.routeId || !previous.stationId.equals(station._id) ||
        !matchesInspection(previous, input, uploads.map(({ digest }) => digest))) {
      throw new ApiError(409, 'visit_already_recorded', 'This saved inspection conflicts with a visit already on the server.');
    }
    res.json({ inspection: toInspection(previous) });
  }
};
