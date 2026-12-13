import { useId } from 'react';
import { CHARGE } from '../format';

/** Pierścień baterii z gradientem; łuk „wjeżdża” przy wczytaniu. */
export function BatteryRing({ soc, sub, charging }: { soc: number | null; sub?: string; charging?: boolean }) {
  const gid = 'g' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const c = 2 * Math.PI * 70;
  const p = Math.max(0, Math.min(100, soc ?? 0));
  return (
    <div className="ring">
      <svg width="180" height="180" viewBox="0 0 180 180" role="img" aria-label={`Bateria ${soc ?? 'brak danych'} procent`}>
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={charging ? '#4BE3A0' : '#6EE7FF'} /><stop offset=".5" stopColor="#5B8CFF" /><stop offset="1" stopColor="#B26BFF" />
          </linearGradient>
        </defs>
        <circle cx="90" cy="90" r="70" fill="none" stroke="rgba(255,255,255,.1)" strokeWidth="14" />
        <circle className="arc" cx="90" cy="90" r="70" fill="none" stroke={`url(#${gid})`} strokeWidth="14" strokeLinecap="round"
          strokeDasharray={`${(p / 100) * c} ${c}`} transform="rotate(-90 90 90)" />
      </svg>
      <div className="center">
        <b>{soc === null ? '–' : `${Math.round(soc)}%`}</b>
        {sub && <small>{sub}</small>}
      </div>
    </div>
  );
}

/** Sylwetka auta (własna, ogólna – bez odwzorowania konkretnego modelu). */
export function CarArt() {
  const gid = 'g' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  return (
    <svg className="car-art" viewBox="0 0 420 140" aria-hidden="true">
      <defs><linearGradient id={gid} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#5B8CFF" /><stop offset="1" stopColor="#B26BFF" /></linearGradient></defs>
      <ellipse cx="210" cy="122" rx="190" ry="10" fill="#5B6BFF" opacity=".35" />
      <path d="M22 100c4-20 40-30 92-36l52-30c16-9 40-12 70-12h28c26 0 44 6 62 18l40 26c30 4 46 14 50 28v8c0 4-3 6-6 6H28c-4 0-7-3-6-8z" fill={`url(#${gid})`} opacity=".9" />
      <path d="M150 62l30-22c12-7 26-9 46-9h22v31z M262 31c18 1 30 6 44 16l18 15h-62z" fill="#0B1030" opacity=".55" />
      <circle cx="104" cy="108" r="22" fill="#0B1030" stroke="#C9CFFF" strokeWidth="4" />
      <circle cx="318" cy="108" r="22" fill="#0B1030" stroke="#C9CFFF" strokeWidth="4" />
    </svg>
  );
}

/** Miniatura trasy: punkty GPS rzutowane do prostokąta, linia rysuje się przy wczytaniu. */
export function MiniRoute({ points }: { points: { lat: number; lon: number }[] }) {
  const gid = 'g' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const W = 300, H = 130, pad = 14;
  if (points.length < 2) return <svg className="mini-route" viewBox={`0 0 ${W} ${H}`} aria-hidden="true" />;
  const kx = Math.cos((points[0].lat * Math.PI) / 180);
  const xs = points.map((p) => p.lon * kx), ys = points.map((p) => -p.lat);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const s = Math.min((W - 2 * pad) / (x1 - x0 || 1e-9), (H - 2 * pad) / (y1 - y0 || 1e-9));
  const ox = (W - (x1 - x0) * s) / 2, oy = (H - (y1 - y0) * s) / 2;
  const pts = xs.map((x, i) => [ox + (x - x0) * s, oy + (ys[i] - y0) * s]);
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const [a, b] = [pts[0], pts[pts.length - 1]];
  return (
    <svg className="mini-route" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <defs><linearGradient id={gid} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#6EE7FF" /><stop offset="1" stopColor="#B26BFF" /></linearGradient></defs>
      <path d="M0 33h300M0 66h300M0 99h300M75 0v130M150 0v130M225 0v130" stroke="rgba(255,255,255,.06)" />
      <path className="draw" d={d} fill="none" stroke={`url(#${gid})`} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"
        pathLength={1000} strokeDasharray="1000" style={{ ['--len' as string]: 1000 }} />
      <circle cx={a[0]} cy={a[1]} r="6" fill="#6EE7FF" /><circle cx={b[0]} cy={b[1]} r="6" fill="#B26BFF" />
    </svg>
  );
}

/** Wykres powierzchniowy (sparkline) z rysującą się linią. */
export function Sparkline({ values }: { values: (number | null)[] }) {
  const gid = 'g' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const v = values.filter((x): x is number => x !== null && Number.isFinite(x));
  const W = 300, H = 100;
  if (v.length < 2) return <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="110" aria-hidden="true" />;
  const min = Math.min(...v), max = Math.max(...v), span = max - min || 1;
  const pts = v.map((y, i) => [(i / (v.length - 1)) * W, 12 + (1 - (y - min) / span) * (H - 30)]);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="110" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#7B6BFF" stopOpacity=".55" /><stop offset="1" stopColor="#7B6BFF" stopOpacity="0" /></linearGradient></defs>
      <path d={`${line} L${W} ${H} L0 ${H} Z`} fill={`url(#${gid})`} />
      <path className="draw" d={line} fill="none" stroke="#A99BFF" strokeWidth="3" vectorEffect="non-scaling-stroke"
        pathLength={1000} strokeDasharray="1000" style={{ ['--len' as string]: 1000 }} />
    </svg>
  );
}

/** Słupki energii z ostatnich 7 dni; najwyższy podświetlony. */
export function WeekBars({ days }: { days: { label: string; kwh: number }[] }) {
  const max = Math.max(...days.map((d) => d.kwh), 1);
  return (
    <div className="bars">
      {days.map((d, i) => (
        <div key={i} title={`${d.label}: ${d.kwh.toFixed(1)} kWh`}>
          <div className="bar-wrap">
            <div className={`bar ${d.kwh === 0 ? 'empty' : d.kwh === max ? 'top' : ''}`}
              style={{ height: `${d.kwh === 0 ? 8 : Math.max(10, (d.kwh / max) * 100)}%`, animationDelay: `${0.1 + i * 0.12}s` }} />
          </div>
          <span>{d.label}</span>
        </div>
      ))}
    </div>
  );
}

export const chargeLabel = (c: string | null) => (c ? CHARGE[c] ?? c : null);
