export const PERMISSION_LABELS = {
  'admin:access': 'Open the admin panel',
  'accounts:manage': 'Manage user accounts',
  'stations:read': 'View stations',
  'stations:write': 'Register stations',
  'inspections:read': 'View inspection history',
  'inspections:write': 'Log inspections',
  'routes:read': 'View maintenance routes',
  'routes:manage': 'Schedule maintenance routes',
} as const;

export type Permission = keyof typeof PERMISSION_LABELS;
export const PERMISSIONS = Object.keys(PERMISSION_LABELS) as Permission[];

export const ROLE_LABELS = {
  admin: 'Administrator',
  supervisor: 'Supervisor',
  technician: 'Technician',
  viewer: 'Viewer',
} as const;

export type Role = keyof typeof ROLE_LABELS;
export const ROLES = Object.keys(ROLE_LABELS) as Role[];

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  admin: PERMISSIONS,
  supervisor: ['admin:access', 'stations:read', 'stations:write', 'inspections:read', 'inspections:write', 'routes:read', 'routes:manage'],
  technician: ['stations:read', 'inspections:read', 'inspections:write', 'routes:read'],
  viewer: ['stations:read', 'inspections:read'],
};

export interface PermissionOverrides {
  grant: Permission[];
  revoke: Permission[];
}

export function effectivePermissions(role: Role, overrides: PermissionOverrides): Permission[] {
  const permissions = new Set([...ROLE_PERMISSIONS[role], ...overrides.grant]);
  for (const permission of overrides.revoke) permissions.delete(permission);
  return [...permissions];
}

export function canDelegate(held: readonly Permission[], requested: readonly Permission[]): boolean {
  return requested.every((permission) => held.includes(permission));
}

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  active: boolean;
  permissions: Permission[];
  permissionOverrides: PermissionOverrides;
  protected: boolean;
}

export function hasPermission(user: Pick<User, 'permissions' | 'active'> | null | undefined, permission: Permission): boolean {
  return Boolean(user?.active && user.permissions.includes(permission));
}

export interface Station {
  id: string;
  name: string;
  location: string;
  stationCode?: string;
}

export interface StationInput {
  name: string;
  location: string;
  stationCode?: string;
}

export const PERIODIC_MAINTENANCE = {
  biannual: { label: 'Biannual maintenance', months: 6 },
  annual: { label: 'Annual maintenance', months: 12 },
} as const;

export type MaintenancePeriod = keyof typeof PERIODIC_MAINTENANCE;
export const MAINTENANCE_PERIODS = Object.keys(PERIODIC_MAINTENANCE) as MaintenancePeriod[];

export type PeriodicMaintenance = {
  status: 'due' | 'upcoming' | 'unverified' | 'not_applicable';
  dueOn?: string;
};

export type MaintenanceSchedule = Record<MaintenancePeriod, PeriodicMaintenance>;

const maintenanceDateLabel = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });

export function maintenanceStatusLabel({ status, dueOn }: PeriodicMaintenance) {
  switch (status) {
    case 'due': return 'Due for this visit';
    case 'upcoming': return dueOn ? `Next due ${maintenanceDateLabel.format(new Date(`${dueOn}T00:00:00Z`))}` : 'Not due yet';
    case 'not_applicable': return 'Not applicable';
    case 'unverified': return 'History unverified';
  }
}

export interface StationDetails extends Station {
  schedule?: MaintenanceSchedule;
}

export const CONDITION_LABELS = {
  normal: 'Normal',
  needs_attention: 'Needs attention',
  out_of_service: 'Out of service',
} as const;

export type Condition = keyof typeof CONDITION_LABELS;
export const CONDITIONS = Object.keys(CONDITION_LABELS) as Condition[];

export const INSPECTION_CONDITION_LABELS = {
  ...CONDITION_LABELS,
  not_recorded: 'Condition not recorded',
} as const;

export type InspectionCondition = keyof typeof INSPECTION_CONDITION_LABELS;

export const INSPECTION_PHOTO_LIMIT = 4;
export const INSPECTION_PHOTO_MAX_BYTES = 1024 * 1024;

export interface InspectionPhoto {
  id: string;
  width: number;
  height: number;
}

export interface Inspection {
  id: string;
  stationId: string;
  condition: InspectionCondition;
  notes: string;
  completedAt: string;
  completedBy: string;
  maintenance?: MaintenanceDetails;
  photos?: InspectionPhoto[];
  routeId?: string;
  stopId?: string;
  routeException?: RouteExceptionDetails;
}

export const SERVICE_TYPE_LABELS = {
  preventive_maintenance: 'Preventive maintenance',
  emergency_call: 'Emergency call',
  scheduled_repair: 'Scheduled repair',
  supervisor_inspection: 'Supervisor inspection',
} as const;

export type ServiceType = keyof typeof SERVICE_TYPE_LABELS;

export const CHECK_RESULT_LABELS = {
  completed: 'Completed',
  needs_attention: 'Needs attention',
  not_applicable: 'Not applicable',
} as const;

export type CheckResult = keyof typeof CHECK_RESULT_LABELS;

export const CHECKLIST_ITEMS = {
  control_panel: { label: 'Record control panel status', group: 'routine' },
  pump_runtime: { label: 'Log the run hours for each pump', group: 'routine' },
  motor_ampacity: { label: 'Record available motor current readings', group: 'routine' },
  mechanical_operation: { label: 'Record pump operation and seal condition', group: 'routine' },
  hoa_lights: { label: 'Record selector and indicator status', group: 'routine' },
  valves: { label: 'Record valve condition', group: 'routine' },
  wet_well_grease: { label: 'Note unusual buildup in the wet well', group: 'routine' },
  pressure_wash: { label: 'Record station housekeeping needs', group: 'routine' },
  air_vent: { label: 'Record vent condition', group: 'routine' },
  site_access: { label: 'Record site access and signage condition', group: 'routine' },
  starter_contacts: { label: 'Record motor starter condition', group: 'routine' },
  phase_voltage: { label: 'Record available phase voltage readings', group: 'routine' },
  low_voltage: { label: 'Record control circuit condition', group: 'routine' },
  wiring: { label: 'Note visible wiring concerns', group: 'routine' },
  electrical_equipment: { label: 'Record electrical equipment condition', group: 'routine' },
  belts_and_oil: { label: 'Record drive and lubricant condition where applicable', group: 'routine' },
  alternator_and_alarm: { label: 'Record alarm and pump alternation status', group: 'routine' },
  panel_seals: { label: 'Record panel seal condition', group: 'routine' },
  floats: { label: 'Record level sensor condition', group: 'routine' },
  automatic_mode: { label: 'Record the current pump operating mode', group: 'routine' },
  replace_packing: { label: 'Review seal and packing condition where applicable', group: 'biannual' },
  pump_bearings: { label: 'Record pump bearing condition', group: 'annual' },
  bearing_service: { label: 'Review bearing service requirements', group: 'annual' },
  outflow_pressure: { label: 'Record available discharge pressure readings', group: 'annual' },
  paint_valves: { label: 'Record coating condition on valves and fittings', group: 'annual' },
  wash_hatches: { label: 'Record hatch condition and cleanliness', group: 'annual' },
} as const;

export type ChecklistItem = keyof typeof CHECKLIST_ITEMS;

export interface PumpReading {
  label: string;
  previousRunHours?: number;
  runHours?: number;
  amperage?: number;
  voltage?: number;
}

export interface PumpEquipment {
  brand?: string;
  horsepower?: number;
  ratedVoltage?: number;
  phases?: number;
}

export interface LegacyMeasurement {
  label: string;
  value: string;
}

export interface MaintenanceDetails {
  serviceType: ServiceType;
  checklist: Partial<Record<ChecklistItem, CheckResult>>;
  pumpReadings: PumpReading[];
  equipment?: PumpEquipment;
  legacyMeasurements?: LegacyMeasurement[];
}

export const ROUTE_EXCEPTION_REASONS = {
  locked_gate: 'Locked gate or access denied',
  unsafe_access: 'Unsafe access',
  equipment_unavailable: 'Equipment unavailable',
  station_unavailable: 'Station unavailable',
  other: 'Other reason',
} as const;

export type RouteExceptionReason = keyof typeof ROUTE_EXCEPTION_REASONS;

export interface RouteExceptionDetails {
  reason: RouteExceptionReason;
  resolvedAt?: string;
  resolvedBy?: string;
  resolution?: string;
}

export interface RouteException extends RouteExceptionDetails {
  id: string;
  reportedAt: string;
  reportedBy: string;
  notes?: string;
  photos?: InspectionPhoto[];
}

export interface RouteFollowUp extends RouteException {
  routeId: string;
  routeName: string;
  scheduledDate: string;
  station: Station;
}

export const ROUTE_STATUS_LABELS = {
  scheduled: 'Scheduled',
  in_progress: 'In progress',
  complete: 'Complete',
  complete_with_exceptions: 'Finished with exceptions',
} as const;

export type RouteStatus = keyof typeof ROUTE_STATUS_LABELS;

export interface RouteStopInput {
  name: string;
  stationIds: string[];
}

export interface RouteAssignmentInput {
  name: string;
  scheduledDate: string;
  assignedTo: string;
  stops: RouteStopInput[];
}

export interface RouteUpdateInput extends Omit<RouteAssignmentInput, 'stops'> {
  revision: number;
  stops: (RouteStopInput & { id?: string })[];
}

export interface RouteAssignee {
  id: string;
  name: string;
}

export interface RouteSummary {
  id: string;
  name: string;
  scheduledDate: string;
  assignedTo: RouteAssignee;
  status: RouteStatus;
  stopCount: number;
  completedStops: number;
  stationCount: number;
  completedStations: number;
  exceptionStations?: number;
  handledStops?: number;
  lastActivityAt?: string;
}

export interface MaintenanceRoute extends RouteSummary {
  revision: number;
  assignmentLocked: boolean;
  lockedStopIds: string[];
  stops: RouteStop[];
}

export interface RouteStop {
  id: string;
  name: string;
  stations: RouteStation[];
}

export interface RouteStation extends Station {
  completed: boolean;
  schedule?: MaintenanceSchedule;
  inspection?: Inspection;
  exception?: RouteException;
}

export type StopStatus = 'pending' | 'in_progress' | 'complete' | 'complete_with_exceptions';

export const STOP_STATUS_LABELS: Record<StopStatus, string> = {
  pending: 'Pending',
  in_progress: 'In progress',
  complete: 'Complete',
  complete_with_exceptions: 'Finished with exceptions',
};

export interface RouteVisitKey {
  stopId: string;
  stationId: string;
}

export interface ApiErrorBody {
  error: { code: string; message: string };
}
