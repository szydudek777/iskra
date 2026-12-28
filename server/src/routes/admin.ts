import { readFile } from 'node:fs/promises';
import type { FastifyInstance } from 'fastify';
import { query } from '../db.js';
import { disable as disableTwoFactor } from '../lib/twofactor.js';
import { removeTelemetry } from '../lib/telemetryConfig.js';
import { syncVehicles } from '../lib/carSale.js';
import { connectBusiness, hasTeslaAccount, TokenError, WrongTeslaAccount } from '../lib/tesla.js';
import { userVins } from '../lib/access.js';
import { COST_SQL, monthBill, monthDataDays, parseRange, usageReport } from '../lib/apiUsage.js';
import { PRICE_PLN } from '../lib/pricing.js';
import { mailConfigured, type MailLang } from '../lib/mail.js';
import { getSignup, recentSignups, sendWelcome, setSignup } from '../lib/signup.js';
import { extendTrial, getTrialSettings, refreshPauses, setExempt, setTrialSettings } from '../lib/trial.js';
import { fleetVisible, getFleetSettings, setFleetSettings } from '../lib/fleet.js';
import { adminBillingRoutes } from './billing.js';
import { forgetVehicles } from '../ingest.js';
import { createUser, deleteUser, generatePassword, MIN_PASSWORD, normEmail, setPassword, validEmail } from '../lib/users.js';

/** Panel administratora: zakładanie kont i zarządzanie nimi. Tylko dla administratorów. */
export async function adminRoutes(app: FastifyInstance) {
  app.addHook('onRequest', async (req, reply) => {
    if (!req.user?.is_admin) return reply.code(403).send({ error: 'Tylko dla administratora' });
  });

  await app.register(adminBillingRoutes);

  // Pełna historia zmian (z uwagami technicznymi); użytkownicy mają osobną, CHANGELOG.users.md, wbudowaną w stronę
  app.get('/api/admin/changelog', async () => ({
    markdown: await readFile(new URL('../../../CHANGELOG.md', import.meta.url), 'utf8'),
  }));

  app.get('/api/admin/users', async () => {
    const rows = (await query<{ api_cost_month_pln: number }>(
    `SELECT u.id, u.email, u.name, u.is_admin, u.disabled, u.must_change_password, u.totp_enabled, u.created_at, u.last_login_at,
            u.fleet, u.fleet_role, (SELECT coalesce(o.name, o.email) FROM users o WHERE o.id = u.fleet_owner_id) AS fleet_company, u.trial_exempt, u.trial_last_day::text AS trial_last_day, u.paused, u.pause_pending, u.paid_until::text AS paid_until,
            coalesce(u.paid_until >= (now() AT TIME ZONE 'Europe/Warsaw')::date, false) AS paid_active,
            u.trial_last_day - (now() AT TIME ZONE 'Europe/Warsaw')::date AS trial_days_left,
            EXISTS (SELECT 1 FROM tesla_accounts t WHERE t.user_id = u.id) AS tesla_connected,
            EXISTS (SELECT 1 FROM tesla_accounts t WHERE t.user_id = u.id AND t.business_code IS NOT NULL) AS tesla_business,
            (SELECT t.business_failed_at FROM tesla_accounts t WHERE t.user_id = u.id) AS tesla_business_failed_at,
            (SELECT count(*)::int FROM api_calls a WHERE a.user_id = u.id) AS api_calls,
            (SELECT count(*)::int FROM api_calls a WHERE a.user_id = u.id AND a.ts >= date_trunc('month', now() AT TIME ZONE 'Europe/Warsaw') AT TIME ZONE 'Europe/Warsaw') AS api_calls_month,
            -- Szacowany koszt Fleet API w bieżącym miesiącu (czas polski): zapytania + sygnały telemetrii
            (SELECT ${COST_SQL} FROM api_calls a WHERE a.user_id = u.id
               AND a.ts >= date_trunc('month', now() AT TIME ZONE 'Europe/Warsaw') AT TIME ZONE 'Europe/Warsaw')
            + coalesce((SELECT sum(t.signals) FROM telemetry_daily t WHERE t.user_id = u.id
               AND t.day >= date_trunc('month', now() AT TIME ZONE 'Europe/Warsaw')::date), 0)::float8 * ${PRICE_PLN.signal} AS api_cost_month_pln,
            coalesce((SELECT json_agg(json_build_object('vin', v.vin, 'name', v.name, 'online', s.online, 'updated_at', s.updated_at, 'sold_at', v.sold_at, 'missing_since', v.missing_since) ORDER BY v.sold_at IS NOT NULL, v.created_at)
                      FROM vehicles v LEFT JOIN vehicle_state s USING (vin) WHERE v.user_id = u.id), '[]') AS vehicles
     FROM users u ORDER BY u.created_at`)).rows;
    return rows.map((r) => ({ ...r, api_cost_month_pln: Math.round(r.api_cost_month_pln * 100) / 100 }));
  });

  // Z ilu dni bieżącego miesiąca są dane do kosztu przy kontach
  app.get('/api/admin/month-days', async () => monthDataDays());

  // Koszt wszystkich kont w bieżącym miesiącu po odjęciu miesięcznej zniżki Tesli
  app.get('/api/admin/month-bill', async () => monthBill());

  // Statystyki zapytań do Tesli za okres (daty w czasie polskim, od–do włącznie)
  app.get<{ Querystring: { from?: string; to?: string } }>('/api/admin/api-usage', async (req, reply) => {
    const { from, to } = parseRange(req.query.from, req.query.to);
    if ((Date.parse(to) - Date.parse(from)) / 86_400_000 > 400) return reply.code(400).send({ error: 'Okres może mieć najwyżej 400 dni' });
    return usageReport(from, to);
  });

  // Samodzielna rejestracja: włącznik, dzienny limit i stan poczty
  const signupState = async () => ({ ...(await getSignup()), mailConfigured: mailConfigured(), recent: await recentSignups() });
  app.get('/api/admin/signup', signupState);
  app.put<{ Body: { open?: boolean; dailyLimit?: number } }>('/api/admin/signup', async (req, reply) => {
    const { open, dailyLimit } = req.body ?? {};
    if (typeof open !== 'boolean' || !Number.isInteger(dailyLimit) || dailyLimit! < 1 || dailyLimit! > 1000) {
      return reply.code(400).send({ error: 'Limit musi być liczbą od 1 do 1000' });
    }
    if (open && !mailConfigured()) return reply.code(409).send({ error: 'Najpierw ustaw pocztę (SMTP) na serwerze' });
    await setSignup({ open, dailyLimit: dailyLimit! });
    return signupState();
  });

  // Wersja dla firm: przełącznik dla całej aplikacji
  app.get('/api/admin/fleet', async () => getFleetSettings());
  app.put<{ Body: { enabled?: boolean; self_service?: boolean } }>('/api/admin/fleet', async (req, reply) => {
    const { enabled, self_service } = req.body ?? {};
    if (typeof enabled !== 'boolean' && typeof self_service !== 'boolean') return reply.code(400).send({ error: 'Nieprawidłowe dane w zapytaniu' });
    const cur = await getFleetSettings();
    await setFleetSettings({ enabled: enabled ?? cur.enabled, self_service: self_service ?? cur.self_service });
    return getFleetSettings();
  });

  // Okres próbny: co się dzieje po 14 dniach (dla wszystkich kont) i zmiany przy pojedynczym koncie
  app.get('/api/admin/trial', async () => getTrialSettings());
  app.put<{ Body: { afterEnd?: string } }>('/api/admin/trial', async (req, reply) => {
    const { afterEnd } = req.body ?? {};
    if (afterEnd !== 'pause' && afterEnd !== 'free') return reply.code(400).send({ error: 'Nieprawidłowe dane w zapytaniu' });
    await setTrialSettings({ afterEnd });
    await refreshPauses();
    return getTrialSettings();
  });
  app.patch<{ Params: { id: string }; Body: { exempt?: boolean; addDays?: number } }>('/api/admin/users/:id/trial', async (req, reply) => {
    const id = Number(req.params.id);
    const { exempt, addDays } = req.body ?? {};
    const days = Number.isInteger(addDays) && addDays! >= 1 && addDays! <= 365;
    if (typeof exempt !== 'boolean' && !days) return reply.code(400).send({ error: 'Nieprawidłowe dane w zapytaniu' });
    if (!(await query('SELECT 1 FROM users WHERE id=$1', [id])).rowCount) return reply.code(404).send({ error: 'Nie ma takiego konta' });
    if (typeof exempt === 'boolean') await setExempt(id, exempt);
    else if (!(await extendTrial(id, addDays!))) return reply.code(409).send({ error: 'Okres próbny tego konta jeszcze nie ruszył' });
    await refreshPauses();
    return { ok: true };
  });

  // Nowe konto: hasło startowe pokazujemy administratorowi raz; użytkownik zmienia je przy pierwszym logowaniu
  app.post<{ Body: { email?: string; name?: string; password?: string; isAdmin?: boolean; fleet?: boolean } }>('/api/admin/users', async (req, reply) => {
    const email = normEmail(String(req.body?.email ?? ''));
    if (!validEmail(email)) return reply.code(400).send({ error: 'Podaj poprawny adres e-mail' });
    const given = req.body?.password?.trim();
    if (given && given.length < MIN_PASSWORD) return reply.code(400).send({ error: `Hasło musi mieć co najmniej ${MIN_PASSWORD} znaków` });
    const exists = await query('SELECT 1 FROM users WHERE lower(email)=$1', [email]);
    if (exists.rowCount) return reply.code(409).send({ error: 'Konto z tym adresem już istnieje' });
    const password = given || generatePassword();
    const user = await createUser({ email, name: req.body?.name, password, isAdmin: !!req.body?.isAdmin, fleet: req.body?.fleet === true, mustChange: true });
    return { user, password, canMail: mailConfigured() };
  });

  app.patch<{ Params: { id: string }; Body: { name?: string; isAdmin?: boolean; disabled?: boolean; fleet?: boolean } }>('/api/admin/users/:id', async (req, reply) => {
    const id = Number(req.params.id);
    const b = req.body ?? {};
    // Administrator nie odbierze sobie uprawnień ani nie zablokuje sam siebie
    if (id === req.user.id && (b.isAdmin === false || b.disabled === true)) return reply.code(400).send({ error: 'Nie możesz zablokować siebie ani odebrać sobie uprawnień' });
    if ((b.isAdmin === true || b.fleet === true) && (await query('SELECT 1 FROM users WHERE id=$1 AND fleet_owner_id IS NOT NULL', [id])).rowCount) {
      return reply.code(409).send({ error: 'To konto należy do firmy i nie może mieć własnych uprawnień' });
    }
    const r = await query(
      `UPDATE users SET name = COALESCE($2, name), is_admin = COALESCE($3, is_admin), disabled = COALESCE($4, disabled), fleet = COALESCE($5, fleet),
         session_epoch = session_epoch + CASE WHEN $4 IS TRUE THEN 1 ELSE 0 END
       WHERE id=$1 RETURNING id`,
      [id, typeof b.name === 'string' ? b.name.trim() || null : null, typeof b.isAdmin === 'boolean' ? b.isAdmin : null, typeof b.disabled === 'boolean' ? b.disabled : null,
        typeof b.fleet === 'boolean' ? b.fleet : null]);
    if (!r.rowCount) return reply.code(404).send({ error: 'Nie ma takiego konta' });
    return { ok: true };
  });

  // Firmowe konto Tesli: administrator wkleja kod zgody z Tesla for Business (Account → Consent Management)
  app.post<{ Params: { id: string }; Body: { code?: unknown } }>('/api/admin/users/:id/tesla-business', async (req, reply) => {
    const id = Number(req.params.id);
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    if (!code || code.length > 2000 || /\s/.test(code)) return reply.code(400).send({ error: 'Wklej kod zgody z Tesla for Business' });
    const u = (await query<{ fleet: boolean; is_admin: boolean }>('SELECT fleet, is_admin FROM users WHERE id=$1 AND fleet_owner_id IS NULL', [id])).rows[0];
    if (!u) return reply.code(404).send({ error: 'Nie ma takiego konta' });
    if (!await fleetVisible(u)) return reply.code(409).send({ error: 'Najpierw włącz flotę na tym koncie' });
    try {
      await connectBusiness(id, code);
    } catch (e) {
      if (e instanceof WrongTeslaAccount) return reply.code(409).send({ error: 'Na tym koncie Tesli nie ma żadnego z aut tego klienta, więc zostało poprzednie połączenie' });
      if (!(e instanceof TokenError)) throw e;
      req.log.warn({ status: e.status }, 'token firmowy Tesli odrzucony');
      return reply.code(502).send({ error: e.status < 500 ? 'Tesla nie przyjęła kodu zgody. Skopiuj go jeszcze raz albo poproś firmę o nową zgodę.' : 'Tesla chwilowo nie odpowiada. Spróbuj ponownie za chwilę.' });
    }
    // Połączenie już działa, więc kłopot z listą aut nie jest jego błędem: listę można odświeżyć w Ustawieniach
    try {
      const cars = await syncVehicles(id);
      return { cars: cars.length, taken: cars.filter((c) => c.taken).length };
    } catch (e) {
      req.log.error(e);
      return { cars: null, taken: 0 };
    }
  });

  // Reset hasła: nowe hasło startowe, wylogowanie ze wszystkich urządzeń
  app.post<{ Params: { id: string } }>('/api/admin/users/:id/reset-password', async (req, reply) => {
    const id = Number(req.params.id);
    if (id === req.user.id) return reply.code(400).send({ error: 'Swoje hasło zmień w Ustawieniach' });
    const exists = await query('SELECT 1 FROM users WHERE id=$1', [id]);
    if (!exists.rowCount) return reply.code(404).send({ error: 'Nie ma takiego konta' });
    const password = generatePassword();
    const user = await setPassword(id, password, true);
    // Mail powitalny pasuje tylko do kogoś, kto jeszcze się nie logował
    return { password, canMail: mailConfigured() && !user.disabled && !user.last_login_at };
  });

  // Mail do nowego użytkownika: login i jednorazowy link do ustawienia hasła
  app.post<{ Params: { id: string }; Body: { lang?: string } }>('/api/admin/users/:id/welcome-mail', async (req, reply) => {
    if (!mailConfigured()) return reply.code(409).send({ error: 'Najpierw ustaw pocztę (SMTP) na serwerze' });
    const u = (await query<{ id: number; email: string; disabled: boolean; last_login_at: Date | null }>('SELECT id, email, disabled, last_login_at FROM users WHERE id=$1', [Number(req.params.id)])).rows[0];
    if (!u) return reply.code(404).send({ error: 'Nie ma takiego konta' });
    if (u.disabled) return reply.code(409).send({ error: 'To konto jest zablokowane' });
    if (u.last_login_at) return reply.code(409).send({ error: 'Ten użytkownik już się logował. Nowe hasło ustawi przez „Nie pamiętam hasła”.' });
    const lang: MailLang = req.body?.lang === 'en' ? 'en' : 'pl';
    if (!(await sendWelcome(u, lang))) return reply.code(502).send({ error: 'Nie udało się wysłać maila. Spróbuj ponownie za chwilę.' });
    return { ok: true };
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
