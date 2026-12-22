import { beforeAll, describe, expect, it } from 'vitest';
import type { LatLon } from '../src/lib/heatmap.js';

let h: typeof import('../src/lib/heatmap.js');
beforeAll(async () => {
  process.env.DATABASE_URL ??= 'postgres://nikt@127.0.0.1:1/brak';
  process.env.SESSION_SECRET ??= 'test';
  h = await import('../src/lib/heatmap.js');
});

describe('mapa przejazdów', () => {
  it('przerywa linię po utracie sygnału i pomija pozycje 0,0 oraz pojedyncze punkty', () => {
    const track: LatLon[] = [[52, 21], [52.005, 21], [0, 0], [52.01, 21], [52.2, 21], [52.4, 21], [52.405, 21]];
    expect(h.splitTrack(track)).toEqual([[[52, 21], [52.005, 21], [52.01, 21]], [[52.4, 21], [52.405, 21]]]);
    expect(h.splitTrack([])).toEqual([]);
  });

  it('upraszcza prostą do końców, a zakręt zostawia', () => {
    const straight: LatLon[] = Array.from({ length: 50 }, (_, i) => [52 + i * 0.001, 21]);
    expect(h.simplifyLine(straight, 6)).toEqual([straight[0], straight[49]]);
    const turn: LatLon[] = [[52, 21], [52.005, 21], [52.01, 21], [52.01, 21.005], [52.01, 21.01]];
    expect(h.simplifyLine(turn, 6)).toEqual([[52, 21], [52.01, 21], [52.01, 21.01]]);
    // Pętla wracająca do punktu startu nie znika
    const loop: LatLon[] = [[52, 21], [52.01, 21], [52, 21]];
    expect(h.simplifyLine(loop, 6)).toEqual(loop);
  });

  it('liczy jazdy w tym samym miejscu, każdą raz', () => {
    const road: LatLon[] = [[52, 21], [52.02, 21]];
    const thereAndBack: LatLon[] = [[52, 21], [52.02, 21], [52, 21]];
    expect(h.maxPasses([])).toBe(0);
    expect(h.maxPasses([[thereAndBack]])).toBe(1);
    expect(h.maxPasses([[road], [road], [thereAndBack], [[[50, 19], [50.02, 19]]]])).toBe(3);
  });
});
