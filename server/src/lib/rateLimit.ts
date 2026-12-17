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

  private prune(now: number) {
    for (const [k, v] of this.hits) if (v.reset <= now) this.hits.delete(k);
  }
}
