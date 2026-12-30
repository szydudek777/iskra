import { config } from '../config.js';
import { query } from '../db.js';
import { forgetVehicles, live, stopTracking } from '../ingest.js';
import { HttpError } from './access.js';
import { mailConfigured, saleMail, trySendMail, type MailLang } from './mail.js';
import { forgetConsentCache } from './privacy.js';
import { isSold, realVin, soldId } from './soldVin.js';
import { configureTelemetry, removeTelemetry } from './telemetryConfig.js';
import { FleetError, hasTeslaAccount, listTeslaVehicles, TokenError } from './tesla.js';
import { startTrial } from './trial.js';
import { deleteVehicle, inTx, moveVinTx, purgeVinsTx } from './users.js';

/**
 * Sprzedaż auta: oznaczenie „sprzedane”, codzienne sprawdzanie, czy auto jest jeszcze na koncie Tesli właściciela,
 * i przejęcie auta przez nowego właściciela (z pustą historią).
 */

/** Auto musi zniknąć z listy Tesli dwa razy w takim odstępie, żeby jedna pomyłka Tesli nie wstrzymała zapisu danych. */
const CONFIRM_MINUTES = 50;
const CHECK_HOURS = 23;

export interface SyncedVehicle { vin: string; name: string | null; /** Należy do innego konta w Milevie */ taken: boolean; /** Oznaczone przez tego użytkownika jako sprzedane */ sold: boolean }

/** Przenosi auto z historią pod identyfikator sprzedanego auta. Zwraca go albo null, gdy auta już nie ma. */
async function archive(vin: string, auto: boolean): Promise<string | null> {
  await stopTracking(vin);
  live.emit('released', vin);
  const id = soldId(vin);
  const done = await inTx(async (c) => {
    if (!(await c.query('SELECT 1 FROM vehicles WHERE vin=$1 FOR UPDATE', [vin])).rowCount) return false;
    await moveVinTx(c, vin, id);
    await c.query(
      `UPDATE vehicles SET sold_at=now(), sold_auto=$2, in_fleet=false, sale_mail_at = CASE WHEN $2 THEN sale_mail_at ELSE now() END WHERE vin=$1`, [id, auto]);
    return true;
  });
  forgetVehicles([vin]);
  forgetConsentCache([vin]);
  return done ? id : null;
}

/** „Sprzedałem auto”: auto przestaje wysyłać dane, a VIN jest wolny dla nowego właściciela. Historia zostaje albo znika. */
export async function markSold(userId: number, vin: string, deleteHistory: boolean): Promise<{ vin: string | null; telemetryOff: boolean }> {
  let telemetryOff = true;
  if (!isSold(vin)) {
    telemetryOff = (await removeTelemetry(userId, [vin])).failed === 0;
    if (!deleteHistory) return { vin: await archive(vin, false), telemetryOff };
    await stopTracking(vin);
    live.emit('released', vin);
  } else if (!deleteHistory) return { vin, telemetryOff };
  await deleteVehicle(vin);
  forgetVehicles([vin]);
  forgetConsentCache([vin]);
  return { vin: null, telemetryOff };
}

/** Cofnięcie „Sprzedałem auto” (pomyłka albo auto odkupione): tylko gdy Tesla nadal pokazuje auto na koncie. */
export async function undoSold(userId: number, id: string): Promise<{ vin: string; telemetry: boolean }> {
  if (!isSold(id)) throw new HttpError(409, 'To auto nie jest oznaczone jako sprzedane');
  const vin = realVin(id);
  if (!(await hasTeslaAccount(userId))) throw new HttpError(409, 'Najpierw połącz konto Tesli');
  if (!(await listTeslaVehicles(userId)).some((v) => v.vin === vin)) throw new HttpError(409, 'Tesla nie pokazuje tego auta na Twoim koncie');
  await inTx(async (c) => {
    if (!(await c.query('SELECT 1 FROM vehicles WHERE vin=$1 FOR UPDATE', [id])).rowCount) throw new HttpError(404, 'Nie znaleziono auta');
    if ((await c.query('SELECT 1 FROM vehicles WHERE vin=$1', [vin])).rowCount) throw new HttpError(409, 'To auto jest już w Milevie na innym koncie albo dodane ponownie na Twoim');
    // Pod wolnym numerem mogły zostać pojedyncze wpisy bez auta
    await purgeVinsTx(c, [vin]);
    await moveVinTx(c, id, vin);
    await c.query(
      'UPDATE vehicles SET sold_at=NULL, sold_auto=false, in_fleet=true, missing_seen_at=NULL, missing_since=NULL, sale_mail_at=NULL WHERE vin=$1', [vin]);
  });
  forgetConsentCache([vin]);
  return { vin, telemetry: await resumeTelemetry(userId, [vin]) };
}

async function resumeTelemetry(userId: number, vins: string[]): Promise<boolean> {
  try {
    const r = await configureTelemetry(userId, vins);
    return (r.response?.updated_vehicles ?? 0) > 0;
  } catch (e) {
    console.warn('ponowne włączanie telemetrii', (e as Error).message);
    return false;
  }
}

/** Porównuje auta użytkownika z listą Tesli: brakujące (potwierdzone dwa razy) przestajemy zapisywać, a te, które wróciły, włączamy ponownie. */
async function reconcile(userId: number, onTesla: Set<string>, now: Date) {
  const cars = (await query<{ vin: string; missing_since: Date | null; missing_seen_at: Date | null }>(
    'SELECT vin, missing_since, missing_seen_at FROM vehicles WHERE user_id=$1 AND sold_at IS NULL', [userId])).rows;
  const back: string[] = [];
  for (const car of cars) {
    if (onTesla.has(car.vin)) {
      if (!car.missing_seen_at && !car.missing_since) continue;
      await query('UPDATE vehicles SET missing_seen_at=NULL, missing_since=NULL, sale_mail_at=NULL WHERE vin=$1', [car.vin]);
      if (car.missing_since) back.push(car.vin);
    } else if (!car.missing_seen_at) {
      await query('UPDATE vehicles SET missing_seen_at=$2 WHERE vin=$1', [car.vin, now]);
    } else if (!car.missing_since && now.getTime() - car.missing_seen_at.getTime() >= CONFIRM_MINUTES * 60_000) {
      await query('UPDATE vehicles SET missing_since=$2 WHERE vin=$1', [car.vin, now]);
      await stopTracking(car.vin);
      await removeTelemetry(userId, [car.vin]);
      console.log('auto zniknęło z konta Tesli, wstrzymano zapis danych: konto', userId);
    }
  }
  if (back.length) {
    forgetVehicles(back, 0);
    await resumeTelemetry(userId, back);
  }
}

/**
 * Czy auto przypisane do konta innego użytkownika można oddać temu, kto właśnie je dodaje.
 * Dopóki Tesla pokazuje je u poprzedniego użytkownika, zostaje u niego. Gdy nie da się tego sprawdzić
 * (konto odłączone albo cofnięty dostęp), oddajemy je tylko właścicielowi, a nie osobie z udostępnionym dostępem.
 */
async function released(vin: string, holder: number, byOwner: boolean): Promise<boolean> {
  const car = (await query<{ missing_since: Date | null }>('SELECT missing_since FROM vehicles WHERE vin=$1', [vin])).rows[0];
  if (car?.missing_since) return true;
  if (!(await hasTeslaAccount(holder))) return byOwner;
  try {
    return !(await listTeslaVehicles(holder, { allowPaused: true })).some((v) => v.vin === vin);
  } catch (e) {
    const denied = e instanceof TokenError ? e.status < 500 && e.status !== 429 : e instanceof FleetError && e.status === 401;
    return denied && byOwner;
  }
}

/**
 * Pobiera listę aut z konta Tesli użytkownika i przypisuje je do niego. Okres próbny rusza, gdy na koncie jest choć jedno auto.
 * Auto innego użytkownika zostaje u niego (taken = true), chyba że zniknęło już z jego konta Tesli.
 */
export async function syncVehicles(userId: number): Promise<SyncedVehicle[]> {
  const list = await listTeslaVehicles(userId);
  const mineSold = new Set((await query<{ vin: string }>('SELECT vin FROM vehicles WHERE user_id=$1 AND sold_at IS NOT NULL', [userId])).rows.map((r) => realVin(r.vin)));
  const out: SyncedVehicle[] = [];
  for (const v of list) {
    const name = v.display_name?.trim() || null;
    const claim = async () => (await query<{ user_id: number | null }>(
      `INSERT INTO vehicles (vin, name, user_id) VALUES ($1, $2, $3)
       ON CONFLICT (vin) DO UPDATE SET
         name = CASE WHEN vehicles.user_id IS NULL OR vehicles.user_id = EXCLUDED.user_id THEN COALESCE(EXCLUDED.name, vehicles.name) ELSE vehicles.name END,
         user_id = COALESCE(vehicles.user_id, EXCLUDED.user_id)
       RETURNING user_id`, [v.vin, name, userId])).rows[0].user_id;
    // Sprzedane auto może być jeszcze przez chwilę na koncie Tesli: nie dodajemy go drugi raz
    const mine = !!(await query('SELECT 1 FROM vehicles WHERE vin=$1 AND user_id=$2', [v.vin, userId])).rowCount;
    if (mineSold.has(v.vin) && !mine) { out.push({ vin: v.vin, name, taken: false, sold: true }); continue; }
    let holder = await claim();
    if (holder !== null && holder !== userId && await released(v.vin, holder, v.access_type === 'OWNER')) {
      await archive(v.vin, true);
      holder = await claim();
    }
    await query('INSERT INTO vehicle_state (vin) VALUES ($1) ON CONFLICT DO NOTHING', [v.vin]);
    out.push({ vin: v.vin, name, taken: holder !== userId, sold: false });
  }
  if (out.some((v) => !v.taken && !v.sold)) await startTrial(userId);
  await reconcile(userId, new Set(list.map((v) => v.vin)), new Date());
  return out;
}

/** Raz na dobę dla każdego konta: czy jego auta są jeszcze na koncie Tesli. Zapytanie kosztuje ułamek grosza. */
export async function checkOwnership(now = new Date()): Promise<number> {
  const due = (await query<{ user_id: number }>(
    `SELECT a.user_id FROM tesla_accounts a JOIN users u ON u.id = a.user_id AND NOT u.paused
     WHERE EXISTS (SELECT 1 FROM vehicles v WHERE v.user_id = a.user_id AND v.sold_at IS NULL)
       AND (a.cars_checked_at IS NULL OR a.cars_checked_at < $1::timestamptz - make_interval(hours => $2)
         OR EXISTS (SELECT 1 FROM vehicles v WHERE v.user_id = a.user_id AND v.sold_at IS NULL AND v.missing_since IS NULL
                    AND v.missing_seen_at <= $1::timestamptz - make_interval(mins => $3) AND a.cars_checked_at <= v.missing_seen_at))`,
    [now, CHECK_HOURS, CONFIRM_MINUTES])).rows;
  for (const { user_id } of due) {
    // Zapis przed zapytaniem: konto z wygasłym połączeniem sprawdzamy raz na dobę, a nie co godzinę
    await query('UPDATE tesla_accounts SET cars_checked_at=$2 WHERE user_id=$1', [user_id, now]);
    try {
      await reconcile(user_id, new Set((await listTeslaVehicles(user_id)).map((v) => v.vin)), now);
    } catch (e) { console.warn('sprawdzanie aut na koncie Tesli', user_id, (e as Error).message.slice(0, 300)); }
  }
  return due.length;
}

/** Mail do właściciela auta, które zniknęło z konta Tesli (między 9 a 20 czasu polskiego, raz na auto). */
export async function sendSaleMails(now = new Date()): Promise<number> {
  const hour = Number(now.toLocaleString('en-GB', { timeZone: 'Europe/Warsaw', hour: '2-digit', hourCycle: 'h23' }));
  if (!mailConfigured() || hour < 9 || hour >= 20) return 0;
  const rows = (await query<{ vin: string; name: string | null; sold: boolean; email: string; lang: MailLang | null }>(
    `SELECT v.vin, coalesce(nullif(trim(v.name), ''), nullif(trim(s.state->>'VehicleName'), '')) AS name, v.sold_at IS NOT NULL AS sold, u.email, u.lang
     FROM vehicles v JOIN users u ON u.id = v.user_id LEFT JOIN vehicle_state s USING (vin)
     WHERE v.sale_mail_at IS NULL AND (v.sold_auto OR (v.missing_since IS NOT NULL AND v.sold_at IS NULL)) AND NOT u.disabled AND u.email LIKE '%@%'`)).rows;
  let sent = 0;
  for (const r of rows) {
    if (!(await trySendMail(r.email, saleMail(r.lang === 'en' ? 'en' : 'pl', r.name ?? `Tesla …${realVin(r.vin).slice(-6)}`, r.sold, config.publicUrl)))) continue;
    await query('UPDATE vehicles SET sale_mail_at=$2 WHERE vin=$1', [r.vin, now]);
    sent++;
  }
  return sent;
}
