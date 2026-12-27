/**
 * Postoje auta: kiedy zaparkowane auto spało, a kiedy było wybudzone, i ile baterii ubyło.
 * Postój to czas między końcem jednej aktywności (jazda, ładowanie) a początkiem następnej.
 */

export interface Activity { start: Date; end: Date; socStart: number | null; socEnd: number | null }
export interface ConnEvent { ts: Date; online: boolean }

export interface IdlePeriod {
  start: Date; end: Date; hours: number; ongoing: boolean;
  socStart: number | null; socEnd: number | null;
  lossPct: number | null; lossKwh: number | null; lossKm: number | null; pctPerDay: number | null;
  asleepHours: number; awakeHours: number; unknownHours: number;
}
export interface IdleDay { day: string; asleepHours: number; awakeHours: number; unknownHours: number; lossPct: number | null; lossKm: number | null }
export interface IdleSummary {
  parkedHours: number; asleepHours: number; awakeHours: number; unknownHours: number;
  asleepShare: number | null; pctPerDay: number | null; kmPerDay: number | null; kwhPerDay: number | null; totalLossKwh: number | null;
}

/** Krótsze postoje pomijamy w liczeniu ubytku – SoC raportowany z dokładnością ok. 0,5 %, więc szum przeważa. */
export const MIN_DRAIN_HOURS = 2;
const SLOT_MS = 5 * 60_000;
const H = 3_600_000;

// Tworzenie formatera jest drogie, a dzień liczymy tysiące razy na raport
const dayFormats = new Map<string, Intl.DateTimeFormat>();

function dayKey(ts: number, tz: string) {
  let f = dayFormats.get(tz);
  if (!f) dayFormats.set(tz, f = new Intl.DateTimeFormat('sv-SE', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }));
  return f.format(ts);
}

/** Stan połączenia w chwili t: true/false albo null, gdy nie mamy jeszcze żadnego zdarzenia. */
function onlineAt(events: ConnEvent[], t: number): boolean | null {
  let lo = 0, hi = events.length - 1, ans: boolean | null = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (events[mid].ts.getTime() <= t) { ans = events[mid].online; lo = mid + 1; } else hi = mid - 1;
  }
  return ans;
}

export function analyzeIdle(opts: {
  activities: Activity[]; events: ConnEvent[]; from: Date; to: Date;
  currentSoc: number | null; batteryKwh: number | null; whPerKm: number | null; tz?: string;
}): { periods: IdlePeriod[]; days: IdleDay[]; summary: IdleSummary } {
  const tz = opts.tz ?? 'Europe/Warsaw';
  const from = opts.from.getTime(), to = opts.to.getTime();
  const events = [...opts.events].sort((a, b) => a.ts.getTime() - b.ts.getTime());
  const acts = [...opts.activities].sort((a, b) => a.start.getTime() - b.start.getTime());
  const kwh = opts.batteryKwh && opts.batteryKwh > 0 ? opts.batteryKwh : null;
  const wh = opts.whPerKm && opts.whPerKm > 0 ? opts.whPerKm : null;

  // Scalamy nakładające się aktywności (np. ładowanie zaraz po jeździe)
  const merged: Activity[] = [];
  for (const a of acts) {
    const last = merged.at(-1);
    if (last && a.start.getTime() <= last.end.getTime()) {
      if (a.end.getTime() >= last.end.getTime()) { last.end = a.end; last.socEnd = a.socEnd; }
    } else merged.push({ ...a });
  }

  const raw: { start: number; end: number; socStart: number | null; socEnd: number | null; ongoing: boolean }[] = [];
  for (let i = 0; i < merged.length; i++) {
    const a = merged[i], next = merged[i + 1];
    const start = a.end.getTime();
    const end = next ? next.start.getTime() : to;
    if (end <= start || end <= from || start >= to) continue;
    raw.push({ start, end: Math.min(end, to), socStart: a.socEnd, socEnd: next ? next.socStart : opts.currentSoc, ongoing: !next });
  }

  const days = new Map<string, IdleDay>();
  const dayOf = (k: string) => {
    let d = days.get(k);
    if (!d) days.set(k, (d = { day: k, asleepHours: 0, awakeHours: 0, unknownHours: 0, lossPct: null, lossKm: null }));
    return d;
  };

  const periods: IdlePeriod[] = raw.map((p) => {
    const hours = (p.end - p.start) / H;
    let lossPct: number | null = null;
    if (p.socStart !== null && p.socEnd !== null && hours >= MIN_DRAIN_HOURS) {
      const l = p.socStart - p.socEnd;
      // Wzrost SoC o więcej niż szum oznacza niezarejestrowane ładowanie – taki postój pomijamy
      if (l > -1) lossPct = Math.max(0, l);
    }
    const lossKwh = lossPct !== null && kwh ? (lossPct / 100) * kwh : null;
    const lossKm = lossKwh !== null && wh ? (lossKwh * 1000) / wh : null;

    let asleep = 0, awake = 0, unknown = 0;
    const s = Math.max(p.start, from);
    for (let t = s; t < p.end; t += SLOT_MS) {
      const len = Math.min(SLOT_MS, p.end - t) / H;
      const st = onlineAt(events, t + Math.min(SLOT_MS, p.end - t) / 2);
      const d = dayOf(dayKey(t, tz));
      if (st === null) { unknown += len; d.unknownHours += len; }
      else if (st) { awake += len; d.awakeHours += len; }
      else { asleep += len; d.asleepHours += len; }
      // Ubytek rozkładamy na dni proporcjonalnie do czasu postoju
      if (lossPct !== null) {
        const share = len / hours;
        d.lossPct = (d.lossPct ?? 0) + lossPct * share;
        if (lossKm !== null) d.lossKm = (d.lossKm ?? 0) + lossKm * share;
      }
    }
    return {
      start: new Date(p.start), end: new Date(p.end), hours, ongoing: p.ongoing, socStart: p.socStart, socEnd: p.socEnd,
      lossPct, lossKwh, lossKm, pctPerDay: lossPct !== null ? (lossPct / hours) * 24 : null,
      asleepHours: asleep, awakeHours: awake, unknownHours: unknown,
    };
  });

  const sum = (f: (p: IdlePeriod) => number) => periods.reduce((a, p) => a + f(p), 0);
  const valid = periods.filter((p) => p.lossPct !== null);
  const validHours = valid.reduce((a, p) => a + p.hours, 0);
  const lossPct = valid.reduce((a, p) => a + (p.lossPct ?? 0), 0);
  const lossKwh = kwh ? (lossPct / 100) * kwh : null;
  const asleepHours = sum((p) => p.asleepHours), awakeHours = sum((p) => p.awakeHours);
  const summary: IdleSummary = {
    parkedHours: sum((p) => p.hours), asleepHours, awakeHours, unknownHours: sum((p) => p.unknownHours),
    asleepShare: asleepHours + awakeHours > 0 ? asleepHours / (asleepHours + awakeHours) : null,
    pctPerDay: validHours > 0 ? (lossPct / validHours) * 24 : null,
    kwhPerDay: validHours > 0 && lossKwh !== null ? (lossKwh / validHours) * 24 : null,
    kmPerDay: validHours > 0 && lossKwh !== null && wh ? ((lossKwh * 1000) / wh / validHours) * 24 : null,
    totalLossKwh: lossKwh,
  };

  return { periods: periods.reverse(), days: [...days.values()].sort((a, b) => a.day.localeCompare(b.day)), summary };
}

/** Dni postojów zsumowane po miesiącach (klucz RRRR-MM), do wykresu dłuższego okresu. */
export function groupIdleByMonth(days: IdleDay[]): IdleDay[] {
  const out = new Map<string, IdleDay>();
  for (const d of days) {
    const k = d.day.slice(0, 7);
    const m = out.get(k) ?? { day: k, asleepHours: 0, awakeHours: 0, unknownHours: 0, lossPct: null, lossKm: null };
    m.asleepHours += d.asleepHours; m.awakeHours += d.awakeHours; m.unknownHours += d.unknownHours;
    if (d.lossPct !== null) m.lossPct = (m.lossPct ?? 0) + d.lossPct;
    if (d.lossKm !== null) m.lossKm = (m.lossKm ?? 0) + d.lossKm;
    out.set(k, m);
  }
  return [...out.values()].sort((a, b) => a.day.localeCompare(b.day));
}
