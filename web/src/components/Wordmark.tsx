import { useId } from 'react';

/**
 * Logotyp EVoke (kierunek „Wyładowanie C1”): kursywa, EV w gradiencie Zorzy rozcięte błyskawicą.
 * Litery są zamienione na krzywe (Inter Display Italic), więc logo nie zależy od wczytanych fontów.
 * „oke” ma kolor tekstu (currentColor).
 */
const EV = 'M0.6 100H75.13L78.49 79.46H28.13L31.42 59.72H77.95L81.24 39.78H34.71L37.87 20.51H88.29L91.64 -0.04H17.19ZM110.67 100H142.09L192.17 -0.04H165.32L144.44 43.94C139.6 54.61 134.7 65.83 129.46 77.71C128.12 65.83 126.78 54.61 125.23 43.94L118.52 -0.04H92.87Z';
const OKE = 'M217.93 101.61C241.97 101.61 257.68 80.46 257.68 57.57C257.68 39.58 246.67 27.49 228.54 27.49C204.71 27.49 188.73 48.71 188.73 71.8C188.73 89.66 199.8 101.61 217.93 101.61ZM218.54 89.39C208.53 89.39 202.89 82.88 202.89 72C202.89 56.29 212.09 39.71 227.94 39.71C237.81 39.71 243.51 46.29 243.51 57.3C243.51 72.54 234.78 89.39 218.54 89.39ZM260.79 100H274.95L279.12 75.09L287.44 68.11L307.58 100H324.97L299.66 59.58L334.71 29.1H317.12L281.87 59.38H281.67L291.54 -0.04H277.37ZM360.44 101.61C377.7 101.61 389.92 92.21 394.89 78.31H381.05C378.1 85.1 371.19 89.79 361.38 89.79C348.22 89.79 345.2 81 345.47 70.93C379.64 70.46 397.1 65.16 397.1 47.97C397.1 34.74 386.69 27.49 371.79 27.49C349.23 27.49 332.18 44.27 331.51 70.12C330.77 91.81 342.65 101.61 360.44 101.61ZM346.68 60.19C349.3 48.64 356.35 39.37 370.31 39.37C378.84 39.37 383.34 42.66 383.34 48.17C383.34 55.96 375.62 59.85 346.68 60.19Z';
const BOLT = 'M109.0 -12L82.2 50L105.5 50L76.9 112';

export default function Wordmark({ className = 'wordmark', title = 'EVoke' }: { className?: string; title?: string }) {
  const id = 'wm' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  return (
    <svg className={className} viewBox="-4 -10 410 114" role="img" aria-label={title}>
      <defs>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6EE7FF" /><stop offset=".5" stopColor="#5B8CFF" /><stop offset="1" stopColor="#B26BFF" />
        </linearGradient>
        <mask id={`${id}m`} maskUnits="userSpaceOnUse" x="-20" y="-30" width="440" height="160">
          <rect x="-20" y="-30" width="440" height="160" fill="#fff" />
          <path d={BOLT} stroke="#000" strokeWidth="10" fill="none" strokeMiterlimit="10" />
        </mask>
      </defs>
      <path d={EV} fill={`url(#${id}g)`} mask={`url(#${id}m)`} />
      <path d={OKE} fill="currentColor" />
    </svg>
  );
}

/** Litery EV ikony (64×64), z błyskawicą do wycięcia. */
export const ICON_EV = 'M0.13 43H16.39L17.12 38.52H6.14L6.86 34.21H17.01L17.72 29.86H7.57L8.26 25.66H19.26L20 21.17H3.75ZM23.8 43H30.66L41.58 21.17H35.72L31.17 30.77C30.11 33.1 29.04 35.54 27.9 38.14C27.61 35.54 27.32 33.1 26.98 30.77L25.51 21.17H19.92Z';
export const ICON_EV_X = 11.34;
export const ICON_BOLT = 'M38 12L29 32L36.5 32L26 53';
