/** Rekordy jazd: najdłuższy odcinek bez ładowania itp. Czysta logika, bez bazy. */
export interface RecDrive { id: number; started_at: Date; ended_at: Date | null; distance_km: number | null; start_soc: number | null; end_soc: number | null }
export interface RecCharge { started_at: Date }

export interface Stretch { distanceKm: number; drives: number; from: Date; to: Date; startSoc: number | null; endSoc: number | null; driveIds: number[] }

/**
 * Dzieli jazdy na odcinki między kolejnymi ładowaniami i zwraca odcinki posortowane malejąco po dystansie.
 * Jazdy i ładowania mogą przyjść w dowolnej kolejności.
 */
export function stretchesBetweenCharges(drives: RecDrive[], charges: RecCharge[]): Stretch[] {
  const ds = drives.filter((d) => d.ended_at && d.distance_km !== null).sort((a, b) => +a.started_at - +b.started_at);
  const cs = charges.map((c) => +c.started_at).sort((a, b) => a - b);
  const out: Stretch[] = [];
  let cur: Stretch | null = null;
  let ci = 0;
  for (const d of ds) {
    // Czy między poprzednią jazdą a tą było ładowanie?
    let charged = false;
    while (ci < cs.length && cs[ci] < +d.started_at) { ci++; charged = true; }
    if (!cur || charged) {
      if (cur) out.push(cur);
      cur = { distanceKm: 0, drives: 0, from: d.started_at, to: d.ended_at!, startSoc: d.start_soc, endSoc: d.end_soc, driveIds: [] };
    }
    cur.distanceKm += Number(d.distance_km);
    cur.drives += 1;
    cur.to = d.ended_at!;
    cur.endSoc = d.end_soc;
    cur.driveIds.push(d.id);
  }
  if (cur) out.push(cur);
  return out.sort((a, b) => b.distanceKm - a.distanceKm);
}
