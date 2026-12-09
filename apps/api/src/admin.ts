import { Router, type Request, type Response } from 'express';
import { canDelegate, effectivePermissions } from '@pm/contracts';
import { accountAccessAudit } from './audit/events.js';
import { auditRejectedWrite } from './audit/rejected-write.js';
import { requirePermission, toUser } from './auth.js';
import { ApiError } from './errors.js';
import { AccountModel } from './models.js';
import { hashPassword } from './password.js';
import { createAccountInput, objectIdInput, updateAccessInput } from './validation.js';

export function createAccountRouter() {
  const router = Router();
  const manage = requirePermission('accounts:manage');

  router.patch('/:id', manage, async (req: Request, res: Response) => {
    const id = objectIdInput.parse(req.params.id);
    const input = updateAccessInput.parse(req.body);
    const account = await AccountModel.findById(id);
    if (!account) throw new ApiError(404, 'not_found', 'Account not found.');
    if (account.bootstrapAdmin || account.id === res.locals.user.id) {
      throw new ApiError(403, 'account_protected', 'This account cannot be edited in the admin panel.');
    }

    const held = res.locals.user.permissions;
    const current = effectivePermissions(account.role, account.permissionOverrides);
    const proposed = effectivePermissions(input.role, input.permissionOverrides);
    if (!canDelegate(held, current) || !canDelegate(held, proposed)) {
      throw new ApiError(403, 'delegation_forbidden', 'You can only edit access within the permissions your own account holds.');
    }

    const audit = accountAccessAudit(res.locals.user.id, account._id, account, input);
    const updated = await AccountModel.findOneAndUpdate(
      { _id: id, revision: account.revision },
      {
        $set: input,
        ...(audit && { $push: { pendingAuditEvents: audit } }),
        $inc: { revision: 1, sessionVersion: Number(account.active !== input.active) },
      },
      { returnDocument: 'after', runValidators: true },
    );
    if (!updated) throw new ApiError(409, 'account_changed', 'This account changed. Reload it and try again.');
    res.json({ user: toUser(updated) });
  }, auditRejectedWrite('account.access'));

  router.use(manage);

  router.get('/', async (_req, res) => {
    const accounts = await AccountModel.find().sort({ name: 1, email: 1, _id: 1 });
    res.json({ users: accounts.map(toUser) });
  });

  router.post('/', async (req, res) => {
    const { password, ...input } = createAccountInput.parse(req.body);
    const permissions = effectivePermissions(input.role, input.permissionOverrides);
    if (!canDelegate(res.locals.user.permissions, permissions)) {
      throw new ApiError(403, 'delegation_forbidden', 'You can only grant permissions your own account holds.');
    }

    const account = new AccountModel({ ...input, passwordHash: await hashPassword(password) });
    const audit = accountAccessAudit(res.locals.user.id, account._id, undefined, account);
    if (audit) account.pendingAuditEvents = [audit];
    await account.save();
    res.status(201).json({ user: toUser(account) });
  });

  return router;
}
