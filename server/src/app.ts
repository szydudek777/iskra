import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import { currentUser } from './lib/session.js';
import { HttpError, userVins } from './lib/access.js';
import { accountRoutes, authRoutes } from './routes/auth.js';
import { adminRoutes } from './routes/admin.js';
import { apiRoutes } from './routes/api.js';
import { batteryRoutes } from './routes/battery.js';
import { chargeCurveRoutes } from './routes/chargeCurve.js';
import { featureRoutes } from './routes/features.js';

/** Serwer HTTP z API (bez plików frontendu i bez odbioru telemetrii) – używany też w testach. */
export async function buildApp(opts: { logger?: boolean } = {}) {
  const app = Fastify({ logger: opts.logger === false ? false : { level: process.env.LOG_LEVEL ?? 'info' }, trustProxy: true });
  // Błędy dostępu (np. cudze auto) jako czytelna odpowiedź
  app.setErrorHandler((e, _req, reply) => {
    if (e instanceof HttpError) return reply.code(e.statusCode).send({ error: e.message });
    const code = (e as { statusCode?: number }).statusCode ?? 500;
    if (code >= 500) app.log.error(e);
    return reply.code(code).send({ error: (e as Error).message });
  });
  await app.register(cookie);

  app.get('/healthz', async () => ({ ok: true }));
  await app.register(authRoutes);

  // Wszystko pod /api (poza logowaniem) wymaga zalogowania; każdy widzi wyłącznie swoje auta
  await app.register(async (secured) => {
    secured.decorateRequest('user', null as never);
    secured.decorateRequest('vins', null as never);
    secured.addHook('onRequest', async (req, reply) => {
      const user = await currentUser(req);
      if (!user) return reply.code(401).send({ error: 'Zaloguj się' });
      // Hasło startowe trzeba najpierw zmienić
      if (user.must_change_password && req.url.split('?')[0] !== '/api/account/password') return reply.code(403).send({ error: 'Najpierw ustaw własne hasło' });
      req.user = user;
      req.vins = await userVins(user.id);
    });
    await secured.register(accountRoutes);
    await secured.register(adminRoutes);
    await secured.register(apiRoutes);
    await secured.register(batteryRoutes);
    await secured.register(chargeCurveRoutes);
    await secured.register(featureRoutes);
  });
  return app;
}
