import mongoose from 'mongoose';
import { startAuditDrain } from './audit/store.js';
import { createApp } from './app.js';
import { readConfig } from './config.js';
import { connectDatabase } from './models.js';
import { watchRouteProgress } from './routes/progress-events.js';

try {
  const config = readConfig();
  await connectDatabase(config.mongoUri);
  const routeProgress = await watchRouteProgress().catch(() => {
    console.warn('MongoDB route progress stream unavailable. Local API writes still publish updates.');
  });

  const stopAuditDrain = startAuditDrain();
  const server = createApp(config).listen(config.port, config.host, () => {
    console.log(`Maintenance API listening on http://${config.host}:${config.port}`);
  });

  server.once('error', async (error: NodeJS.ErrnoException) => {
    console.error(`Unable to listen on ${config.host}:${config.port} (${error.code ?? error.name}).`);
    await stopAuditDrain();
    await mongoose.disconnect();
    process.exitCode = 1;
  });

  function shutdown() {
    void routeProgress?.close().catch(() => undefined);
    server.close(async () => {
      await stopAuditDrain();
      await mongoose.disconnect();
    });
    server.closeAllConnections();
  }

  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
} catch (error) {
  if (error instanceof mongoose.Error.MongooseServerSelectionError) {
    console.error('Unable to connect to MongoDB. Check the server and MONGODB_URI.');
  } else {
    console.error(error instanceof Error ? error.message : 'Unable to start the API.');
  }
  await mongoose.disconnect();
  process.exitCode = 1;
}
