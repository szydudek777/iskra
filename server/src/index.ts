import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { pool } from './db.js';
import { migrate } from './migrate.js';
import { startIngest, reloadPlaces } from './ingest.js';
import { isLoggedIn } from './lib/session.js';
import { authRoutes } from './routes/auth.js';
import { apiRoutes } from './routes/api.js';
import { batteryRoutes } from './routes/battery.js';
import { featureRoutes } from './routes/features.js';

const app = Fastify({ logger: { level: process.env.LOG_LEVEL ?? 'info' }, trustProxy: true });
await app.register(cookie);

app.get('/healthz', async () => ({ ok: true }));
await app.register(authRoutes);

// Wszystko pod /api (poza logowaniem) wymaga zalogowania
await app.register(async (secured) => {
  secured.addHook('onRequest', async (req, reply) => {
    if (!isLoggedIn(req)) return reply.code(401).send({ error: 'Zaloguj się' });
  });
  await secured.register(apiRoutes);
  await secured.register(batteryRoutes);
  await secured.register(featureRoutes);
});

// Zbudowany frontend (web/dist) serwowany przez ten sam serwer
const webDist = process.env.WEB_DIST ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../web/dist');
if (existsSync(webDist)) {
  await app.register(fastifyStatic, { root: webDist, wildcard: false });
  app.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith('/api/')) return reply.code(404).send({ error: 'Nie znaleziono' });
    return reply.sendFile('index.html');
  });
}

await migrate();
await reloadPlaces();
const stopIngest = startIngest();

await app.listen({ port: config.port, host: '0.0.0.0' });

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, async () => {
    await app.close();
    await stopIngest();
    await pool.end();
    process.exit(0);
  });
}
