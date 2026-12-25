import { isIPv6 } from 'node:net';

/**
 * Adres klienta do limitów. Jeden klient IPv6 ma zwykle całą sieć /64, więc liczymy ją jako jeden adres:
 * inaczej wystarczyłoby co chwilę zmieniać końcówkę adresu.
 */
export function ipKey(ip: string): string {
  if (!isIPv6(ip)) return ip;
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (v4) return v4[1];
  const [head, tail] = ip.split('%')[0].split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const full = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return `${full.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(':')}::/64`;
}

/**
 * Prosty limit zapytań w pamięci serwera (okno stałe): N zapytań na okno dla danego klucza.
 * Iskra działa jako jeden proces, więc pamięć procesu wystarcza.
 */
export class RateLimiter {
  private hits = new Map<string, { n: number; reset: number }>();
  constructor(public readonly limit: number, public readonly windowMs: number) {}

  /** Zlicza zapytanie; zwraca, czy mieści się w limicie, ile zostało i kiedy okno się odnowi. */
  hit(id: string, now = Date.now()): { ok: boolean; remaining: number; resetMs: number } {
    let h = this.hits.get(id);
    if (!h || h.reset <= now) {
      h = { n: 0, reset: now + this.windowMs };
      this.hits.set(id, h);
      if (this.hits.size > 10_000) this.prune(now);
    }
    h.n++;
    return { ok: h.n <= this.limit, remaining: Math.max(0, this.limit - h.n), resetMs: h.reset - now };
  }

  /** Czy limit jest już wyczerpany (bez zliczania). */
  blocked(id: string, now = Date.now()): boolean {
    const h = this.hits.get(id);
    return !!h && h.reset > now && h.n >= this.limit;
  }

  /** Zeruje licznik (np. po poprawnym haśle). */
  reset(id: string) { this.hits.delete(id); }

  private prune(now: number) {
    for (const [k, v] of this.hits) if (v.reset <= now) this.hits.delete(k);
  }
}
