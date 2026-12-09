import type { ErrorRequestHandler, Request } from 'express';
import { Types } from 'mongoose';
import { ZodError } from 'zod';
import { ApiError } from '../errors.js';
import { objectIdInput } from '../validation.js';
import { AuditEventModel, makeAuditEvent, type AuditEvent } from './events.js';

export function auditRejectedWrite(
  action: AuditEvent['action'], applies?: (req: Request, targetId: string) => Promise<boolean>,
): ErrorRequestHandler {
  return async (error, req, res, next) => {
    const actor = res.locals.user;
    const target = objectIdInput.safeParse(req.params.id);
    if (actor && target.success) {
      const outcome = error instanceof ApiError && error.status === 403 ? 'denied'
        : error instanceof ZodError || (error instanceof ApiError && error.status < 500) ? 'rejected' : 'failed';
      try {
        if (!applies || await applies(req, target.data)) {
          await AuditEventModel.create(makeAuditEvent(actor.id, action, new Types.ObjectId(target.data), outcome));
        }
      } catch {
        console.error('Unable to record an unsuccessful audited write.');
      }
    }
    next(error);
  };
}
