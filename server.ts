import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { appConfig } from './server/config.ts';
import { runMigrations } from './server/db/migrate.ts';
import { authRouter } from './server/routes/authRouter.ts';
import { roomRouter } from './server/routes/roomRouter.ts';
import { organizationRouter } from './server/routes/organizationRouter.ts';
import { initWebSocketServer } from './server/wsManager.ts';

async function bootstrap() {
  await runMigrations();

  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, database: 'postgres' });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/organizations', organizationRouter);
  app.use('/api/rooms', roomRouter);

  const httpServer = http.createServer(app);
  initWebSocketServer(httpServer);

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(appConfig.port, appConfig.host, () => {
    console.log(`RetroLabs server listening on http://${appConfig.host}:${appConfig.port}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
