import { inflateRawSync } from 'node:zlib';

/**
 * Minimalny czytnik plików XLSX (bez zależności): ZIP z centralnym katalogiem + XML arkusza.
 * Wystarcza do tabel liczbowych (np. Biuletyn Naftowy KE): liczby, teksty współdzielone i teksty w komórce.
 * Nie obsługuje ZIP64, szyfrowania ani formatów dat (daty zwracane są jako liczby seryjne Excela).
 */

export type Cell = string | number | null;

function unzip(buf: Buffer): Map<string, Buffer> {
  // Koniec centralnego katalogu: szukamy od końca (komentarz ZIP ma najwyżej 64 KB)
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65_535); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('XLSX: to nie jest plik ZIP');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const files = new Map<string, Buffer>();
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('XLSX: uszkodzony katalog ZIP');
    const method = buf.readUInt16LE(p + 10);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30), commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    p += 46 + nameLen + extraLen + commentLen;
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(start, start + size);
    if (method === 0) files.set(name, data);
    else if (method === 8) files.set(name, inflateRawSync(data));
    // inne metody kompresji pomijamy
  }
  return files;
}

const unescapeXml = (s: string) => s
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&amp;/g, '&');

/** Tekst z elementów <t> (komórka może mieć kilka fragmentów formatowania). */
const textOf = (xml: string) => unescapeXml([...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(''));

/** Numer kolumny z adresu komórki: A → 0, Z → 25, AA → 26. */
export function colIndex(ref: string): number {
  let n = 0;
  for (const ch of ref) {
    const c = ch.charCodeAt(0);
    if (c < 65 || c > 90) break;
    n = n * 26 + (c - 64);
  }
  return n - 1;
}

/** Zawartość arkusza o podanej nazwie jako tablica wierszy (indeks = numer wiersza − 1). */
export function readSheet(buf: Buffer, sheetName: string): Cell[][] {
  const files = unzip(buf);
  const get = (name: string) => files.get(name)?.toString('utf8');
  const wb = get('xl/workbook.xml');
  const rels = get('xl/_rels/workbook.xml.rels');
  if (!wb || !rels) throw new Error('XLSX: brak opisu skoroszytu');
  const sheet = [...wb.matchAll(/<sheet\b[^>]*>/g)].map((m) => m[0])
    .find((tag) => unescapeXml(/\bname="([^"]*)"/.exec(tag)?.[1] ?? '') === sheetName);
  if (!sheet) throw new Error(`XLSX: brak arkusza „${sheetName}”`);
  const rid = /\br:id="([^"]*)"/.exec(sheet)?.[1];
  const rel = [...rels.matchAll(/<Relationship\b[^>]*>/g)].map((m) => m[0]).find((tag) => tag.includes(`Id="${rid}"`));
  let target = /\bTarget="([^"]*)"/.exec(rel ?? '')?.[1];
  if (!target) throw new Error('XLSX: nie znaleziono pliku arkusza');
  target = target.startsWith('/') ? target.slice(1) : `xl/${target}`;
  const xml = get(target);
  if (!xml) throw new Error('XLSX: brak pliku arkusza');

  const shared = [...(get('xl/sharedStrings.xml') ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1]));
  const rows: Cell[][] = [];
  for (const row of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const r = Number(/\br="(\d+)"/.exec(row[1])?.[1]);
    if (!(r > 0) || !row[2]) continue;
    const cells: Cell[] = [];
    for (const c of row[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = /\br="([A-Z]+)\d+"/.exec(c[1])?.[1];
      if (!ref || !c[2]) continue;
      const type = /\bt="([^"]*)"/.exec(c[1])?.[1];
      const v = /<v>([\s\S]*?)<\/v>/.exec(c[2])?.[1];
      let val: Cell = null;
      if (type === 's') val = v !== undefined ? shared[Number(v)] ?? null : null;
      else if (type === 'inlineStr') val = textOf(c[2]);
      else if (type === 'str' || type === 'e') val = v !== undefined ? unescapeXml(v) : null;
      else if (type === 'b') val = v === undefined ? null : Number(v);
      else if (v !== undefined && v !== '') { const num = Number(v); val = Number.isFinite(num) ? num : null; }
      cells[colIndex(ref)] = val;
    }
    rows[r - 1] = cells;
  }
  return rows;
}

/** Data z liczby seryjnej Excela (system 1900). */
export const excelDate = (serial: number) => new Date(Date.UTC(1899, 11, 30) + Math.round(serial * 86_400_000));
