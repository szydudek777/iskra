import { readFile } from 'node:fs/promises';
import type { FastifyInstance } from 'fastify';
import { query } from '../db.js';
import { disable as disableTwoFactor } from '../lib/twofactor.js';
import { removeTelemetry } from '../lib/telemetryConfig.js';
import { hasTeslaAccount } from '../lib/tesla.js';
import { userVins } from '../lib/access.js';
import { COST_SQL, parseRange, usageReport } from '../lib/apiUsage.js';
import { PRICE_USD } from '../lib/pricing.js';
import { usdPln } from '../lib/fx.js';
import { mailConfigured, sendWelcome } from '../lib/mail.js';
import { forgetVehicles } from '../ingest.js';
import { createUser, deleteUser, generatePassword, MIN_PASSWORD, normEmail, setPassword, validEmail } from '../lib/users.js';

/** Panel administratora: zakładanie kont i zarządzanie nimi. Tylko dla administratorów. */
export async function adminRoutes(app: FastifyInstance) {
  app.addHook('onRequest', async (req, reply) => {
    if (!req.user?.is_admin) return reply.code(403).send({ error: 'Tylko dla administratora' });
  });

  // Pełna historia zmian (z uwagami technicznymi); użytkownicy mają osobną, CHANGELOG.users.md, wbudowaną w stronę
  app.get('/api/admin/changelog', async () => ({
    markdown: await readFile(new URL('../../../CHANGELOG.md', import.meta.url), 'utf8'),
  }));

  app.get('/api/admin/users', async () => {
    const fx = await usdPln();
    const rows = (await query<{ api_cost_month_usd: number }>(
    `SELECT u.id, u.email, u.name, u.is_admin, u.disabled, u.must_change_password, u.totp_enabled, u.created_at, u.last_login_at,
            EXISTS (SELECT 1 FROM tesla_accounts t WHERE t.user_id = u.id) AS tesla_connected,
            (SELECT count(*)::int FROM api_calls a WHERE a.user_id = u.id) AS api_calls,
            (SELECT count(*)::int FROM api_calls a WHERE a.user_id = u.id AND a.ts >= date_trunc('month', now() AT TIME ZONE 'Europe/Warsaw') AT TIME ZONE 'Europe/Warsaw') AS api_calls_month,
            -- Szacowany koszt Fleet API w bieżącym miesiącu (czas polski): zapytania + sygnały telemetrii
            (SELECT ${COST_SQL} FROM api_calls a WHERE a.user_id = u.id
               AND a.ts >= date_trunc('month', now() AT TIME ZONE 'Europe/Warsaw') AT TIME ZONE 'Europe/Warsaw')
            + coalesce((SELECT sum(t.signals) FROM telemetry_daily t WHERE t.user_id = u.id
               AND t.day >= date_trunc('month', now() AT TIME ZONE 'Europe/Warsaw')::date), 0)::float8 * ${PRICE_USD.signal} AS api_cost_month_usd,
            coalesce((SELECT json_agg(json_build_object('vin', v.vin, 'name', v.name, 'online', s.online, 'updated_at', s.updated_at) ORDER BY v.created_at)
                      FROM vehicles v LEFT JOIN vehicle_state s USING (vin) WHERE v.user_id = u.id), '[]') AS vehicles
     FROM users u ORDER BY u.created_at`)).rows;
    return rows.map((r) => ({ ...r, api_cost_month_pln: Math.round(r.api_cost_month_usd * fx.rate * 100) / 100 }));
  });

  // Statystyki zapytań do Tesli za okres (daty w czasie polskim, od–do włącznie)
  app.get<{ Querystring: { from?: string; to?: string } }>('/api/admin/api-usage', async (req, reply) => {
    const { from, to } = parseRange(req.query.from, req.query.to);
    if ((Date.parse(to) - Date.parse(from)) / 86_400_000 > 400) return reply.code(400).send({ error: 'Okres może mieć najwyżej 400 dni' });
    return usageReport(from, to);
  });

  // Czy serwer ma ustawioną pocztę (formularz pokazuje wtedy wysyłkę maila powitalnego)
  app.get('/api/admin/mail', async () => ({ configured: mailConfigured() }));

  // Nowe konto: hasło startowe pokazujemy administratorowi raz; użytkownik zmienia je przy pierwszym logowaniu.
  // Na życzenie (sendMail) dane do pierwszego logowania idą też mailem do użytkownika.
  app.post<{ Body: { email?: string; name?: string; password?: string; isAdmin?: boolean; sendMail?: boolean; mailLang?: string } }>('/api/admin/users', async (req, reply) => {
    const email = normEmail(String(req.body?.email ?? ''));
    if (!validEmail(email)) return reply.code(400).send({ error: 'Podaj poprawny adres e-mail' });
    const given = req.body?.password?.trim();
    if (given && given.length < MIN_PASSWORD) return reply.code(400).send({ error: `Hasło musi mieć co najmniej ${MIN_PASSWORD} znaków` });
    const exists = await query('SELECT 1 FROM users WHERE lower(email)=$1', [email]);
    if (exists.rowCount) return reply.code(409).send({ error: 'Konto z tym adresem już istnieje' });
    const password = given || generatePassword();
    const user = await createUser({ email, name: req.body?.name, password, isAdmin: !!req.body?.isAdmin, mustChange: true });
    const mail = req.body?.sendMail === true && mailConfigured()
      ? ((await sendWelcome(user, password, req.body.mailLang === 'en' ? 'en' : 'pl')) ? 'sent' : 'failed')
      : 'off';
    return { user, password, mail };
  });

  app.patch<{ Params: { id: string }; Body: { name?: string; isAdmin?: boolean; disabled?: boolean } }>('/api/admin/users/:id', async (req, reply) => {
    const id = Number(req.params.id);
    const b = req.body ?? {};
    // Administrator nie odbierze sobie uprawnień ani nie zablokuje sam siebie
    if (id === req.user.id && (b.isAdmin === false || b.disabled === true)) return reply.code(400).send({ error: 'Nie możesz zablokować siebie ani odebrać sobie uprawnień' });
    const r = await query(
      `UPDATE users SET name = COALESCE($2, name), is_admin = COALESCE($3, is_admin), disabled = COALESCE($4, disabled),
         session_epoch = session_epoch + CASE WHEN $4 IS TRUE THEN 1 ELSE 0 END
       WHERE id=$1 RETURNING id`,
      [id, typeof b.name === 'string' ? b.name.trim() || null : null, typeof b.isAdmin === 'boolean' ? b.isAdmin : null, typeof b.disabled === 'boolean' ? b.disabled : null]);
    if (!r.rowCount) return reply.code(404).send({ error: 'Nie ma takiego konta' });
    return { ok: true };
  });

  // Reset hasła: nowe hasło startowe, wylogowanie ze wszystkich urządzeń
  app.post<{ Params: { id: string } }>('/api/admin/users/:id/reset-password', async (req, reply) => {
    const id = Number(req.params.id);
    if (id === req.user.id) return reply.code(400).send({ error: 'Swoje hasło zmień w Ustawieniach' });
    const exists = await query('SELECT 1 FROM users WHERE id=$1', [id]);
    if (!exists.rowCount) return reply.code(404).send({ error: 'Nie ma takiego konta' });
    const password = generatePassword();
    await setPassword(id, password, true);
    return { password };
  });

  // Wyłączenie weryfikacji dwuetapowej, gdy użytkownik zgubił telefon i kody zapasowe
  app.post<{ Params: { id: string } }>('/api/admin/users/:id/disable-2fa', async (req, reply) => {
    const id = Number(req.params.id);
    if (id === req.user.id) return reply.code(400).send({ error: 'Swoją weryfikację dwuetapową wyłączysz w Ustawieniach' });
    const r = await disableTwoFactor(id);
    if (!r.rowCount) return reply.code(404).send({ error: 'Nie ma takiego konta' });
    return { ok: true };
  });

  // Usunięcie konta razem z autami i całą ich historią
  app.delete<{ Params: { id: string } }>('/api/admin/users/:id', async (req, reply) => {
    const id = Number(req.params.id);
    if (id === req.user.id) return reply.code(400).send({ error: 'Nie możesz usunąć własnego konta' });
    const exists = await query('SELECT 1 FROM users WHERE id=$1', [id]);
    if (!exists.rowCount) return reply.code(404).send({ error: 'Nie ma takiego konta' });
    // Auta usuwanego konta przestają wysyłać telemetrię (koszt u Tesli i dane bez właściciela)
    if (await hasTeslaAccount(id)) await removeTelemetry(id, await userVins(id));
    forgetVehicles(await deleteUser(id));
    return { ok: true };
  });
}
