import { INSPECTION_PHOTO_LIMIT, INSPECTION_PHOTO_MAX_BYTES } from '@pm/contracts';
import { json, type RequestHandler } from 'express';
import { Types } from 'mongoose';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { z } from 'zod';
import { ApiError } from './errors.js';
import { InspectionModel } from './models.js';
import { objectIdInput } from './validation.js';

const maxEncodedSize = 4 * Math.ceil(INSPECTION_PHOTO_MAX_BYTES / 3);
export const inspectionJson = json({ limit: INSPECTION_PHOTO_LIMIT * maxEncodedSize + 24 * 1024 });
export const inspectionPhotoInput = z.array(z.string().min(4).max(maxEncodedSize)).max(INSPECTION_PHOTO_LIMIT).optional();

export function decodeInspectionPhotos(pictures: string[] = []) {
  return pictures.map((picture) => {
    const bytes = Buffer.from(picture, 'base64');
    if (bytes.length > INSPECTION_PHOTO_MAX_BYTES) {
      throw new ApiError(413, 'photo_too_large', 'A photo is too large. Choose a smaller image.');
    }
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff || bytes.toString('base64') !== picture) {
      throw new ApiError(400, 'invalid_photo', 'One of the photos could not be read as a JPEG.');
    }
    return { bytes, digest: createHash('sha256').update(bytes).digest('hex') };
  });
}

export async function storeInspectionPhotos(uploads: ReturnType<typeof decodeInspectionPhotos>) {
  if (uploads.length === 0) return {};
  const photos = [];
  const photoFiles = [];
  for (const { bytes, digest } of uploads) {
    try {
      const { data, info } = await sharp(bytes, { limitInputPixels: 4_000_000, failOn: 'warning' })
        .rotate().resize({ width: 1400, height: 1400, fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 78 }).toBuffer({ resolveWithObject: true });
      photoFiles.push(data);
      photos.push({ id: new Types.ObjectId().toString(), digest, width: info.width, height: info.height });
    } catch {
      throw new ApiError(400, 'invalid_photo', 'One of the photos could not be processed. Remove it and choose it again.');
    }
  }
  return { photos, photoFiles };
}

export const sendInspectionPhoto: RequestHandler = async (req, res) => {
  const id = objectIdInput.parse(req.params.inspectionId);
  const photoId = objectIdInput.parse(req.params.photoId).toLowerCase();
  const stationId = objectIdInput.parse(req.params.id);
  const inspection = await InspectionModel.findOne({ _id: id, stationId, 'photos.id': photoId }).select('+photoFiles');
  const index = inspection?.photos?.findIndex((photo) => photo.id === photoId) ?? -1;
  const bytes = inspection?.photoFiles?.[index];
  if (!bytes) throw new ApiError(404, 'not_found', 'Photo not found.');
  res.type('jpeg').send(Buffer.from(bytes));
};
