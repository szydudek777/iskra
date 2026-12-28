import type { FastifyInstance } from 'fastify';
import { activeKeyCount, createKey, EXPIRY_DAYS, isScope, listKeys, MAX_KEYS, revokeKey, SCOPES } from '../lib/apiKeys.js';
import { randomBytes } from 'node:crypto';
import { clearSession, currentUser, revokeSession, setSession } from '../lib/session.js';
import { Readable } from 'node:stream';
import { authenticate, deleteUser, deleteVehicles, markLogin, MIN_PASSWORD, normEmail, setPassword, validEmail, verifyPassword } from '../lib/users.js';
import { deleteLocationHistory, setLocationConsent } from '../lib/privacy.js';
import { exportUserData } from '../lib/export.js';
import { removeTelemetry } from '../lib/telemetryConfig.js';
import { dropLocation, forgetVehicles, stopTracking } from '../ingest.js';
import { mailConfigured, type MailLang } from '../lib/mail.js';
import { ipKey, RateLimiter } from '../lib/rateLimit.js';
import { completeLink, getSignup, readLink, recentSignups, requestReset, requestSignup, signupOpen } from '../lib/signup.js';
import * as twoFactor from '../lib/twofactor.js';
import { fleetSelfService, fleetSignup, fleetVisible } from '../lib/fleet.js';
import { fleetOwner } from '../lib/fleetTeam.js';
import { authorizeUrl, disconnectTesla, exchangeCode, giveChargingConsent, hasChargingConsent, hasChargingScope, hasTeslaAccount, needsReconnect, virtualKeyUrl, WrongTeslaAccount } from '../lib/tesla.js';
import { syncSuperchargers } from '../lib/superchargers.js';
import { FLEET_TIERS, getAccess, subscriptionVisible } from '../lib/subscription.js';
import { syncVehicles } from '../lib/carSale.js';
import { getTrial } from '../lib/trial.js';
import { query } from '../db.js';
import { config } from '../config.js';
import { HttpError } from '../lib/access.js';

// Blokada po 5 nieudanych próbach z jednego adresu IP (5 minut)
const failed = new Map<string, { n: number; until: number; at: number; /** Czy próby dotyczyły różnych kont */ mixed: boolean; account: string }>();
// Stare wpisy (ostatnia próba ponad godzinę temu) usuwamy, żeby mapa nie rosła bez końca
setInterval(() => {
  const old = Date.now() - 3600_000;
  for (const [ip, f] of failed) if (f.at < old && f.until < Date.now()) failed.delete(ip);
}, 600_000).unref();

// Prośby o mail z linkiem: na adres IP, na odbiorcę (żeby nikomu nie zasypać skrzynki) i łącznie; próby użycia linku na IP
const mailPerIp = new RateLimiter(10, 3600_000);
const mailPerAddress = new RateLimiter(3, 3600_000);
const mailTotal = new RateLimiter(200, 3600_000);
const linkPerIp = new RateLimiter(30, 600_000);
// Złe hasła na jedno konto, niezależnie od adresu IP: zgadywanie z wielu adresów naraz
const failedPerAccount = new RateLimiter(30, 15 * 60_000);
// Potwierdzanie hasłem w Ustawieniach: przejęta sesja nie pozwoli zgadnąć hasła
const confirmPerUser = new RateLimiter(10, 15 * 60_000);
// Kod przy włączaniu weryfikacji dwuetapowej
const enablePerUser = new RateLimiter(10, 15 * 60_000);
const TOO_MANY_CODES = 'Za dużo błędnych kodów, spróbuj za kilka minut';
const TOO_MANY = 'Za dużo prób, spróbuj za chwilę';
const LINK_INVALID = 'Link wygasł albo został już użyty';
const mailLang = (v: unknown): MailLang => (v === 'en' ? 'en' : 'pl');

/** Logowanie, sesja i połączenie konta Tesli (dostępne bez sesji albo sprawdzające ją samodzielnie). */
export async function authRoutes(app: FastifyInstance) {
  app.post<{ Body: { email?: string; password?: string } }>('/api/login', async (req, reply) => {
    const ip = ipKey(req.ip);
    const account = normEmail(String(req.body?.email ?? '')).slice(0, 254);
    const f = failed.get(ip);
    if ((f && f.until > Date.now()) || failedPerAccount.blocked(account)) return reply.code(429).send({ error: TOO_MANY });
    // Próbę liczymy przed sprawdzeniem hasła, żeby wiele zapytań wysłanych naraz nie ominęło blokady
    const n = (f?.n ?? 0) + 1;
    const mixed = !!f && (f.mixed || f.account !== account);
    failed.set(ip, { n, until: n >= 5 ? Date.now() + 5 * 60_000 : 0, at: Date.now(), mixed, account });
    failedPerAccount.hit(account);
    const user = await authenticate(account, String(req.body?.password ?? ''));
    if (!user) return reply.code(401).send({ error: 'Zły e-mail lub hasło' });
    // Zalogowanie zeruje tylko pomyłki przy tym samym koncie. Inaczej wystarczyłoby co kilka prób wejść na własne konto,
    // żeby bez blokady zgadywać hasła do cudzych; wtedy oddajemy tylko tę jedną, udaną próbę.
    const now = failed.get(ip);
    if (now?.mixed) failed.set(ip, { ...now, n: now.n - 1, until: now.n - 1 >= 5 ? now.until : 0 });
    else failed.delete(ip);
    failedPerAccount.reset(account);
    // Weryfikacja dwuetapowa: pełna sesja dopiero po kodzie (chyba że to zapamiętane urządzenie)
    if (user.totp_enabled && !(await twoFactor.isTrusted(req, user))) {
      twoFactor.setPending(reply, user);
      return { ok: false, twoFactor: true };
    }
    await markLogin(user.id);
    setSession(reply, user);
    return { ok: true };
  });

  // Co pokazać na ekranie logowania: rejestracja i „Nie pamiętam hasła” wymagają działającej poczty
  app.get('/api/auth-options', async () => ({ signup: await signupOpen(), passwordReset: mailConfigured(), fleet: await fleetSignup() }));

  // Rejestracja, krok 1: mail z linkiem. Odpowiedź jest taka sama także wtedy, gdy adres ma już konto.
  app.post<{ Body: { email?: string; acceptTerms?: boolean; lang?: string; fleet?: boolean } }>('/api/signup', async (req, reply) => {
    if (!(await signupOpen())) return reply.code(403).send({ error: 'Rejestracja jest teraz wyłączona' });
    const email = normEmail(String(req.body?.email ?? ''));
    if (email.length > 254 || !validEmail(email)) return reply.code(400).send({ error: 'Podaj poprawny adres e-mail' });
    if (req.body?.acceptTerms !== true) return reply.code(400).send({ error: 'Zaakceptuj regulamin, żeby założyć konto' });
    if (!mailPerIp.hit(ipKey(req.ip)).ok) return reply.code(429).send({ error: TOO_MANY });
    if ((await recentSignups()) >= (await getSignup()).dailyLimit) return reply.code(429).send({ error: 'Dzisiejszy limit nowych kont jest wyczerpany. Spróbuj jutro.' });
    // Limit na odbiorcę po cichu: link z poprzedniego maila nadal działa
    if (mailPerAddress.blocked(`signup:${email}`)) return { ok: true };
    if (!mailTotal.hit('all').ok) return reply.code(429).send({ error: TOO_MANY });
    if (!(await requestSignup(email, mailLang(req.body.lang), req.body.fleet === true && await fleetSignup()))) return reply.code(502).send({ error: 'Nie udało się wysłać maila. Spróbuj ponownie za chwilę.' });
    mailPerAddress.hit(`signup:${email}`); // liczą się tylko wysłane, żeby po błędzie poczty nie udawać, że mail poszedł
    return { ok: true };
  });

  // „Nie pamiętam hasła”: odpowiedź nie czeka na wysyłkę, więc ani treść, ani czas nie zdradzają, czy konto istnieje
  app.post<{ Body: { email?: string; lang?: string } }>('/api/password-reset', async (req, reply) => {
    if (!mailConfigured()) return reply.code(403).send({ error: 'Wysyłka maili jest wyłączona. Napisz do administratora.' });
    const email = normEmail(String(req.body?.email ?? ''));
    if (email.length > 254 || !validEmail(email)) return reply.code(400).send({ error: 'Podaj poprawny adres e-mail' });
    if (!mailPerIp.hit(ipKey(req.ip)).ok) return reply.code(429).send({ error: TOO_MANY });
    if (!mailPerAddress.hit(`reset:${email}`).ok) return { ok: true };
    if (!mailTotal.hit('all').ok) return reply.code(429).send({ error: TOO_MANY });
    requestReset(email, mailLang(req.body.lang)).catch((e) => req.log.error(e));
    return { ok: true };
  });

  // Czy link z maila jest ważny. Samo otwarcie go nie zużywa (programy pocztowe otwierają linki z wyprzedzeniem).
  app.post<{ Body: { token?: string } }>('/api/account-link', async (req, reply) => {
    if (!linkPerIp.hit(ipKey(req.ip)).ok) return reply.code(429).send({ error: TOO_MANY });
    const link = await readLink(String(req.body?.token ?? ''));
    return link ?? reply.code(410).send({ error: LINK_INVALID });
  });

  // Ustawienie hasła z linku: zakłada konto albo zmienia hasło, a potem loguje (z drugim krokiem, jeśli konto go wymaga)
  app.post<{ Body: { token?: string; password?: string; lang?: string; acceptTerms?: boolean } }>('/api/account-link/password', async (req, reply) => {
    if (!linkPerIp.hit(ipKey(req.ip)).ok) return reply.code(429).send({ error: TOO_MANY });
    const password = req.body?.password;
    if (typeof password !== 'string' || password.length < MIN_PASSWORD) return reply.code(400).send({ error: `Hasło musi mieć co najmniej ${MIN_PASSWORD} znaków` });
    if (password.length > 200) return reply.code(400).send({ error: 'Hasło jest za długie' });
    const link = await readLink(String(req.body?.token ?? ''));
    if (link?.kind === 'invite' && req.body?.acceptTerms !== true) return reply.code(400).send({ error: 'Zaakceptuj regulamin, żeby założyć konto' });
    const r = await completeLink(String(req.body?.token ?? ''), password, mailLang(req.body?.lang));
    if (!r.ok) {
      if (r.reason === 'closed') return reply.code(403).send({ error: 'Rejestracja jest teraz wyłączona' });
      if (r.reason === 'limit') return reply.code(429).send({ error: 'Dzisiejszy limit nowych kont jest wyczerpany. Spróbuj jutro.' });
      if (r.reason === 'exists') return reply.code(409).send({ error: 'Konto z tym adresem już istnieje' });
      return reply.code(410).send({ error: LINK_INVALID });
    }
    // Hasło z maila nie omija weryfikacji dwuetapowej
    if (r.user.totp_enabled) {
      clearSession(reply);
      twoFactor.setPending(reply, r.user);
      return { ok: false, twoFactor: true };
    }
    await markLogin(r.user.id);
    setSession(reply, r.user);
    return { ok: true };
  });

  // Drugi krok logowania: kod z aplikacji uwierzytelniającej albo kod zapasowy
  app.post<{ Body: { code?: string; remember?: boolean } }>('/api/login/2fa', async (req, reply) => {
    const user = await twoFactor.pendingUser(req);
    if (!user) return reply.code(401).send({ error: 'Sesja logowania wygasła. Wpisz e-mail i hasło jeszcze raz.', expired: true });
    const r = await twoFactor.tryCode(user.id, String(req.body?.code ?? ''));
    if (r === 'locked') return reply.code(429).send({ error: TOO_MANY_CODES });
    if (r === 'wrong') return reply.code(401).send({ error: 'Nieprawidłowy kod' });
    twoFactor.clearPending(reply);
    if (req.body?.remember) await twoFactor.setTrusted(reply, user);
    await markLogin(user.id);
    setSession(reply, user);
    return { ok: true, usedBackupCode: r.kind === 'backup', backupCodesLeft: r.backupLeft };
  });

  app.post('/api/logout', async (req, reply) => { await revokeSession(req, reply); return { ok: true }; });

  // ?lang= to język interfejsu: w nim wysyłamy maile o koncie
  app.get<{ Querystring: { lang?: string } }>('/api/me', async (req) => {
    const u = await currentUser(req);
    if (!u) return { loggedIn: false, teslaConfigured: !!config.tesla.clientId };
    const { lang } = req.query;
    if (lang === 'pl' || lang === 'en') await query('UPDATE users SET lang=$2 WHERE id=$1 AND lang IS DISTINCT FROM $2', [u.id, lang]);
    // Osoba z firmy: kogo auta ogląda. owner = null, gdy firma nie ma już wersji dla firm
    const owner = await fleetOwner(u);
    return {
      loggedIn: true,
      user: { id: u.id, email: u.email, name: u.name, isAdmin: u.is_admin, mustChangePassword: u.must_change_password, twoFactor: u.totp_enabled,
        locationConsent: u.location_consent, fleet: u.fleet_role ? !!owner : await fleetVisible(u),
        // Ceny pokazujemy przed włączeniem floty, bo zmienia ona cennik abonamentu
        fleetSelf: await fleetSelfService(u) ? { tiers: FLEET_TIERS } : null,
        company: u.fleet_role ? { role: u.fleet_role, name: owner ? owner.name ?? owner.email : null } : null },
      trial: await getTrial(u.id),
      subscription: { available: !u.fleet_role && await subscriptionVisible(u), ...(await getAccess(u.id)) },
      teslaConnected: await hasTeslaAccount(owner?.id ?? u.id),
      teslaReconnect: await needsReconnect(u.id),
      teslaConfigured: !!config.tesla.clientId,
      keyUrl: virtualKeyUrl(),
    };
  });

  // Połączenie konta Tesli (OAuth). Wymaga zalogowania do aplikacji; tokeny trafiają do zalogowanego użytkownika.
  // ?superchargers=1 prosi dodatkowo o historię Superchargerów; zwykłe ponowne połączenie zachowuje wcześniejszą zgodę.
  app.get<{ Querystring: { superchargers?: string } }>('/auth/tesla', async (req, reply) => {
    const user = await currentUser(req);
    if (!user) return reply.redirect('/');
    if (user.fleet_owner_id) return reply.redirect('/'); // osoba z firmy nie podłącza aut
    const asked = req.query.superchargers === '1';
    const charging = asked || (await hasChargingConsent(user.id));
    const state = randomBytes(16).toString('hex') + (asked ? '-sc' : '');
    reply.setCookie('tesla_oauth_state', state, { path: '/auth/tesla', httpOnly: true, sameSite: 'lax', maxAge: 600, secure: config.publicUrl.startsWith('https') });
    return reply.redirect(authorizeUrl(state, { charging }));
  });

  app.get<{ Querystring: { code?: string; state?: string; error?: string } }>('/auth/tesla/callback', async (req, reply) => {
    const user = await currentUser(req);
    if (!user) return reply.redirect('/');
    if (user.fleet_owner_id) return reply.redirect('/');
    const { code, state, error } = req.query;
    const fromCharges = !!state?.endsWith('-sc') && state === req.cookies.tesla_oauth_state;
    if (error && fromCharges) return reply.redirect('/charges?superchargers=denied');
    if (error) return reply.redirect(`/settings?tesla_error=${encodeURIComponent(error)}`);
    if (!code || !state || state !== req.cookies.tesla_oauth_state) return reply.code(400).send('Nieprawidłowy stan OAuth');
    reply.clearCookie('tesla_oauth_state', { path: '/auth/tesla' });
    try { await exchangeCode(user.id, code); } catch (e) {
      if (!(e instanceof WrongTeslaAccount)) throw e;
      return reply.redirect(fromCharges ? '/charges?superchargers=account' : '/settings?tesla=account');
    }
    let taken = 0;
    try { taken = (await syncVehicles(user.id)).filter((v) => v.taken).length; } catch (e) { req.log.error(e); }
    const granted = await hasChargingScope(user.id);
    if (granted && fromCharges) await giveChargingConsent(user.id);
    // Historia pobiera się w tle, strona Ładowania pokazuje postęp
    if (granted && (await hasChargingConsent(user.id))) syncSuperchargers(user.id).catch((e) => req.log.warn(e));
    if (fromCharges) return reply.redirect(`/charges?superchargers=${granted ? 'ok' : 'denied'}`);
    return reply.redirect(`/settings?tesla=ok${taken ? `&taken=${taken}` : ''}`);
  });
}

/** Konto zalogowanego użytkownika (w zabezpieczonej części API). */
export async function accountRoutes(app: FastifyInstance) {
  /** Hasło wpisane dla potwierdzenia, z limitem błędnych prób na konto (liczonym przed sprawdzeniem). */
  const passwordOk = async (id: number, pw: unknown) => {
    if (!confirmPerUser.hit(String(id)).ok) throw new HttpError(429, TOO_MANY);
    const row = (await query<{ password_hash: string }>('SELECT password_hash FROM users WHERE id=$1', [id])).rows[0];
    const ok = !!row && (await verifyPassword(String(pw ?? ''), row.password_hash));
    if (ok) confirmPerUser.reset(String(id));
    return ok;
  };

  app.post<{ Body: { current?: string; password?: string } }>('/api/account/password', async (req, reply) => {
    const { current, password } = req.body ?? {};
    if (typeof password !== 'string' || password.length < MIN_PASSWORD) return reply.code(400).send({ error: `Nowe hasło musi mieć co najmniej ${MIN_PASSWORD} znaków` });
    if (password.length > 200) return reply.code(400).send({ error: 'Hasło jest za długie' });
    if (!(await passwordOk(req.user.id, current))) return reply.code(400).send({ error: 'Obecne hasło jest nieprawidłowe' });
    if (current === password) return reply.code(400).send({ error: 'Nowe hasło musi być inne niż obecne' });
    const u = await setPassword(req.user.id, password, false);
    // Inne urządzenia zostają wylogowane, to zostaje zalogowane
    setSession(reply, u);
    return { ok: true };
  });

  app.patch<{ Body: { name?: string } }>('/api/account', async (req) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 80) : undefined;
    if (name !== undefined) await query('UPDATE users SET name=$2 WHERE id=$1', [req.user.id, name || null]);
    return { ok: true };
  });

  // Zmiana e-maila, którym się logujesz (wymaga obecnego hasła)
  app.post<{ Body: { email?: string; current?: string } }>('/api/account/email', async (req, reply) => {
    const email = normEmail(String(req.body?.email ?? ''));
    if (!validEmail(email)) return reply.code(400).send({ error: 'Podaj poprawny adres e-mail' });
    if (!(await passwordOk(req.user.id, req.body?.current))) return reply.code(400).send({ error: 'Hasło jest nieprawidłowe' });
    const taken = await query('SELECT 1 FROM users WHERE lower(email)=$1 AND id<>$2', [email, req.user.id]);
    if (taken.rowCount) return reply.code(409).send({ error: 'Ten adres ma już inne konto' });
    await query('UPDATE users SET email=$2, email_verified_at=NULL WHERE id=$1', [req.user.id, email]);
    await query('DELETE FROM account_links WHERE user_id=$1', [req.user.id]);
    return { ok: true, email };
  });

  // --- Klucze publicznego API (/api/v1) ---
  app.get('/api/account/api-keys', async (req) => ({ keys: await listKeys(req.user.id), scopes: SCOPES, maxKeys: MAX_KEYS, expiryDays: EXPIRY_DAYS }));
  app.post<{ Body: { name?: string; scopes?: unknown; expires_days?: number | null; current?: string } }>('/api/account/api-keys', async (req, reply) => {
    const b = req.body ?? {};
    const name = typeof b.name === 'string' ? b.name.trim() : '';
    if (!name || name.length > 60) return reply.code(400).send({ error: 'Podaj nazwę klucza (do 60 znaków)' });
    const scopes = Array.isArray(b.scopes) ? [...new Set(b.scopes)] : [];
    if (!scopes.length || !scopes.every(isScope)) return reply.code(400).send({ error: 'Wybierz co najmniej jeden zakres' });
    const expiresDays = b.expires_days ?? null;
    if (expiresDays !== null && !(EXPIRY_DAYS as readonly number[]).includes(expiresDays)) return reply.code(400).send({ error: 'Nieprawidłowa data ważności' });
    // Hasło chroni przed tym, by przejęta sesja (np. niewylogowany komputer) dała trwały dostęp do danych
    if (!(await passwordOk(req.user.id, b.current))) return reply.code(400).send({ error: 'Hasło jest nieprawidłowe' });
    if ((await activeKeyCount(req.user.id)) >= MAX_KEYS) return reply.code(400).send({ error: `Możesz mieć najwyżej ${MAX_KEYS} aktywnych kluczy` });
    return createKey(req.user.id, { name, scopes, expiresDays });
  });
  app.delete<{ Params: { id: string } }>('/api/account/api-keys/:id', async (req, reply) => {
    const ok = await revokeKey(req.user.id, Number(req.params.id) || 0);
    return ok ? { ok: true } : reply.code(404).send({ error: 'Nie ma takiego klucza' });
  });

  // --- Weryfikacja dwuetapowa ---
  app.get('/api/account/2fa', async (req) => twoFactor.status(req.user.id));

  // Włączanie, krok 1: hasło, potem kod QR do zeskanowania w aplikacji
  app.post<{ Body: { current?: string } }>('/api/account/2fa/setup', async (req, reply) => {
    if (req.user.totp_enabled) return reply.code(409).send({ error: 'Weryfikacja dwuetapowa jest już włączona' });
    if (!(await passwordOk(req.user.id, req.body?.current))) return reply.code(400).send({ error: 'Hasło jest nieprawidłowe' });
    return twoFactor.startSetup(req.user);
  });

  // Włączanie, krok 2: pierwszy kod z aplikacji; w odpowiedzi kody zapasowe (widoczne tylko teraz)
  app.post<{ Body: { code?: string } }>('/api/account/2fa/enable', async (req, reply) => {
    if (req.user.totp_enabled) return reply.code(409).send({ error: 'Weryfikacja dwuetapowa jest już włączona' });
    if (!enablePerUser.hit(String(req.user.id)).ok) return reply.code(429).send({ error: TOO_MANY_CODES });
    const codes = await twoFactor.confirmSetup(req.user.id, String(req.body?.code ?? ''));
    if (!codes) return reply.code(400).send({ error: 'Nieprawidłowy kod. Sprawdź, czy zegar w telefonie jest ustawiony automatycznie.' });
    return { backupCodes: codes };
  });

  // Nowe kody zapasowe (stare przestają działać); wymaga kodu z aplikacji
  app.post<{ Body: { code?: string } }>('/api/account/2fa/backup-codes', async (req, reply) => {
    if (!req.user.totp_enabled) return reply.code(400).send({ error: 'Weryfikacja dwuetapowa jest wyłączona' });
    const r = await twoFactor.tryCode(req.user.id, String(req.body?.code ?? ''));
    if (r === 'locked') return reply.code(429).send({ error: TOO_MANY_CODES });
    if (r === 'wrong' || r.kind !== 'totp') return reply.code(400).send({ error: 'Nieprawidłowy kod z aplikacji' });
    return { backupCodes: await twoFactor.newCodes(req.user.id) };
  });

  // Wyłączenie: hasło i kod (z aplikacji albo zapasowy)
  app.post<{ Body: { current?: string; code?: string } }>('/api/account/2fa/disable', async (req, reply) => {
    if (!req.user.totp_enabled) return { ok: true };
    if (!(await passwordOk(req.user.id, req.body?.current))) return reply.code(400).send({ error: 'Hasło jest nieprawidłowe' });
    const r = await twoFactor.tryCode(req.user.id, String(req.body?.code ?? ''));
    if (r === 'locked') return reply.code(429).send({ error: TOO_MANY_CODES });
    if (r === 'wrong') return reply.code(400).send({ error: 'Nieprawidłowy kod' });
    await twoFactor.disable(req.user.id);
    return { ok: true };
  });

  // Odłączenie konta Tesli: auta przestają wysyłać telemetrię, tokeny są usuwane.
  // Historia aut zostaje, chyba że użytkownik poprosi o jej usunięcie (?deleteHistory=1).
  app.delete<{ Querystring: { deleteHistory?: string } }>('/api/tesla', async (req) => {
    const telemetry = (await hasTeslaAccount(req.user.id)) ? await removeTelemetry(req.user.id, req.vins) : { removed: 0, failed: 0 };
    await disconnectTesla(req.user.id);
    const deleteHistory = req.query.deleteHistory === '1';
    // Nawet gdy Tesla nie wyłączyła wysyłania, bez połączonego konta nie zapisujemy już żadnych danych tych aut
    for (const vin of req.vins) await stopTracking(vin);
    if (deleteHistory) forgetVehicles(await deleteVehicles(req.user.id));
    return { ok: true, telemetry, deletedHistory: deleteHistory };
  });

  // --- Prywatność ---

  // Zgoda na zapis lokalizacji aut (wyrażana na ekranie po zalogowaniu, zmieniana w Ustawieniach)
  app.put<{ Body: { consent?: boolean; deleteHistory?: boolean } }>('/api/account/location-consent', async (req, reply) => {
    if (typeof req.body?.consent !== 'boolean') return reply.code(400).send({ error: 'Brak decyzji o zgodzie' });
    const vins = await setLocationConsent(req.user.id, req.body.consent);
    if (!req.body.consent) {
      dropLocation(vins);
      if (req.body.deleteHistory) await deleteLocationHistory(req.user.id);
    }
    return { ok: true, consent: req.body.consent };
  });

  // Eksport wszystkich danych konta (plik JSON). Najwyżej raz na 30 s na konto.
  const lastExport = new Map<number, number>();
  app.get('/api/account/export', async (req, reply) => {
    const last = lastExport.get(req.user.id) ?? 0;
    if (Date.now() - last < 30_000) return reply.code(429).send({ error: 'Eksport trwa lub przed chwilą się zakończył. Spróbuj za pół minuty.' });
    lastExport.set(req.user.id, Date.now());
    const day = new Date().toISOString().slice(0, 10);
    reply
      .header('content-type', 'application/json; charset=utf-8')
      .header('content-disposition', `attachment; filename="iskra-moje-dane-${day}.json"`)
      .header('cache-control', 'no-store');
    return reply.send(Readable.from(exportUserData(req.user.id, req.vins)));
  });

  // Usunięcie własnego konta: hasło (i kod 2FA, jeśli włączona). Auta przestają wysyłać dane, cała historia znika.
  app.post<{ Body: { current?: string; code?: string } }>('/api/account/delete', async (req, reply) => {
    if (!(await passwordOk(req.user.id, req.body?.current))) return reply.code(400).send({ error: 'Hasło jest nieprawidłowe' });
    if (req.user.totp_enabled) {
      const r = await twoFactor.tryCode(req.user.id, String(req.body?.code ?? ''));
      if (r === 'locked') return reply.code(429).send({ error: TOO_MANY_CODES });
      if (r === 'wrong') return reply.code(400).send({ error: 'Nieprawidłowy kod weryfikacji dwuetapowej' });
    }
    if (req.user.is_admin) {
      const others = await query('SELECT 1 FROM users WHERE is_admin AND NOT disabled AND id<>$1', [req.user.id]);
      if (!others.rowCount) return reply.code(400).send({ error: 'Jesteś jedynym administratorem. Najpierw nadaj uprawnienia administratora innemu kontu.' });
    }
    if (await hasTeslaAccount(req.user.id)) await removeTelemetry(req.user.id, req.vins);
    forgetVehicles(await deleteUser(req.user.id));
    clearSession(reply);
    return { ok: true };
  });
}
