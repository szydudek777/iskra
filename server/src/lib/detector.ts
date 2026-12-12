import type { Snapshot } from './telemetry.js';

/**
 * Maszyna stanów wykrywająca jazdy i sesje ładowania na podstawie kolejnych
 * migawek stanu auta. Czysta logika (bez bazy), więc łatwo ją testować.
 */
export type DetectorEvent =
  | { type: 'drive_start'; ts: Date; snap: Snapshot }
  | { type: 'drive_end'; ts: Date; snap: Snapshot; reason: 'parked' | 'timeout' }
  | { type: 'charge_start'; ts: Date; snap: Snapshot }
  | { type: 'charge_end'; ts: Date; snap: Snapshot; reason: 'finished' | 'timeout' };

export interface DetectorOptions {
  /** Po tylu ms bez danych uznajemy jazdę/ładowanie za zakończone */
  timeoutMs: number;
  /** Prędkość (km/h), powyżej której auto uznajemy za jadące, gdy brak biegu */
  movingSpeedKmh: number;
}

const DEFAULTS: DetectorOptions = { timeoutMs: 15 * 60_000, movingSpeedKmh: 3 };

export class TripDetector {
  driving = false;
  charging = false;
  lastTs: Date | null = null;
  lastSnap: Snapshot | null = null;
  private opts: DetectorOptions;

  constructor(opts: Partial<DetectorOptions> = {}, initial?: { driving?: boolean; charging?: boolean }) {
    this.opts = { ...DEFAULTS, ...opts };
    this.driving = initial?.driving ?? false;
    this.charging = initial?.charging ?? false;
  }

  update(ts: Date, snap: Snapshot): DetectorEvent[] {
    const events: DetectorEvent[] = [];
    // Zbyt długa przerwa w danych zamyka trwające sesje z datą ostatniego odczytu
    events.push(...this.tick(ts));

    const inMotionGear = snap.gear === 'D' || snap.gear === 'R' || snap.gear === 'N';
    const moving = inMotionGear || (snap.gear === null && (snap.speedKmh ?? 0) > this.opts.movingSpeedKmh);

    if (!this.driving && moving) {
      this.driving = true;
      events.push({ type: 'drive_start', ts, snap });
    } else if (this.driving && snap.gear === 'P') {
      this.driving = false;
      events.push({ type: 'drive_end', ts, snap, reason: 'parked' });
    }

    const isCharging = snap.charge === 'charging' || snap.charge === 'starting';
    const chargeOver = snap.charge === 'complete' || snap.charge === 'stopped' || snap.charge === 'disconnected' || snap.charge === 'nopower';
    if (!this.charging && isCharging) {
      this.charging = true;
      events.push({ type: 'charge_start', ts, snap });
    } else if (this.charging && chargeOver) {
      this.charging = false;
      events.push({ type: 'charge_end', ts, snap, reason: 'finished' });
    }

    this.lastTs = ts;
    this.lastSnap = snap;
    return events;
  }

  /** Wywoływane okresowo; zamyka sesje, gdy auto przestało wysyłać dane. */
  tick(now: Date): DetectorEvent[] {
    const events: DetectorEvent[] = [];
    if (!this.lastTs || !this.lastSnap) return events;
    if (now.getTime() - this.lastTs.getTime() < this.opts.timeoutMs) return events;
    if (this.driving) {
      this.driving = false;
      events.push({ type: 'drive_end', ts: this.lastTs, snap: this.lastSnap, reason: 'timeout' });
    }
    if (this.charging) {
      this.charging = false;
      events.push({ type: 'charge_end', ts: this.lastTs, snap: this.lastSnap, reason: 'timeout' });
    }
    return events;
  }
}
