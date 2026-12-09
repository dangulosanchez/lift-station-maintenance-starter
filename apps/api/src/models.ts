import {
  INSPECTION_CONDITION_LABELS, PERMISSIONS, ROLES, ROUTE_EXCEPTION_REASONS, SERVICE_TYPE_LABELS,
  type InspectionCondition, type InspectionPhoto, type LegacyMeasurement, type MaintenanceDetails,
  type PermissionOverrides, type PumpEquipment, type PumpReading, type Role, type RouteExceptionReason,
} from '@pm/contracts';
import mongoose, { Schema, type Types } from 'mongoose';
import { AuditEventModel, auditEventSchema, type AuditEvent } from './audit/events.js';

export interface AccountData {
  name: string;
  email: string;
  passwordHash: string;
  role: Role;
  permissionOverrides: PermissionOverrides;
  active: boolean;
  bootstrapAdmin: boolean;
  sessionVersion: number;
  revision: number;
  pendingAuditEvents?: AuditEvent[];
}

const overridesSchema = new Schema<PermissionOverrides>(
  {
    grant: { type: [String], enum: PERMISSIONS, default: [] },
    revoke: { type: [String], enum: PERMISSIONS, default: [] },
  },
  { _id: false },
);

const accountSchema = new Schema<AccountData>({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ROLES, required: true },
  permissionOverrides: { type: overridesSchema, default: () => ({}) },
  active: { type: Boolean, default: true, required: true },
  bootstrapAdmin: { type: Boolean, default: false, required: true },
  sessionVersion: { type: Number, default: 0, required: true },
  revision: { type: Number, default: 0, required: true },
  pendingAuditEvents: { type: [auditEventSchema], select: false, default: undefined },
});

// The CLI can create one protected account even if it is invoked concurrently.
accountSchema.index({ bootstrapAdmin: 1 }, {
  unique: true,
  partialFilterExpression: { bootstrapAdmin: true },
});

accountSchema.index({ 'pendingAuditEvents._id': 1 }, { sparse: true });

export const AccountModel = mongoose.model('Account', accountSchema);
export type AccountDocument = ReturnType<(typeof AccountModel)['hydrate']>;

export type Audience = 'mobile' | 'admin';

interface SessionData {
  tokenHash: string;
  accountId: Types.ObjectId;
  accountVersion: number;
  audience: Audience;
  expiresAt: Date;
}

const sessionSchema = new Schema<SessionData>({
  tokenHash: { type: String, required: true, unique: true },
  accountId: { type: Schema.Types.ObjectId, ref: 'Account', required: true },
  accountVersion: { type: Number, required: true },
  audience: { type: String, enum: ['mobile', 'admin'], required: true },
  expiresAt: { type: Date, required: true, expires: 0 },
});

export const SessionModel = mongoose.model('Session', sessionSchema);

const stationSchema = new Schema({
  name: { type: String, required: true },
  location: { type: String, required: true },
  stationCode: { type: String, unique: true, sparse: true },
});

export const StationModel = mongoose.model('Station', stationSchema);
export type StationDocument = ReturnType<(typeof StationModel)['hydrate']>;

interface RouteExceptionData {
  reason: RouteExceptionReason;
  resolvedAt?: Date;
  resolvedBy?: string;
  resolvedById?: Types.ObjectId;
  resolution?: string;
}

interface InspectionData {
  stationId: Types.ObjectId;
  condition: InspectionCondition;
  notes: string;
  completedAt: Date;
  receivedAt?: Date;
  clientVisitId?: string;
  completedById?: Types.ObjectId;
  completedBy: string;
  maintenance?: MaintenanceDetails;
  photos?: (InspectionPhoto & { digest: string })[];
  photoFiles?: Buffer[];
  routeException?: RouteExceptionData;
  routeId?: Types.ObjectId;
  stopId?: Types.ObjectId;
  legacySourceId?: string;
}

const pumpReadingSchema = new Schema<PumpReading>({
  label: { type: String, required: true },
  previousRunHours: Number,
  runHours: Number,
  amperage: Number,
  voltage: Number,
}, { _id: false });

const pumpEquipmentSchema = new Schema<PumpEquipment>({
  brand: String,
  horsepower: Number,
  ratedVoltage: Number,
  phases: Number,
}, { _id: false });

const legacyMeasurementSchema = new Schema<LegacyMeasurement>({
  label: { type: String, required: true },
  value: { type: String, required: true },
}, { _id: false });

const maintenanceSchema = new Schema<MaintenanceDetails>({
  serviceType: { type: String, enum: Object.keys(SERVICE_TYPE_LABELS), required: true },
  checklist: { type: Schema.Types.Mixed, required: true },
  pumpReadings: { type: [pumpReadingSchema], default: [] },
  equipment: { type: pumpEquipmentSchema },
  legacyMeasurements: { type: [legacyMeasurementSchema], default: undefined },
}, { _id: false, minimize: false });

const inspectionPhotoSchema = new Schema<InspectionPhoto & { digest: string }>({
  id: { type: String, required: true },
  width: { type: Number, required: true },
  height: { type: Number, required: true },
  digest: { type: String, required: true },
}, { _id: false, id: false });

const routeExceptionSchema = new Schema<RouteExceptionData>({
  reason: { type: String, enum: Object.keys(ROUTE_EXCEPTION_REASONS), required: true },
  resolvedAt: Date,
  resolvedBy: String,
  resolvedById: { type: Schema.Types.ObjectId, ref: 'Account' },
  resolution: String,
}, { _id: false });

const inspectionSchema = new Schema<InspectionData>({
  stationId: { type: Schema.Types.ObjectId, ref: 'Station', required: true },
  condition: { type: String, enum: Object.keys(INSPECTION_CONDITION_LABELS), required: true },
  notes: { type: String, default: '' },
  completedAt: { type: Date, required: true },
  receivedAt: Date,
  clientVisitId: String,
  completedById: {
    type: Schema.Types.ObjectId,
    ref: 'Account',
    required(this: InspectionData) { return !this.legacySourceId; },
  },
  completedBy: { type: String, required: true },
  maintenance: { type: maintenanceSchema },
  photos: { type: [inspectionPhotoSchema], default: undefined },
  photoFiles: { type: [Buffer], select: false, default: undefined },
  routeException: routeExceptionSchema,
  routeId: { type: Schema.Types.ObjectId, ref: 'MaintenanceRoute' },
  stopId: { type: Schema.Types.ObjectId },
  legacySourceId: { type: String, unique: true, sparse: true },
});
inspectionSchema.index({ completedById: 1, clientVisitId: 1 }, {
  unique: true,
  partialFilterExpression: { clientVisitId: { $exists: true } },
});
inspectionSchema.index({ stationId: 1, completedAt: -1, _id: -1 });
inspectionSchema.index({ 'routeException.resolvedAt': 1, completedAt: -1 }, {
  partialFilterExpression: { 'routeException.reason': { $exists: true } },
});
inspectionSchema.index({ routeId: 1, stopId: 1, stationId: 1 }, {
  unique: true,
  partialFilterExpression: { routeId: { $exists: true }, stopId: { $exists: true } },
});

export const InspectionModel = mongoose.model('Inspection', inspectionSchema);
export type InspectionDocument = ReturnType<(typeof InspectionModel)['hydrate']>;

export interface RouteStationData {
  stationId: Types.ObjectId;
  name: string;
  location: string;
  stationCode?: string;
}

export interface RouteStopData {
  _id: Types.ObjectId;
  name: string;
  stations: RouteStationData[];
}

interface RouteData {
  name: string;
  scheduledDate: string;
  assignedToId: Types.ObjectId;
  assignedToName: string;
  stops: RouteStopData[];
  revision: number;
  pendingAuditEvents?: AuditEvent[];
  startedAt?: Date;
  lockedStopIds: Types.ObjectId[];
}

const routeStationSchema = new Schema<RouteStationData>({
  stationId: { type: Schema.Types.ObjectId, ref: 'Station', required: true },
  name: { type: String, required: true },
  location: { type: String, required: true },
  stationCode: String,
}, { _id: false });

const routeStopSchema = new Schema<RouteStopData>({
  name: { type: String, required: true },
  stations: { type: [routeStationSchema], required: true },
});

const routeSchema = new Schema<RouteData>({
  name: { type: String, required: true },
  scheduledDate: { type: String, required: true },
  assignedToId: { type: Schema.Types.ObjectId, ref: 'Account', required: true },
  assignedToName: { type: String, required: true },
  stops: { type: [routeStopSchema], required: true },
  revision: { type: Number, default: 0, required: true },
  pendingAuditEvents: { type: [auditEventSchema], select: false, default: undefined },
  startedAt: Date,
  lockedStopIds: { type: [Schema.Types.ObjectId], default: [] },
});
routeSchema.index({ scheduledDate: -1, _id: -1 });
routeSchema.index({ assignedToId: 1, scheduledDate: -1, _id: -1 });

routeSchema.index({ 'pendingAuditEvents._id': 1 }, { sparse: true });

export const RouteModel = mongoose.model('MaintenanceRoute', routeSchema);
export type RouteDocument = ReturnType<(typeof RouteModel)['hydrate']>;

export async function connectDatabase(mongoUri: string, dbName?: string) {
  await mongoose.connect(mongoUri, { dbName, serverSelectionTimeoutMS: 5000 });
  await Promise.all([AccountModel.init(), SessionModel.init(), StationModel.init(), InspectionModel.init(), RouteModel.init(), AuditEventModel.init()]);
}
