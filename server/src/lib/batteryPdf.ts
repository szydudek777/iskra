/**
 * Raport baterii jako PDF (A4, dwie strony), po polsku albo angielsku.
 * Teksty są tutaj, a nie w tłumaczeniach frontendu, bo dokument powstaje na serwerze.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import { MIN_TREND_DAYS, type BatteryDoc } from './batteryDoc.js';

export type PdfLang = 'pl' | 'en';
const FONTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../assets/fonts');

const PL = {
  title: 'Raport baterii', made: 'utworzono {d}', vin: 'VIN {v}', odo: 'przebieg {v}',
  full: 'Pojemność przy 100%', fullSub: 'według komputera baterii (BMS)', fullEst: 'szacunek z energii i poziomu naładowania',
  range: 'Zasięg przy 100%', rangeSub: 'idealny, według auta',
  soh: 'Kondycja według Tesli', sohSub: 'ocena z {d}', sohSubNo: 'ocena Tesli', sohNone: 'Tesla nie podała oceny',
  cycles: 'Pełne cykle', cyclesSub: 'naładowano łącznie {v}',
  chart: 'Pojemność przy 100% w czasie', chartUnit: 'kWh, jeden odczyt na dzień', noChart: 'Wykres pojawi się, gdy auto prześle dane z co najmniej dwóch dni.',
  trend: 'Zmiana w okresie pomiarów',
  trendText: 'Pierwszy tydzień danych: {a}. Ostatni: {b}. Zmiana: {c} ({p}) w ciągu {n} dni.',
  trendRange: 'Zasięg przy 100% zmienił się z {a} na {b}.', trendRate: 'Średnie tempo: {v} na miesiąc.',
  trendShort: 'Historia pomiarów obejmuje {n} z {min} dni potrzebnych do oceny zmian. Raport pokazuje więc obecny stan baterii, bez trendu.',
  warranty: 'Gwarancja na baterię', wActive: 'Aktywna', wUpcoming: 'Jeszcze się nie zaczęła', wExpired: 'Wygasła',
  wUntil: 'do {d}', wOr: 'lub {v}', wLeft: 'Zostało: {v}.', wNone: 'Tesla nie podała danych o gwarancji. Sprawdź ją w aplikacji Tesla właściciela.',
  days: '{n} dni',
  p2: 'Ładowanie i eksploatacja', life: 'Od nowości', charged: 'Naładowano', dc: 'Szybkie ładowanie (DC)', dcSub: 'udział w całej energii', regen: 'Odzysk z hamowania', wh: 'Średnie zużycie',
  habits: 'Ładowania z ostatnich {n} dni', sessions: 'Liczba ładowań', sessionsSub: 'w tym szybkich: {n}', from: 'Średnio od', to: 'Średnio do', to100: 'Ładowania do 100%', noHabits: 'W tym okresie Mileva nie zapisała żadnego ładowania.',
  months: 'Miesiąc po miesiącu', month: 'Miesiąc', colFull: 'Pojemność', colRange: 'Zasięg 100%', colCharged: 'Naładowano', colDc: 'Udział DC',
  read: 'Jak czytać ten raport',
  readItems: [
    'Pojemność to energia, którą bateria mieści przy 100%. Podaje ją auto, a wahania o 1–2% między dniami to dokładność pomiaru.',
    'Bateria traci najwięcej w pierwszych latach, potem spadek zwykle zwalnia. Gwarancja Tesli obejmuje spadek pojemności poniżej 70%.',
  ],
  lfp: 'Bateria LFP: Tesla zaleca regularne ładowanie do 100%, więc częste pełne ładowania są tu prawidłowe.',
  nmc: 'Bateria NMC/NCA: na co dzień zaleca się limit ok. 80%. Pojedyncze ładowania do 100% przed trasą są w porządku.',
  source: 'Dane pochodzą z telemetrii auta i z serwisów Tesli. Mileva mierzy od {d}, więc wcześniejsza historia nie jest widoczna. Raport nie jest ekspertyzą techniczną. Mileva nie jest powiązana z Tesla, Inc.',
  sourceNoDate: 'Dane pochodzą z telemetrii auta i z serwisów Tesli. Raport nie jest ekspertyzą techniczną. Mileva nie jest powiązana z Tesla, Inc.',
  page: 'Strona {a} z {b}',
};
const EN: typeof PL = {
  title: 'Battery report', made: 'created {d}', vin: 'VIN {v}', odo: 'mileage {v}',
  full: 'Capacity at 100%', fullSub: 'from the battery computer (BMS)', fullEst: 'estimated from energy and charge level',
  range: 'Range at 100%', rangeSub: 'ideal, as shown by the car',
  soh: 'Health according to Tesla', sohSub: 'rated on {d}', sohSubNo: 'Tesla’s rating', sohNone: 'no rating from Tesla',
  cycles: 'Full cycles', cyclesSub: '{v} charged in total',
  chart: 'Capacity at 100% over time', chartUnit: 'kWh, one reading per day', noChart: 'The chart appears once the car has sent data on at least two days.',
  trend: 'Change over the measured period',
  trendText: 'First week of data: {a}. Latest: {b}. Change: {c} ({p}) over {n} days.',
  trendRange: 'Range at 100% went from {a} to {b}.', trendRate: 'Average rate: {v} per month.',
  trendShort: 'The history covers {n} of the {min} days needed to assess changes, so this report shows the current state of the battery without a trend.',
  warranty: 'Battery warranty', wActive: 'Active', wUpcoming: 'Not started yet', wExpired: 'Expired',
  wUntil: 'until {d}', wOr: 'or {v}', wLeft: 'Remaining: {v}.', wNone: 'Tesla did not provide warranty data. Check it in the owner’s Tesla app.',
  days: '{n} days',
  p2: 'Charging and use', life: 'Since new', charged: 'Charged', dc: 'Fast charging (DC)', dcSub: 'share of all energy', regen: 'Recovered by braking', wh: 'Average consumption',
  habits: 'Charges in the last {n} days', sessions: 'Number of charges', sessionsSub: 'fast charges: {n}', from: 'From, on average', to: 'To, on average', to100: 'Charges to 100%', noHabits: 'Mileva recorded no charges in this period.',
  months: 'Month by month', month: 'Month', colFull: 'Capacity', colRange: 'Range 100%', colCharged: 'Charged', colDc: 'DC share',
  read: 'How to read this report',
  readItems: [
    'Capacity is the energy the battery holds at 100%. The car reports it, and 1–2% swings between days are measurement accuracy.',
    'A battery loses the most in its first years, then the decline usually slows. Tesla’s warranty covers capacity falling below 70%.',
  ],
  lfp: 'LFP battery: Tesla recommends charging to 100% regularly, so frequent full charges are correct here.',
  nmc: 'NMC/NCA battery: a daily limit of about 80% is recommended. Occasional charges to 100% before a trip are fine.',
  source: 'Data comes from the car’s telemetry and Tesla’s services. Mileva has measured since {d}, so earlier history is not visible. This report is not a technical inspection. Mileva is not affiliated with Tesla, Inc.',
  sourceNoDate: 'Data comes from the car’s telemetry and Tesla’s services. This report is not a technical inspection. Mileva is not affiliated with Tesla, Inc.',
  page: 'Page {a} of {b}',
};
/** Opisy z numeru VIN (lib/vin.ts) po angielsku. */
const VIN_EN: Record<string, string> = {
  'jeden silnik, napęd na tył': 'single motor, rear-wheel drive', 'dwa silniki, Performance': 'dual motor, Performance',
  'dwa silniki, napęd na cztery koła': 'dual motor, all-wheel drive',
  'litowo-żelazowo-fosforanowa (LFP)': 'LFP battery', 'litowo-jonowa NMC/NCA': 'NMC/NCA battery',
};
const VIN_PL: Record<string, string> = { 'litowo-żelazowo-fosforanowa (LFP)': 'bateria LFP', 'litowo-jonowa NMC/NCA': 'bateria NMC/NCA' };

const INK = '#141A3A', MUTED = '#5A6184', LINE = '#DDE1F0', TILE = '#F4F6FC', NAVY = '#0E1433', BLUE = '#3F63E0';
const W = 595.28, M = 42, CW = W - 2 * M;

// Kształty znaku z web/src/components/brand.ts
const SKEW = Math.tan((-11 * Math.PI) / 180);
const WORD: [string, boolean][] = [
  ['M0 0h21v100h-21zM91 0h21v100h-21zM21 0L41 0L56 46L71 0L91 0L66 72L46 72Z', false], ['M126 0h21v100h-21z', false],
  ['M161 0L182 0L182 80L227 80L227 100L161 100Z', false], ['M241 0h21v100h-21zM262 0h45v20h-45zM262 40h37v20h-37zM262 80h45v20h-45z', true],
  ['M321 0L344 0L367 70L390 0L413 0L378 100L356 100Z', true], ['M427 100L467 0L473 0L453 100ZM497 100L477 0L483 0L523 100Z', false],
  ['M469.5 72L480.5 72L483 100L467 100ZM471.5 40L478.5 40L479.8 60L470.2 60ZM473.2 12L476.8 12L477.5 28L472.5 28Z', true],
];

const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ''));

export async function renderBatteryPdf(d: BatteryDoc, lang: PdfLang, opts: { fullVin?: string } = {}): Promise<Buffer> {
  const T = lang === 'en' ? EN : PL;
  // Domyślnie końcówka numeru; pełny VIN tylko wtedy, gdy właściciel zaznaczy to przy pobieraniu
  const vin = opts.fullVin ?? `…${d.vehicle.vin_last6}`;
  const loc = lang === 'en' ? 'en-GB' : 'pl-PL';
  const num = (v: number | null, digits = 0, unit = '', sign = false) => (v === null ? '–'
    : `${new Intl.NumberFormat(loc, { minimumFractionDigits: digits, maximumFractionDigits: digits, signDisplay: sign ? 'exceptZero' : 'auto' }).format(v)}${unit ? `\u00a0${unit}` : ''}`);
  const pct = (v: number | null, digits = 0, sign = false) => (v === null ? '–' : `${num(v, digits, '', sign)}%`);
  const date = (s: string | Date, o: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' }) =>
    new Date(s).toLocaleDateString(loc, { timeZone: 'Europe/Warsaw', ...o });
  const monthName = (m: string) => { const s = date(`${m}-15T12:00:00Z`, { month: 'long', year: 'numeric' }); return s.charAt(0).toUpperCase() + s.slice(1); };
  const vinText = (s: string) => (lang === 'en' ? VIN_EN[s] ?? s : VIN_PL[s] ?? s);

  const doc = new PDFDocument({ size: 'A4', margin: 0, info: { Title: `Mileva: ${T.title}`, Subject: `VIN ${vin}`, Author: 'Mileva', CreationDate: new Date(d.generated_at) }, lang: loc });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((ok, bad) => { doc.on('data', (c: Buffer) => chunks.push(c)); doc.on('end', () => ok(Buffer.concat(chunks))); doc.on('error', bad); });
  doc.registerFont('r', path.join(FONTS, 'Inter_400Regular.ttf')).registerFont('b', path.join(FONTS, 'Inter_600SemiBold.ttf')).registerFont('h', path.join(FONTS, 'SpaceGrotesk_600SemiBold.ttf'));

  const text = (s: string, x: number, y: number, o: { size?: number; font?: 'r' | 'b' | 'h'; color?: string; width?: number; align?: 'left' | 'right' | 'center'; gap?: number } = {}) => {
    doc.font(o.font ?? 'r').fontSize(o.size ?? 9.5).fillColor(o.color ?? INK).text(s, x, y, { width: o.width ?? CW, align: o.align ?? 'left', lineGap: o.gap ?? 2 });
    return doc.y;
  };
  const grad = (x0: number, x1: number) => doc.linearGradient(x0, 0, x1, 0).stop(0, '#6EE7FF').stop(0.5, '#5B8CFF').stop(1, '#B26BFF');
  const heading = (s: string, y: number) => text(s, M, y, { font: 'h', size: 13.5 });

  const header = (title: string, h: number) => {
    doc.rect(0, 0, W, h).fill(NAVY);
    doc.rect(0, h, W, 3).fill(grad(0, W));
    doc.save().translate(M + 1, 30).scale(0.17).translate(0, 100).transform(1, 0, SKEW, 1, 0, 0).translate(0, -100);
    for (const [p, g] of WORD) doc.path(p).fill(g ? doc.linearGradient(241, 0, 440, 100).stop(0, '#6EE7FF').stop(0.5, '#5B8CFF').stop(1, '#B26BFF') : '#FFFFFF', 'even-odd');
    doc.restore();
    text(title, M, 27, { font: 'h', size: 18, color: '#FFFFFF', align: 'right' });
  };
  const footer = (a: number) => {
    doc.moveTo(M, 806).lineTo(W - M, 806).lineWidth(0.6).stroke(LINE);
    text(`mileva-app.com · VIN ${vin} · ${date(d.generated_at)}`, M, 813, { size: 8, color: MUTED });
    text(fill(T.page, { a, b: 2 }), M, 813, { size: 8, color: MUTED, align: 'right' });
  };
  const tiles = (y: number, items: { label: string; value: string; sub?: string }[], h = 74) => {
    const gap = 10, w = (CW - gap * (items.length - 1)) / items.length;
    items.forEach((it, i) => {
      const x = M + i * (w + gap);
      doc.roundedRect(x, y, w, h, 9).fill(TILE);
      text(it.label, x + 11, y + 11, { size: 8.5, color: MUTED, width: w - 16 });
      text(it.value, x + 11, y + 25, { size: 18, font: 'h', width: w - 16 });
      if (it.sub) text(it.sub, x + 11, y + 50, { size: 7.5, color: MUTED, width: w - 18, gap: 0.5 });
    });
    return y + h;
  };

  // --- Strona 1: stan baterii ---
  const v = d.vehicle, b = d.battery, t = d.trend;
  header(T.title, 104);
  text([[v.model ? `Tesla ${v.model}` : 'Tesla', v.year].filter(Boolean).join(' '), v.drive_unit && vinText(v.drive_unit), v.battery_label && vinText(v.battery_label)].filter(Boolean).join(' · '),
    M, 60, { font: 'b', size: 11, color: '#FFFFFF' });
  text([fill(T.vin, { v: vin }), v.odometer_km !== null && fill(T.odo, { v: num(v.odometer_km, 0, 'km') }), fill(T.made, { d: date(d.generated_at) })].filter(Boolean).join(' · '),
    M, 79, { size: 9.5, color: '#B9C0E6' });

  let y = tiles(126, [
    { label: T.full, value: num(b.full_kwh, 1, 'kWh'), sub: b.full_kwh_estimated ? T.fullEst : T.fullSub },
    { label: T.range, value: num(b.range_at_100_km, 0, 'km'), sub: T.rangeSub },
    { label: T.soh, value: pct(b.tesla_soh_pct, 1), sub: b.tesla_soh_pct === null ? T.sohNone : b.tesla_soh_at ? fill(T.sohSub, { d: date(b.tesla_soh_at, { day: 'numeric', month: 'short', year: 'numeric' }) }) : T.sohSubNo },
    { label: T.cycles, value: num(b.cycles, 0), sub: d.lifetime.charged_kwh !== null ? fill(T.cyclesSub, { v: num(d.lifetime.charged_kwh, 0, 'kWh') }) : undefined },
  ]);

  // Wykres: jedna linia, oś ±8% od pierwszego tygodnia, żeby zwykłe wahania nie wyglądały na spadek
  y = heading(T.chart, y + 24);
  y = text(T.chartUnit, M, y + 1, { size: 8.5, color: MUTED });
  const pts = d.history.filter((h) => h.full_kwh !== null) as { day: string; full_kwh: number }[];
  const top = y + 10, H = 300, left = M + 30, right = W - M - 4;
  if (pts.length >= 2) {
    const base = t.start_full_kwh ?? pts[0]!.full_kwh;
    let lo = Math.min(base * 0.92, ...pts.map((p) => p.full_kwh)), hi = Math.max(base * 1.08, ...pts.map((p) => p.full_kwh));
    const step = [0.5, 1, 2, 5, 10, 20].find((s) => (hi - lo) / s <= 7) ?? 50;
    lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
    const x0 = Date.parse(pts[0]!.day), x1 = Date.parse(pts[pts.length - 1]!.day);
    const X = (day: string) => left + ((Date.parse(day) - x0) / (x1 - x0)) * (right - left), Y = (k: number) => top + H - ((k - lo) / (hi - lo)) * H;
    for (let k = lo; k <= hi + 1e-9; k += step) {
      doc.moveTo(left, Y(k)).lineTo(right, Y(k)).lineWidth(0.5).stroke(LINE);
      text(num(k, step < 1 ? 1 : 0), M - 6, Y(k) - 5, { size: 8, color: MUTED, width: 30, align: 'right' });
    }
    const ticks = Math.min(5, pts.length);
    const short = (x1 - x0) / 86_400_000 < 120;
    for (let i = 0; i < ticks; i++) {
      const at = new Date(x0 + ((x1 - x0) * i) / (ticks - 1));
      const x = left + ((right - left) * i) / (ticks - 1);
      text(at.toLocaleDateString(loc, { timeZone: 'UTC', ...(short ? { day: 'numeric', month: 'short' } : { month: 'short', year: 'numeric' }) }),
        i === 0 ? x : i === ticks - 1 ? x - 80 : x - 40, top + H + 6, { size: 8, color: MUTED, width: 80, align: i === 0 ? 'left' : i === ticks - 1 ? 'right' : 'center' });
    }
    pts.forEach((p, i) => (i ? doc.lineTo(X(p.day), Y(p.full_kwh)) : doc.moveTo(X(p.day), Y(p.full_kwh))));
    doc.lineWidth(1.8).lineJoin('round').lineCap('round').stroke(BLUE);
    const last = pts[pts.length - 1]!;
    doc.circle(X(last.day), Y(last.full_kwh), 4).lineWidth(1.6).fillAndStroke(BLUE, '#FFFFFF');
  } else {
    doc.roundedRect(M, top, CW, H, 9).fill(TILE);
    text(T.noChart, M, top + H / 2 - 6, { color: MUTED, align: 'center' });
  }

  y = heading(T.trend, top + H + 34) + 3;
  const trend = t.change_kwh === null ? fill(T.trendShort, { n: t.days, min: MIN_TREND_DAYS })
    : [fill(T.trendText, { a: num(t.start_full_kwh, 1, 'kWh'), b: num(t.end_full_kwh, 1, 'kWh'), c: num(t.change_kwh, 1, 'kWh', true), p: pct(t.change_pct, 1, true), n: t.days }),
      t.start_range_km !== null && t.end_range_km !== null && fill(T.trendRange, { a: num(t.start_range_km, 0, 'km'), b: num(t.end_range_km, 0, 'km') }),
      t.kwh_per_month !== null && fill(T.trendRate, { v: num(t.kwh_per_month, 2, 'kWh', true) })].filter(Boolean).join(' ');
  y = text(trend, M, y, { gap: 3 });

  y = heading(T.warranty, y + 16) + 3;
  const w = d.warranty;
  y = text(!w ? T.wNone : [
    `${{ active: T.wActive, upcoming: T.wUpcoming, expired: T.wExpired }[w.status]}${w.expires_on || w.expires_km !== null ? ', ' : ''}${[
      w.expires_on && fill(T.wUntil, { d: date(w.expires_on) }), w.expires_km !== null && (w.expires_on ? fill(T.wOr, { v: num(w.expires_km, 0, 'km') }) : fill(T.wUntil, { d: num(w.expires_km, 0, 'km') }))].filter(Boolean).join(' ')}.`,
    w.status === 'active' && (w.remaining_days !== null || w.remaining_km !== null)
      && fill(T.wLeft, { v: [w.remaining_days !== null && fill(T.days, { n: num(w.remaining_days) }), w.remaining_km !== null && num(w.remaining_km, 0, 'km')].filter(Boolean).join(' / ') }),
  ].filter(Boolean).join(' '), M, y, { gap: 3 });

  footer(1);

  // --- Strona 2: ładowanie ---
  doc.addPage({ size: 'A4', margin: 0 });
  header(T.p2, 74);
  const l = d.lifetime, c = d.charging;
  y = heading(T.life, 96);
  y = tiles(y + 5, [
    { label: T.charged, value: num(l.charged_kwh, 0, 'kWh') }, { label: T.dc, value: pct(l.dc_share_pct), sub: T.dcSub },
    // Auta dziś nie wysyłają licznika rekuperacji: kafelek tylko wtedy, gdy jest wartość
    ...(l.regen_kwh !== null ? [{ label: T.regen, value: num(l.regen_kwh, 0, 'kWh') }] : []), { label: T.wh, value: num(l.wh_per_km, 0, 'Wh/km') },
  ], 66);
  y = heading(fill(T.habits, { n: c.days }), y + 20);
  y = c.charges ? tiles(y + 5, [
    { label: T.sessions, value: num(c.charges), sub: fill(T.sessionsSub, { n: num(c.dc_charges) }) }, { label: T.from, value: pct(c.avg_start_soc_pct) },
    { label: T.to, value: pct(c.avg_end_soc_pct) }, { label: T.to100, value: num(c.full_charges) },
  ], 66) : text(T.noHabits, M, y + 4, { color: MUTED });

  if (d.months.length) {
    y = heading(T.months, y + 20) + 5;
    const cols: [string, number][] = [[T.month, 0.28], [T.colFull, 0.18], [T.colRange, 0.18], [T.colCharged, 0.2], [T.colDc, 0.16]];
    const row = (cells: string[], yy: number, head: boolean) => {
      let x = M;
      cells.forEach((s, i) => { const cw = CW * cols[i]![1]; text(s, x + (i ? 0 : 6), yy, { size: head ? 8.5 : 9, font: head ? 'b' : 'r', color: head ? MUTED : INK, width: cw - 6, align: i ? 'right' : 'left' }); x += cw; });
    };
    row(cols.map((x) => x[0]), y, true);
    y += 16;
    for (const m of [...d.months].reverse()) {
      doc.moveTo(M, y - 2).lineTo(W - M, y - 2).lineWidth(0.5).stroke(LINE);
      row([monthName(m.month), num(m.full_kwh, 1, 'kWh'), num(m.range_at_100_km, 0, 'km'), num(m.charged_kwh, 0, 'kWh'), pct(m.dc_share_pct)], y + 2, false);
      y += 19;
    }
  }

  y = heading(T.read, y + 16) + 4;
  for (const s of [...T.readItems, v.battery_type === 'lfp' ? T.lfp : v.battery_type === 'nmc' ? T.nmc : null]) {
    if (!s) continue;
    doc.circle(M + 3, y + 6, 1.6).fill(BLUE);
    y = text(s, M + 13, y, { width: CW - 13, gap: 2 }) + 4;
  }
  text(t.from ? fill(T.source, { d: date(`${t.from}T12:00:00Z`) }) : T.sourceNoDate, M, 766, { size: 8, color: MUTED, gap: 1.5 });
  footer(2);
  doc.end();
  return done;
}
