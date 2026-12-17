import raw from '../../CHANGELOG.md?raw';
import { t } from './i18n';

export const APP_VERSION = __APP_VERSION__;

export interface Release { version: string; date: string | null; sections: { title: string; items: string[] }[] }

/** Prosty parser formatu „## [wersja] - data / ### Sekcja / - punkt”. */
export function parseChangelog(md: string): Release[] {
  const out: Release[] = [];
  for (const line of md.split('\n')) {
    const rel = line.match(/^##\s+\[?([^\]\s]+)\]?(?:\s+-\s+(\S+))?/);
    if (rel) { out.push({ version: rel[1], date: rel[2] ?? null, sections: [] }); continue; }
    const cur = out.at(-1);
    if (!cur) continue;
    const sec = line.match(/^###\s+(.+)/);
    if (sec) { cur.sections.push({ title: sec[1].trim(), items: [] }); continue; }
    const item = line.match(/^\s*[-*]\s+(.+)/);
    if (item) {
      if (!cur.sections.length) cur.sections.push({ title: 'Zmiany', items: [] });
      cur.sections.at(-1)!.items.push(item[1].trim());
    }
  }
  return out;
}

export const RELEASES = parseChangelog(raw);

/** Sekcje „### Administrator” i „### Uwagi” (panel administratora, wdrożenie na serwerze) widzi tylko administrator. */
export const isAdminSection = (title: string) => /^(administrator|uwagi)/i.test(title);

export function releasesFor(isAdmin: boolean): Release[] {
  if (isAdmin) return RELEASES;
  return RELEASES
    .map((r) => ({ ...r, sections: r.sections.filter((s) => !isAdminSection(s.title)) }))
    .filter((r) => r.sections.length > 0);
}
