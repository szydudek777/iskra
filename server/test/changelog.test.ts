/** Dwie historie zmian: pełna (administrator) i dla użytkowników muszą do siebie pasować. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (f: string) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const versions = (md: string) => [...md.matchAll(/^## \[(.+?)\] - (\S+)$/gm)].map((m) => `${m[1]} ${m[2]}`);
const full = read('CHANGELOG.md');
const users = read('CHANGELOG.users.md');

describe('historia zmian dla użytkowników', () => {
  it('zawiera tylko wersje z pełnej historii, z tą samą datą i w tej samej kolejności', () => {
    const own = versions(users);
    expect(own.length).toBeGreaterThan(0);
    expect(own).toEqual(versions(full).filter((v) => own.includes(v)));
  });

  it('nie ma sekcji ani spraw administratora i serwera', () => {
    const titles = new Set([...users.matchAll(/^### (.+)$/gm)].map((m) => m[1]));
    expect([...titles].filter((x) => !['Nowe', 'Poprawki', 'Bezpieczeństwo'].includes(x))).toEqual([]);
    const items = users.split('\n').filter((l) => l.startsWith('- '));
    expect(items.filter((l) => /migracj|docker|git pull|\.env|administrator|fleet api|token|wdrożeni/i.test(l))).toEqual([]);
  });
});
