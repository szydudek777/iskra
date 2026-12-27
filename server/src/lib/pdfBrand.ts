/** Wspólny wygląd dokumentów PDF: kolory, kroje pisma i pasek ze znakiem Milevy. */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';

export type PdfLang = 'pl' | 'en';
const FONTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../assets/fonts');

export const INK = '#141A3A', MUTED = '#5A6184', LINE = '#DDE1F0', TILE = '#F4F6FC', NAVY = '#0E1433', BLUE = '#3F63E0';
/** Szerokość A4, margines i szerokość treści (punkty) */
export const W = 595.28, M = 42, CW = W - 2 * M;

// Kształty znaku z web/src/components/brand.ts
const SKEW = Math.tan((-11 * Math.PI) / 180);
const WORD: [string, boolean][] = [
  ['M0 0h21v100h-21zM91 0h21v100h-21zM21 0L41 0L56 46L71 0L91 0L66 72L46 72Z', false], ['M126 0h21v100h-21z', false],
  ['M161 0L182 0L182 80L227 80L227 100L161 100Z', false], ['M241 0h21v100h-21zM262 0h45v20h-45zM262 40h37v20h-37zM262 80h45v20h-45z', true],
  ['M321 0L344 0L367 70L390 0L413 0L378 100L356 100Z', true], ['M427 100L467 0L473 0L453 100ZM497 100L477 0L483 0L523 100Z', false],
  ['M469.5 72L480.5 72L483 100L467 100ZM471.5 40L478.5 40L479.8 60L470.2 60ZM473.2 12L476.8 12L477.5 28L472.5 28Z', true],
];

export const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ''));

export function newPdf(o: { title: string; subject?: string; created: string | Date; locale: string }) {
  const doc = new PDFDocument({ size: 'A4', margin: 0, bufferPages: true, info: { Title: `Mileva: ${o.title}`, ...(o.subject ? { Subject: o.subject } : {}), Author: 'Mileva', CreationDate: new Date(o.created) }, lang: o.locale });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((ok, bad) => { doc.on('data', (c: Buffer) => chunks.push(c)); doc.on('end', () => ok(Buffer.concat(chunks))); doc.on('error', bad); });
  doc.registerFont('r', path.join(FONTS, 'Inter_400Regular.ttf')).registerFont('b', path.join(FONTS, 'Inter_600SemiBold.ttf')).registerFont('h', path.join(FONTS, 'SpaceGrotesk_600SemiBold.ttf'));
  return { doc, done };
}

/** Granatowy pasek ze znakiem Milevy i tytułem strony. */
export function pdfHeader(doc: PDFKit.PDFDocument, title: string, h: number) {
  const grad = (x0: number, x1: number) => doc.linearGradient(x0, 0, x1, 0).stop(0, '#6EE7FF').stop(0.5, '#5B8CFF').stop(1, '#B26BFF');
  doc.rect(0, 0, W, h).fill(NAVY);
  doc.rect(0, h, W, 3).fill(grad(0, W));
  doc.save().translate(M + 1, 30).scale(0.17).translate(0, 100).transform(1, 0, SKEW, 1, 0, 0).translate(0, -100);
  for (const [p, g] of WORD) doc.path(p).fill(g ? doc.linearGradient(241, 0, 440, 100).stop(0, '#6EE7FF').stop(0.5, '#5B8CFF').stop(1, '#B26BFF') : '#FFFFFF', 'even-odd');
  doc.restore();
  doc.font('h').fontSize(18).fillColor('#FFFFFF').text(title, M, 27, { width: CW, align: 'right', lineGap: 2 });
}
