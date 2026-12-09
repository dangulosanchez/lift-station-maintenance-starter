import express, { Router } from 'express';
import helmet from 'helmet';
import { createAccountRouter } from './admin.js';
import { createAuthRouter, requireAdminOrigin, requirePermission, requireSession } from './auth.js';
import { ApiError, handleError } from './errors.js';
import { createAdminRouteRouter } from './routes/admin-router.js';
import { createFieldRouteRouter } from './routes/field-router.js';
import { createAdminStationRouter } from './stations/admin-router.js';
import { createFieldStationRouter } from './stations/field-router.js';

interface AppOptions {
  adminOrigin: string;
  secureCookies: boolean;
  trustProxyHops: number;
}

export function createApp({ adminOrigin, secureCookies, trustProxyHops }: AppOptions) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', trustProxyHops);
  app.use(helmet({ strictTransportSecurity: secureCookies ? undefined : false }));
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  const json = express.json({ limit: '24kb' });

  const adminOriginGuard = requireAdminOrigin(adminOrigin);

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });
  app.use('/api/auth/mobile', json, createAuthRouter('mobile', secureCookies));
  app.use('/api/auth/admin', adminOriginGuard, json, createAuthRouter('admin', secureCookies));
  app.use('/api/stations', requireSession('mobile'), createFieldStationRouter());
  app.use('/api/routes', requireSession('mobile'), createFieldRouteRouter());

  const admin = Router();
  admin.use(adminOriginGuard, requireSession('admin'), requirePermission('admin:access'), json);
  admin.use('/users', createAccountRouter());
  admin.use('/stations', createAdminStationRouter());
  admin.use('/routes', createAdminRouteRouter());
  app.use('/api/admin', admin);

  app.use((_req, _res) => {
    throw new ApiError(404, 'not_found', 'Endpoint not found.');
  });
  app.use(handleError);
  return app;
}
