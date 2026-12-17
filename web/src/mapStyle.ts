import { namedFlavor, type Flavor } from '@protomaps/basemaps';
import { labelRules, paintRules } from 'protomaps-leaflet';

/**
 * Styl mapy „Zorza”: ciemny styl Protomaps przefarbowany na granat motywu aplikacji.
 * Każdy szary kolor stylu zamieniamy na odcień granatu o podobnej jasności,
 * dzięki czemu drogi, woda i budynki zachowują kontrast, a mapa pasuje do tła.
 */
const tint = (c: string): string => {
  const m = /^#([0-9a-f]{6})$/i.exec(c.trim());
  const rgba = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/i.exec(c.trim());
  let r: number, g: number, b: number;
  if (m) { const n = parseInt(m[1], 16); r = n >> 16; g = (n >> 8) & 255; b = n & 255; }
  else if (rgba) { r = +rgba[1]; g = +rgba[2]; b = +rgba[3]; }
  else return c;
  const l = (r + g + b) / 3;
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${ch(l * 0.78 + 2)}${ch(l * 0.86 + 6)}${ch(l * 1.18 + 26)}`;
};

export function zorzaFlavor(): Flavor {
  const base = namedFlavor('dark');
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(base)) out[k] = typeof v === 'string' ? tint(v) : v;
  if (base.landcover) out.landcover = Object.fromEntries(Object.entries(base.landcover).map(([k, v]) => [k, tint(v)]));
  const f = out as unknown as Flavor;
  // Woda wyraźnie ciemniejsza od lądu, etykiety miast jaśniejsze (czytelne na granacie)
  f.water = '#0a0f2a';
  f.earth = '#141a3c';
  f.background = '#0d1230';
  f.city_label = '#aab2e6';
  f.country_label = '#8e97cc';
  return f;
}

export function zorzaRules(lang: string) {
  const f = zorzaFlavor();
  return { paintRules: paintRules(f), labelRules: labelRules(f, lang), backgroundColor: f.background };
}
