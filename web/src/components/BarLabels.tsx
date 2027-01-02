import { DefaultZIndexes, usePlotArea, useXAxisScale, useYAxisScale, ZIndexLayer } from 'recharts';
import { fmt } from '../format';

interface Series { key: string; axis: string; fill: string; /** Kwota: z groszami, jeśli się zmieszczą */ money?: boolean }
interface Box { x1: number; x2: number; y1: number; y2: number }
interface Text { x: number; y: number; text: string; fill: string }

const hit = (a: Box, b: Box) => a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1;

/**
 * Wartości nad parami słupków. Gdy obie mieszczą się obok siebie, każda stoi nad swoim słupkiem,
 * a na wąskich słupkach (telefon, widok dzienny) jedna pod drugą nad całą parą.
 * Wartość, która zaszłaby na sąsiedni dzień, pomijamy: jest w dymku po dotknięciu słupka.
 * Kwoty mają grosze, o ile nie zabierają przez to miejsca innym wartościom; inaczej cały wykres ma pełne złote (grosze są w dymku).
 * Wykres musi mieć margines górny na dwie linie i domyślny `barCategoryGap` (10%).
 */
export default function BarLabels({ rows, series, gap, fontSize }: { rows: { label: string }[]; series: [Series, Series]; gap: number; fontSize: number }) {
  const area = usePlotArea();
  const x = useXAxisScale();
  const ya = useYAxisScale(series[0].axis), yb = useYAxisScale(series[1].axis);
  if (!area || !x || !ya || !yb || !rows.length) return null;

  const band = area.width / rows.length;
  const barW = Math.max(1, (band * 0.8 - gap) / 2);
  const line = fontSize + 2;
  const floor = area.y + area.height;
  // Przy brzegu wykresu etykieta szersza od słupków przesuwa się do środka, żeby się nie ucięła
  const inside = (cx: number, w: number) => Math.min(Math.max(cx, area.x + w / 2), area.x + area.width - w / 2);
  const layout = (digits: number) => {
    const groups = rows.map((r) => {
      const cx = x(r.label, { position: 'middle' }) ?? 0;
      const bars = series.map((s, k) => {
        const v = Number((r as unknown as Record<string, number>)[s.key]) || 0;
        const text = Number(v.toFixed(s.money ? digits : 0)) > 0 ? fmt(v, s.money ? digits : 0) : '';
        const bx = cx + (k ? 1 : -1) * (barW + gap) / 2;
        const top = v > 0 ? (k ? yb : ya)(v) ?? floor : floor;
        return { text, top, x: bx, fill: s.fill, w: text.length * fontSize * 0.62, box: { x1: bx - barW / 2, x2: bx + barW / 2, y1: top, y2: floor } };
      });
      return { cx, bars, top: Math.min(...bars.map((b) => b.top)) };
    });

    const placed: Box[] = [];
    const texts: Text[] = [];
    // Najwyższe słupki mają pierwszeństwo, gdy na etykiety sąsiednich dni brakuje miejsca
    for (const g of [...groups].sort((a, b) => a.top - b.top)) {
      const shown = g.bars.filter((b) => b.text);
      if (!shown.length) continue;
      const beside = shown.every((b) => b.w + 2 <= barW + gap);
      const items = shown.map((b, k) => ({ b, x: beside ? b.x : inside(g.cx, b.w), y: beside ? b.top - 4 : g.top - 4 - (shown.length - 1 - k) * line }));
      const boxes = items.map(({ b, x: tx, y }) => ({ x1: tx - b.w / 2, x2: tx + b.w / 2, y1: y - fontSize, y2: y }));
      const others = groups.filter((o) => o !== g).flatMap((o) => o.bars.filter((b) => b.text).map((b) => b.box));
      if (boxes.some((box) => [...placed, ...others].some((o) => hit(box, o)))) continue;
      placed.push(...boxes);
      texts.push(...items.map(({ b, x: tx, y }) => ({ x: tx, y, text: b.text, fill: b.fill })));
    }
    return texts;
  };
  const exact = layout(2), whole = layout(0);
  const texts = exact.length >= whole.length ? exact : whole;

  return (
    <ZIndexLayer zIndex={DefaultZIndexes.label}>
      <g className="bar-labels" fontSize={fontSize} textAnchor="middle">
        {texts.map((l) => <text key={`${l.x}-${l.y}`} x={l.x} y={l.y} fill={l.fill}>{l.text}</text>)}
      </g>
    </ZIndexLayer>
  );
}
