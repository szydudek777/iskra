import fastifyStatic from '@fastify/static';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { pool } from './db.js';
import { migrate } from './migrate.js';
import { startIngest } from './ingest.js';
import { bootstrapAdmin, purgeOrphanData } from './lib/users.js';
import { sealStoredSecrets } from './lib/secrets.js';
import { tagTeslaClient } from './lib/tesla.js';
import { buildApp } from './app.js';
import { startLookRefresh } from './lib/carImage.js';
import { startFuelPriceRefresh } from './lib/fuelPrices.js';
import { startSuperchargerSync } from './lib/superchargers.js';
import { pruneApiCalls } from './lib/apiUsage.js';
import { pruneLinks } from './lib/signup.js';
import { pruneOrders, sendPaidMails } from './lib/orders.js';
import { checkOwnership, sendSaleMails } from './lib/carSale.js';
import { startTrialJobs } from './lib/trial.js';

const app = await buildApp();

// Zbudowany frontend (web/dist) serwowany przez ten sam serwer
const webDist = process.env.WEB_DIST ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../web/dist');
if (existsSync(webDist)) {
  await app.register(fastifyStatic, {
    root: webDist, wildcard: false,
    // Pliki z /assets/ mają w nazwie skrót zawartości, więc przeglądarka może je trzymać bez dopytywania. Reszta (index.html) jak dotąd.
    setHeaders: (reply, file) => { if (file.startsWith(path.join(webDist, 'assets') + path.sep)) reply.header('cache-control', 'public, max-age=31536000, immutable'); },
  });
  app.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith('/api/')) return reply.code(404).send({ error: 'Nie znaleziono' });
    // Plik ekranu z poprzedniej wersji: 404, a nie strona główna, żeby otwarta karta wiedziała, że ma się odświeżyć
    if (req.url.startsWith('/assets/')) return reply.code(404).header('cache-control', 'no-store').send({ error: 'Nie znaleziono' });
    return reply.sendFile('index.html');
  });
}

await migrate();
await bootstrapAdmin(config.adminEmail, config.appPassword);
const sealed = await sealStoredSecrets();
if (sealed.teslaAccounts || sealed.users) console.log(`zaszyfrowano zapisane sekrety: konta Tesli ${sealed.teslaAccounts}, 2FA ${sealed.users}`);
await tagTeslaClient();
const stopIngest = startIngest();
const stopLooks = startLookRefresh();
const stopFuel = startFuelPriceRefresh();
const stopSuperchargers = startSuperchargerSync();
const stopTrial = startTrialJobs(async () => {
  await checkOwnership().then(() => sendSaleMails()).catch((e) => console.error('sprawdzanie aut na kontach Tesli', e));
  await sendPaidMails(); await pruneOrders();
});
// Statystyki zapytań do Tesli trzymamy ok. 13 miesięcy
// Raz na dobę: stare statystyki oraz dane aut bez właściciela (nic nie zostaje po usuniętym koncie)
const prune = () => {
  pruneApiCalls().catch((e) => console.error('statystyki API', e));
  pruneLinks().catch((e) => console.error('wygasłe linki', e));
  purgeOrphanData()
    .then((r) => { if (r.vehicles || r.stats) console.log(`sprzątanie danych bez właściciela: auta ${r.vehicles}, VIN-y w statystykach ${r.stats}`); })
    .catch((e) => console.error('sprzątanie danych bez właściciela', e));
};
prune();
const pruneTimer = setInterval(prune, 24 * 3600_000);
pruneTimer.unref();

await app.listen({ port: config.port, host: '0.0.0.0' });

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, async () => {
    stopLooks();
    stopFuel();
    stopSuperchargers();
    stopTrial();
    await app.close();
    await stopIngest();
    await pool.end();
    process.exit(0);
  });
}
