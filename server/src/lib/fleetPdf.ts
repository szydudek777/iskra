/** Raport floty jako PDF (A4): suma okresu, auta do sprawdzenia i tabela aut. Teksty są tutaj, bo dokument powstaje na serwerze. */
import { realVin } from './soldVin.js';
import type { Attention, FleetReport, FleetSums } from './fleet.js';
import { CW, fill, INK, LINE, M, MUTED, newPdf, pdfHeader, TILE, W, type PdfLang } from './pdfBrand.js';

const PL = {
  title: 'Raport floty', cars: 'Liczba aut: {n}', partial: 'okres trwa, dane do {d}',
  dist: 'Dystans', energy: 'Naładowano', cost: 'Koszt ładowań', per100: 'Koszt 100 km', prev: '{v} do poprzedniego okresu', noPrev: 'brak danych z poprzedniego okresu',
  noCost: 'Ładowania bez znanego kosztu: {n}. Suma kosztów ich nie obejmuje.',
  check: 'Do sprawdzenia', ok: 'Żadne auto nie wymaga teraz uwagi.', table: 'Auta',
  col: ['Auto', 'Jazdy', 'Dystans', 'Zużycie', 'Naładowano', 'Koszt', 'Koszt 100 km'], total: 'Razem', none: 'Na koncie nie ma jeszcze aut.',
  no_data: 'brak danych od {n} dni', no_data_ever: 'auto nie wysłało jeszcze danych', tires: 'ostrzeżenie o ciśnieniu w oponach',
  high_consumption: 'zużycie wyższe o {n}% niż w pozostałych autach', idle_loss: 'na postoju ubywa {n}% baterii na dobę',
  source: 'Dane pochodzą z telemetrii aut. Koszty liczymy z cen ustawionych w Milevie i z rachunków Tesli. Mileva nie jest powiązana z Tesla, Inc.', page: 'Strona {a} z {b}',
};
const EN: typeof PL = {
  title: 'Fleet report', cars: 'Cars: {n}', partial: 'period in progress, data up to {d}',
  dist: 'Distance', energy: 'Charged', cost: 'Charging cost', per100: 'Cost per 100 km', prev: '{v} vs the previous period', noPrev: 'no data for the previous period',
  noCost: 'Charges with no known cost: {n}. The cost total does not include them.',
  check: 'Needs attention', ok: 'No car needs attention right now.', table: 'Cars',
  col: ['Car', 'Drives', 'Distance', 'Consumption', 'Charged', 'Cost', 'Per 100 km'], total: 'Total', none: 'There are no cars in this account yet.',
  no_data: 'no data for {n} days', no_data_ever: 'the car has not sent any data yet', tires: 'tyre pressure warning',
  high_consumption: 'consumption {n}% higher than in the other cars', idle_loss: 'loses {n}% of battery per day when parked',
  source: 'Data comes from the cars’ telemetry. Costs are based on the prices set in Mileva and on Tesla’s bills. Mileva is not affiliated with Tesla, Inc.', page: 'Page {a} of {b}',
};
const SHARE = [0.28, 0.08, 0.12, 0.13, 0.13, 0.13, 0.13];
const BOTTOM = 756;

export async function renderFleetPdf(r: FleetReport, lang: PdfLang, now = new Date()): Promise<Buffer> {
  const T = lang === 'en' ? EN : PL, loc = lang === 'en' ? 'en-GB' : 'pl-PL';
  const num = (v: number | null, d = 0, unit = '', sign = false) => (v === null ? '–'
    : `${new Intl.NumberFormat(loc, { minimumFractionDigits: d, maximumFractionDigits: d, signDisplay: sign ? 'exceptZero' : 'auto' }).format(v)}${unit ? `\u00a0${unit}` : ''}`);
  const date = (d: Date) => d.toLocaleDateString(loc, { timeZone: 'Europe/Warsaw', day: 'numeric', month: 'long', year: 'numeric' });
  const { doc, done } = newPdf({ title: T.title, created: now, locale: loc });
  const text = (s: string, x: number, y: number, o: { size?: number; font?: 'r' | 'b' | 'h'; color?: string; width?: number; align?: 'left' | 'right'; line?: boolean } = {}) => {
    doc.font(o.font ?? 'r').fontSize(o.size ?? 9.5).fillColor(o.color ?? INK)
      .text(s, x, y, { width: o.width ?? CW, align: o.align ?? 'left', lineGap: 2, ...(o.line ? { height: (o.size ?? 9.5) * 1.3, ellipsis: true } : {}) });
    return doc.y;
  };

  pdfHeader(doc, T.title, 104);
  text(`${date(r.from)} – ${date(new Date(r.to.getTime() - 1))}`, M, 60, { font: 'b', size: 11, color: '#FFFFFF' });
  text([fill(T.cars, { n: r.vehicles.length }), now < r.to && fill(T.partial, { d: date(now) })].filter(Boolean).join(' · '), M, 79, { color: '#B9C0E6' });

  const vs = (k: keyof FleetSums) => {
    const a = r.totals[k], b = r.previous?.[k];
    return a !== null && b ? fill(T.prev, { v: `${num((Number(a) / Number(b) - 1) * 100, 0, '', true)}%` }) : T.noPrev;
  };
  const tiles: [string, string, string][] = [
    [T.dist, num(r.totals.distance_km, 0, 'km'), vs('distance_km')], [T.energy, num(r.totals.charged_kwh, 0, 'kWh'), vs('charged_kwh')],
    [T.cost, num(r.totals.cost_pln, 2, 'zł'), vs('cost_pln')], [T.per100, num(r.totals.cost_per_100km_pln, 2, 'zł'), vs('cost_per_100km_pln')],
  ];
  const w = (CW - 30) / 4;
  tiles.forEach(([label, value, sub], i) => {
    const x = M + i * (w + 10);
    doc.roundedRect(x, 126, w, 78, 9).fill(TILE);
    text(label, x + 11, 137, { size: 8.5, color: MUTED, width: w - 16 });
    text(value, x + 11, 151, { size: 15, font: 'h', width: w - 16 });
    text(sub, x + 11, 175, { size: 7.5, color: MUTED, width: w - 18 });
  });
  let y = 214;
  if (r.totals.charges_without_cost) y = text(fill(T.noCost, { n: r.totals.charges_without_cost }), M, y, { size: 8.5, color: MUTED });

  const page = () => { doc.addPage({ size: 'A4', margin: 0 }); pdfHeader(doc, T.title, 74); return 96; };
  const heading = (s: string, at: number) => text(s, M, at, { font: 'h', size: 13.5 }) + 4;
  const name = (v: { name: string | null; vin: string }) => v.name?.trim() || `VIN …${realVin(v.vin).slice(-6)}`;
  const say = (a: Attention) => (a.code === 'no_data' && a.value === null ? T.no_data_ever : fill(T[a.code], { n: num(a.value, a.code === 'idle_loss' ? 1 : 0) }));

  y = heading(T.check, y + 14);
  if (!r.attention.length) y = text(T.ok, M, y, { color: MUTED });
  for (const a of r.attention) {
    if (y > BOTTOM - 20) y = page();
    y = text(`${name(a)}: ${say(a)}`, M, y, { line: true }) + 2;
  }

  const row = (cells: string[], at: number, o: { head?: boolean; bold?: boolean } = {}) => {
    let x = M;
    cells.forEach((s, i) => {
      const cw = CW * SHARE[i]!;
      text(s, x, at, { size: o.head ? 8 : 9, font: o.head || o.bold ? 'b' : 'r', color: o.head ? MUTED : INK, width: cw - 6, align: i ? 'right' : 'left', line: true });
      x += cw;
    });
  };
  const head = (at: number) => { row(T.col, at, { head: true }); return at + 17; };
  const sums = (label: string, s: FleetSums) => [label, num(s.drives), num(s.distance_km, 0, 'km'), num(s.wh_per_km, 0, 'Wh/km'), num(s.charged_kwh, 0, 'kWh'),
    num(s.cost_pln, 2, 'zł'), num(s.cost_per_100km_pln, 2, 'zł')];
  if (y > BOTTOM - 90) y = page();
  y = heading(T.table, y + 16);
  if (!r.vehicles.length) text(T.none, M, y, { color: MUTED });
  else {
    y = head(y);
    for (const [i, cells] of [...r.vehicles.map((v) => sums(name(v), v)), sums(T.total, r.totals)].entries()) {
      if (y > BOTTOM - 18) y = head(page());
      doc.moveTo(M, y - 2).lineTo(W - M, y - 2).lineWidth(0.5).stroke(LINE);
      row(cells, y + 3, { bold: i === r.vehicles.length });
      y += 20;
    }
  }

  // Liczbę stron znamy dopiero na końcu, więc stopki dopisujemy po ułożeniu treści
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    text(T.source, M, 776, { size: 7.5, color: MUTED });
    doc.moveTo(M, 806).lineTo(W - M, 806).lineWidth(0.6).stroke(LINE);
    text(`mileva-app.com · ${date(now)}`, M, 813, { size: 8, color: MUTED });
    text(fill(T.page, { a: i + 1, b: range.count }), M, 813, { size: 8, color: MUTED, align: 'right' });
  }
  doc.end();
  return done;
}
