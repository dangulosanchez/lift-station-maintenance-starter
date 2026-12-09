import { PERMISSIONS, ROLES, effectivePermissions, type Permission, type PermissionOverrides, type Role } from '@pm/contracts';
import { Schema, Types, model } from 'mongoose';

const actions = ['account.access', 'route.reassign'] as const;
const outcomes = ['succeeded', 'denied', 'rejected', 'failed'] as const;

type AuditChanges = {
  previousRole?: Role;
  role?: Role;
  active?: boolean;
  granted?: Permission[];
  revoked?: Permission[];
  grantsAdded?: Permission[];
  grantsRemoved?: Permission[];
  revocationsAdded?: Permission[];
  revocationsRemoved?: Permission[];
  previousAssigneeId?: Types.ObjectId;
  assigneeId?: Types.ObjectId;
};

export interface AuditEvent {
  _id: Types.ObjectId;
  actorId: Types.ObjectId;
  action: typeof actions[number];
  targetId: Types.ObjectId;
  at: Date;
  outcome: typeof outcomes[number];
  changes?: AuditChanges;
}

const permissionChanges = { type: [String], enum: PERMISSIONS, default: undefined };
const changesSchema = new Schema<AuditChanges>({
  previousRole: { type: String, enum: ROLES },
  role: { type: String, enum: ROLES },
  active: Boolean,
  granted: permissionChanges,
  revoked: permissionChanges,
  grantsAdded: permissionChanges,
  grantsRemoved: permissionChanges,
  revocationsAdded: permissionChanges,
  revocationsRemoved: permissionChanges,
  previousAssigneeId: Schema.Types.ObjectId,
  assigneeId: Schema.Types.ObjectId,
}, { _id: false });

export const auditEventSchema = new Schema<AuditEvent>({
  actorId: { type: Schema.Types.ObjectId, required: true },
  action: { type: String, enum: actions, required: true },
  targetId: { type: Schema.Types.ObjectId, required: true },
  at: { type: Date, required: true },
  outcome: { type: String, enum: outcomes, required: true },
  changes: changesSchema,
}, { versionKey: false });

const storedAuditSchema = auditEventSchema.clone();
storedAuditSchema.index({ at: -1, _id: -1 });
storedAuditSchema.index({ targetId: 1, at: -1, _id: -1 });
export const AuditEventModel = model('MaintenanceAuditEvent', storedAuditSchema, 'audit_events');

export function makeAuditEvent(
  actorId: string, action: AuditEvent['action'], targetId: Types.ObjectId, outcome: AuditEvent['outcome'], changes?: AuditChanges,
): AuditEvent {
  return {
    _id: new Types.ObjectId(), actorId: new Types.ObjectId(actorId), action, targetId, at: new Date(), outcome,
    ...(changes && { changes }),
  };
}

type AccountAccess = { role: Role; active: boolean; permissionOverrides: PermissionOverrides };

function difference(permissions: Permission[], other: Permission[]) {
  const result = permissions.filter((permission) => !other.includes(permission));
  return result.length ? result : undefined;
}

export function accountAccessAudit(
  actorId: string, targetId: Types.ObjectId, before: AccountAccess | undefined, after: AccountAccess,
) {
  const oldOverrides = before?.permissionOverrides ?? { grant: [], revoke: [] };
  const newOverrides = after.permissionOverrides;
  const previous = before ? effectivePermissions(before.role, oldOverrides) : [];
  const next = effectivePermissions(after.role, newOverrides);
  const changes: AuditChanges = {
    ...(before?.role !== after.role && { previousRole: before?.role, role: after.role }),
    ...(before && before.active !== after.active && { active: after.active }),
    granted: difference(next, previous),
    revoked: difference(previous, next),
    grantsAdded: difference(newOverrides.grant, oldOverrides.grant),
    grantsRemoved: difference(oldOverrides.grant, newOverrides.grant),
    revocationsAdded: difference(newOverrides.revoke, oldOverrides.revoke),
    revocationsRemoved: difference(oldOverrides.revoke, newOverrides.revoke),
  };

  if (Object.values(changes).some((value) => value !== undefined)) {
    return makeAuditEvent(actorId, 'account.access', targetId, 'succeeded', changes);
  }
}
