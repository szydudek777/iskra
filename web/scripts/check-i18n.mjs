// Sprawdza, czy każdy tekst owinięty w t('...') ma tłumaczenie w src/i18n.en.ts.
// Uruchom: npm run i18n:check (w katalogu web).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const SRC = new URL('../src/', import.meta.url).pathname;
// Teksty, które po angielsku brzmią tak samo (nazwy własne, jednostki, skróty)
const SAME = new Set(['xxxx-xxxx', '24 h', '72 h', 'FEIM', 'Weld', 'Test', 'Model', 'Autopilot', 'Model 3 Highland', 'Model Y (2020–2024)',
  '2FA', 'admin', 'Online', 'online', 'zł', 'zł/kWh', 'km/h', 'Administrator', 'token', 'Start', 'Auto', 'AC', 'DC']);

const files = [];
const walk = (d) => readdirSync(d).forEach((f) => { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(f) && files.push(p); });
walk(SRC);

const dict = readFileSync(join(SRC, 'i18n.en.ts'), 'utf8');
const unq = (s) => s.replace(/\\'/g, "'").replace(/\\n/g, '\n').replace(/\\\\/g, '\\');
const known = new Set([...dict.matchAll(/^\s*'((?:[^'\\]|\\.)*)':/gm)].map((m) => unq(m[1])));

const missing = new Map();
for (const f of files) {
  if (/i18n(\.en)?\.tsx?$/.test(f)) continue;
  const src = readFileSync(f, 'utf8');
  const found = [
    ...[...src.matchAll(/\bt\(\s*'((?:[^'\\]|\\.)*)'/g)].map((m) => m[1]),
    ...[...src.matchAll(/\bt\([^()]*?\?\s*'((?:[^'\\]|\\.)*)'\s*:\s*'((?:[^'\\]|\\.)*)'/g)].flatMap((m) => [m[1], m[2]]),
    ...[...src.matchAll(/empty="([^"]*)"/g)].map((m) => m[1]),
  ].map(unq);
  for (const k of found) if (k && !known.has(k) && !SAME.has(k)) missing.set(k, f.replace(SRC, 'src/'));
}
if (missing.size) {
  console.error(`Brak tłumaczenia na angielski (${missing.size}) w src/i18n.en.ts:`);
  for (const [k, f] of missing) console.error(`  ${f}: ${JSON.stringify(k)}`);
  process.exit(1);
}
console.log(`i18n: wszystkie teksty mają tłumaczenie (${known.size} w słowniku).`);
