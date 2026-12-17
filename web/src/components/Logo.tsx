import { useId } from 'react';
import { MONO, SKEW } from './brand';

/** Wariant logo: A kafelek z iskrą (Iskra), B iskra-gwiazda, C licznik z iskrą, D monogram mEV (Mileva, od 0.25.0). */
export type LogoVariant = 'A' | 'B' | 'C' | 'D';
export const LOGO_VARIANT: LogoVariant = 'D';

const star = (cx: number, cy: number, r: number) => {
  const k = r * 0.12;
  return `M${cx} ${cy - r}C${cx + k} ${cy - k} ${cx + k} ${cy - k} ${cx + r} ${cy}C${cx + k} ${cy + k} ${cx + k} ${cy + k} ${cx} ${cy + r}`
    + `C${cx - k} ${cy + k} ${cx - k} ${cy + k} ${cx - r} ${cy}C${cx - k} ${cy - k} ${cx - k} ${cy - k} ${cx} ${cy - r}Z`;
};

export default function Logo({ variant = LOGO_VARIANT, className = 'logo' }: { variant?: LogoVariant; className?: string }) {
  // Unikalne id gradientu: logo występuje kilka razy (menu boczne i górny pasek), a ukryte nie może „zabrać” gradientu
  const id = 'logo' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const grad = (
    <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stopColor="#6EE7FF" /><stop offset=".5" stopColor="#5B8CFF" /><stop offset="1" stopColor="#B26BFF" />
    </linearGradient>
  );
  return (
    <svg className={className} viewBox="0 0 64 64" aria-hidden="true">
      {variant === 'A' && <>
        <defs>{grad}<linearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".35" /><stop offset=".5" stopColor="#fff" stopOpacity="0" /></linearGradient></defs>
        <rect x="3" y="3" width="58" height="58" rx="17" fill={`url(#${id})`} />
        <rect x="3" y="3" width="58" height="58" rx="17" fill={`url(#${id}s)`} />
        <path d="M35.5 11 17.5 35.5h12.5l-3 17.5 19.5-26H33.5z" fill="#fff" />
        <path className="logo-spark" d={star(48, 15, 6.5)} fill="#fff" />
      </>}
      {variant === 'D' && <>
        <defs>{grad}<linearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".28" /><stop offset=".5" stopColor="#fff" stopOpacity="0" /></linearGradient>
          <mask id={`${id}m`} maskUnits="userSpaceOnUse" x="-50" y="-50" width="500" height="220"><rect x="-50" y="-50" width="500" height="220" fill="#fff" /><path d={MONO.bolt} stroke="#000" strokeWidth="12" fill="none" /></mask></defs>
        <rect width="64" height="64" rx="14.5" fill="#10163a" />
        <rect width="64" height="64" rx="14.5" fill={`url(#${id}s)`} />
        <g transform={`translate(${MONO.tx} ${MONO.ty}) scale(${MONO.s}) translate(0 100) skewX(${SKEW}) translate(0 -100)`}>
          <path d={MONO.m} fill="#fff" />
          <g mask={`url(#${id}m)`}>
            <path transform={`translate(${MONO.ex} 0)`} d={MONO.e} fill={`url(#${id})`} />
            <path transform={`translate(${MONO.vx} 0)`} d={MONO.v} fill={`url(#${id})`} />
          </g>
        </g>
      </>}
      {variant === 'B' && <>
        <defs>{grad}</defs>
        <path d="M30 3C31.5 21 37 27.5 57 30C37 32.5 31.5 39 30 61C28.5 39 23 32.5 3 30C23 27.5 28.5 21 30 3Z" fill={`url(#${id})`} />
        <path className="logo-spark" d={star(52, 11, 6)} fill="#6EE7FF" />
        <path d={star(50, 52, 4)} fill="#B26BFF" />
      </>}
      {variant === 'C' && <>
        <defs>{grad}</defs>
        <circle cx="32" cy="32" r="25" fill="none" stroke="#fff" strokeOpacity=".12" strokeWidth="6" />
        <path d="M32 7A25 25 0 1 1 9.5 21" fill="none" stroke={`url(#${id})`} strokeWidth="6" strokeLinecap="round" />
        <path d="M34.5 17 22 35h9l-2.5 13L42 29h-9.5z" fill={`url(#${id})`} />
        <circle cx="9.5" cy="21" r="5" fill="#fff" />
        <path className="logo-spark" d={star(9.5, 21, 9)} fill="#fff" />
      </>}
    </svg>
  );
}

export const Aurora = () => <div className="aurora" aria-hidden="true"><i /><i /><i /></div>;
