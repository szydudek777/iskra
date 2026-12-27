import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import { currentUser } from './lib/session.js';
import { securityHeaders, urlForLog } from './lib/security.js';
import { config } from './config.js';
import { HttpError } from './lib/access.js';
import { identify } from './lib/fleetTeam.js';
import { accountRoutes, authRoutes } from './routes/auth.js';
import { siteRoutes } from './routes/site.js';
import { p24Routes, subscriptionRoutes } from './routes/billing.js';
import { adminRoutes } from './routes/admin.js';
import { apiRoutes } from './routes/api.js';
import { batteryRoutes } from './routes/battery.js';
import { chargeCurveRoutes } from './routes/chargeCurve.js';
import { featureRoutes } from './routes/features.js';
import { fleetRoutes } from './routes/fleet.js';
import { superchargerRoutes } from './routes/superchargers.js';
import { importRoutes } from './routes/imports.js';
import { apiDocsRoute, PREFIX, publicApiRoutes, type V1Route } from './routes/publicApi.js';

declare module 'fastify' {
  interface FastifyInstance {
    /** Trasy publicznego API v1 (dokumentacja i test dokumentacji) */
    v1Routes: V1Route[];
  }
}

/** Serwer HTTP z API (bez plików frontendu i bez odbioru telemetrii) – używany też w testach. */
export async function buildApp(opts: { logger?: boolean } = {}) {
  const app = Fastify({
    logger: opts.logger === false ? false : {
      level: process.env.LOG_LEVEL ?? 'info',
      // W logach adres bez parametrów (kod OAuth Tesli z /auth/tesla/callback nie trafia do logu)
      serializers: { req: (req) => ({ method: req.method, url: urlForLog(req.url), remoteAddress: req.ip }) },
    },
    trustProxy: true,
  });
  app.setErrorHandler((e, _req, reply) => {
    // Błędy dostępu (np. cudze auto) jako czytelna odpowiedź
    if (e instanceof HttpError) return reply.code(e.statusCode).send({ error: e.message });
    // Błędy bazy danych: szczegóły tylko w logu serwera (nie zdradzamy budowy bazy)
    const pgCode = (e as { code?: unknown }).code;
    if (typeof pgCode === 'string' && /^[0-9A-Z]{5}$/.test(pgCode)) {
      if (pgCode.startsWith('22')) return reply.code(400).send({ error: 'Nieprawidłowe dane w zapytaniu' });
      app.log.error(e);
      return reply.code(500).send({ error: 'Błąd serwera' });
    }
    const code = (e as { statusCode?: number }).statusCode ?? 500;
    if (code >= 500) app.log.error(e);
    // Błędy programu (np. TypeError) tylko w logu; komunikaty rzucane przez nas (Error) są dla użytkownika
    if (code >= 500 && (e instanceof TypeError || e instanceof RangeError || e instanceof SyntaxError || e instanceof ReferenceError)) return reply.code(code).send({ error: 'Błąd serwera' });
    return reply.code(code).send({ error: (e as Error).message });
  });
  securityHeaders(app, { https: config.publicUrl.startsWith('https') });
  await app.register(cookie);

  // Aplikacja przeniesiona pod nowy adres: stary przekierowuje strony, a API (integracje, otwarte karty) działa na nim dalej
  const newHost = new URL(config.publicUrl).host;
  app.addHook('onRequest', async (req, reply) => {
    if (!config.oldHost || config.oldHost === newHost || req.host !== config.oldHost) return;
    if (!['GET', 'HEAD'].includes(req.method) || /^\/(api|healthz)(\/|\?|$)/.test(req.url)) return;
    // Sklejamy tekst, a nie new URL(req.url, …): adres typu //inna-strona.pl nie może zmienić hosta
    return reply.redirect(`https://${newHost}${req.url}`, 302);
  });

  app.get('/healthz', async () => ({ ok: true }));
  await app.register(authRoutes);
  await app.register(siteRoutes);
  await app.register(p24Routes);
  // Publiczne API dla integracji: klucze API zamiast ciasteczka sesji, własne limity i dokumentacja
  const v1Routes: V1Route[] = [];
  app.decorate('v1Routes', v1Routes);
  await app.register(publicApiRoutes, { prefix: PREFIX, routes: v1Routes });
  await app.register(apiDocsRoute, { routes: v1Routes });

  // Wszystko pod /api (poza logowaniem) wymaga zalogowania; każdy widzi wyłącznie swoje auta
  await app.register(async (secured) => {
    secured.decorateRequest('user', null as never);
    secured.decorateRequest('vins', null as never);
    secured.addHook('onRequest', async (req, reply) => {
      const user = await currentUser(req);
      if (!user) return reply.code(401).send({ error: 'Zaloguj się' });
      // Hasło startowe trzeba najpierw zmienić
      if (user.must_change_password && req.url.split('?')[0] !== '/api/account/password') return reply.code(403).send({ error: 'Najpierw ustaw własne hasło' });
      // Osoba z firmy ogląda auta firmy, ale tylko na trasach swojej roli
      Object.assign(req, await identify(req, user));
    });
    await secured.register(accountRoutes);
    await secured.register(adminRoutes);
    await secured.register(apiRoutes);
    await secured.register(batteryRoutes);
    await secured.register(chargeCurveRoutes);
    await secured.register(featureRoutes);
    await secured.register(fleetRoutes);
    await secured.register(superchargerRoutes);
    await secured.register(importRoutes);
    await secured.register(subscriptionRoutes);
  });
  return app;
}
