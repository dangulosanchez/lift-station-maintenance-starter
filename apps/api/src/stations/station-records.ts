import { hasPermission, type Station, type StationDetails } from '@pm/contracts';
import type { RequestHandler } from 'express';
import { z } from 'zod';
import { ApiError } from '../errors.js';
import { StationModel, type StationDocument } from '../models.js';
import { nameInput, objectIdInput } from '../validation.js';
import { stationSchedules } from './schedules.js';

const stationInput = z.strictObject({
  name: nameInput,
  location: z.string().trim().min(1, 'Enter a location.').max(240),
  stationCode: z.string().trim().max(40).toUpperCase().transform((code) => code || undefined).optional(),
});

function toStation(station: StationDocument): Station {
  return { id: station.id, name: station.name, location: station.location, stationCode: station.stationCode ?? undefined };
}

export const listStations: RequestHandler = async (_req, res) => {
  const stations = await StationModel.find().sort({ name: 1, _id: 1 });
  res.json({ stations: stations.map(toStation) });
};

export async function getStation(id: unknown) {
  const station = await StationModel.findById(objectIdInput.parse(id));
  if (!station) throw new ApiError(404, 'not_found', 'Station not found.');
  return station;
}

export const getStationDetails: RequestHandler = async (req, res) => {
  const document = await getStation(req.params.id);
  const user = res.locals.user;
  const station: StationDetails = toStation(document);
  if (hasPermission(user, 'inspections:read') || hasPermission(user, 'inspections:write')) {
    station.schedule = (await stationSchedules([document._id])).get(document.id);
  }
  res.json({ station });
};

export const createStation: RequestHandler = async (req, res) => {
  const station = await StationModel.create(stationInput.parse(req.body));
  res.status(201).json({ station: toStation(station) });
};
