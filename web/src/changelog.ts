import raw from '../../CHANGELOG.users.md?raw';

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

/**
 * Historia zmian dla użytkowników (CHANGELOG.users.md). Pełnej (CHANGELOG.md) nie wolno tu importować:
 * trafiłaby do publicznych plików strony. Administrator pobiera ją z /api/admin/changelog.
 */
export const USER_RELEASES = parseChangelog(raw);
