import { createHash, randomBytes } from 'node:crypto';
import { effectivePermissions, hasPermission, type Permission, type User } from '@pm/contracts';
import { Router, type CookieOptions, type Request, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { ApiError } from './errors.js';
import { AccountModel, SessionModel, type AccountDocument, type Audience } from './models.js';
import { verifyPassword } from './password.js';
import { credentialsInput } from './validation.js';

declare global {
  namespace Express {
    interface Locals {
      user: User;
      sessionExpiresAt: string;
    }
  }
}

const adminCookie = 'pm_admin_session';
const sessionDuration: Record<Audience, number> = {
  admin: 12 * 60 * 60 * 1000,
  mobile: 7 * 24 * 60 * 60 * 1000,
};

export function toUser(account: AccountDocument): User {
  const permissionOverrides = account.permissionOverrides ?? { grant: [], revoke: [] };

  return {
    id: account.id,
    name: account.name,
    email: account.email,
    role: account.role,
    active: account.active,
    protected: account.bootstrapAdmin,
    permissionOverrides: { grant: [...permissionOverrides.grant], revoke: [...permissionOverrides.revoke] },
    permissions: account.active ? effectivePermissions(account.role, permissionOverrides) : [],
  };
}

function tokenHash(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

function sessionToken(req: Request, audience: Audience) {
  const token = audience === 'mobile'
    ? req.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1]
    : req.get('cookie')?.split(';').map((cookie) => cookie.trim())
        .find((cookie) => cookie.startsWith(`${adminCookie}=`))?.slice(adminCookie.length + 1);
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : undefined;
}

async function getSession(req: Request, audience: Audience) {
  const token = sessionToken(req, audience);
  if (!token) return undefined;

  const session = await SessionModel.findOne({ tokenHash: tokenHash(token), audience, expiresAt: { $gt: new Date() } });
  const account = session && await AccountModel.findOne({
    _id: session.accountId,
    active: true,
    sessionVersion: session.accountVersion,
  });
  return account && session ? { user: toUser(account), expiresAt: session.expiresAt.toISOString() } : undefined;
}

export async function getSessionUser(req: Request, audience: Audience) {
  return (await getSession(req, audience))?.user;
}

export function requireSession(audience: Audience): RequestHandler {
  return async (req, res, next) => {
    const session = await getSession(req, audience);
    if (!session) {
      const message = sessionToken(req, audience) ? 'Your session has ended. Sign in again.' : 'Sign in to continue.';
      throw new ApiError(401, 'unauthenticated', message);
    }
    res.locals.user = session.user;
    res.locals.sessionExpiresAt = session.expiresAt;
    next();
  };
}

export function requirePermission(...permissions: Permission[]): RequestHandler {
  return (_req, res, next) => {
    if (!permissions.every((permission) => hasPermission(res.locals.user, permission))) {
      throw new ApiError(403, 'forbidden', 'Your account does not have access to this action.');
    }
    next();
  };
}

export function requireAdminOrigin(origin: string): RequestHandler {
  return (req, _res, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.get('origin') !== origin) {
      throw new ApiError(403, 'invalid_origin', 'This request must come from the admin panel.');
    }
    next();
  };
}

export function createAuthRouter(audience: Audience, secureCookies: boolean) {
  const router = Router();
  const cookieOptions: CookieOptions = { httpOnly: true, secure: secureCookies, sameSite: 'strict', path: '/api' };

  const signInLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 12,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    message: { error: { code: 'too_many_attempts', message: 'Too many sign-in attempts. Try again in 15 minutes.' } },
  });

  router.post('/sign-in', signInLimit, async (req, res) => {
    const { email, password } = credentialsInput.parse(req.body);
    const account = await AccountModel.findOne({ email }).select('+passwordHash');
    const verified = await verifyPassword(password, account?.passwordHash);
    if (!account?.active || !verified) {
      throw new ApiError(401, 'invalid_credentials', 'Email or password is incorrect.');
    }

    const user = toUser(account);
    if (audience === 'admin' && !hasPermission(user, 'admin:access')) {
      throw new ApiError(403, 'forbidden', 'Your account does not have access to the admin panel.');
    }

    const token = randomBytes(32).toString('base64url');
    const oldToken = sessionToken(req, audience);
    if (oldToken) await SessionModel.deleteOne({ tokenHash: tokenHash(oldToken), audience });
    const expiresAt = new Date(Date.now() + sessionDuration[audience]);
    await SessionModel.create({
      tokenHash: tokenHash(token),
      accountId: account._id,
      accountVersion: account.sessionVersion,
      audience,
      expiresAt,
    });

    if (audience === 'admin') {
      res.cookie(adminCookie, token, { ...cookieOptions, maxAge: sessionDuration.admin });
      res.json({ user });
    } else {
      res.json({ user, token, expiresAt: expiresAt.toISOString() });
    }
  });

  const sessionGuards = audience === 'admin'
    ? [requireSession(audience), requirePermission('admin:access')]
    : [requireSession(audience)];
  router.get('/session', ...sessionGuards, (_req, res) => {
    res.json(audience === 'mobile'
      ? { user: res.locals.user, expiresAt: res.locals.sessionExpiresAt }
      : { user: res.locals.user });
  });

  router.post('/sign-out', async (req, res) => {
    const token = sessionToken(req, audience);
    if (token) await SessionModel.deleteOne({ tokenHash: tokenHash(token), audience });
    if (audience === 'admin') res.clearCookie(adminCookie, cookieOptions);
    res.sendStatus(204);
  });

  return router;
}
