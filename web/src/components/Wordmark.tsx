import { useId } from 'react';

/**
 * Logotyp Mileva (milEVa) w stylu „Wyładowanie C1”: kursywa, EV w gradiencie Zorzy rozcięte cienką błyskawicą.
 * Litery są zamienione na krzywe (Inter Display Italic), więc logo nie zależy od wczytanych fontów.
 * Pozostałe litery mają kolor tekstu (currentColor).
 */
const PRE = 'M2.15 100H16.31L23.3 57.7C25.11 46.56 33.97 40.11 42.63 40.11C50.29 40.11 54.99 45.01 53.64 53.07L45.86 100H59.82L67.07 56.16C68.62 47.16 75.93 40.11 85.8 40.11C93.12 40.11 98.63 43.87 96.95 54.08L89.36 100H103.59L111.18 53.88C114 36.82 104.6 27.69 91.04 27.69C80.77 27.69 71.97 32.93 67 40.72C64.99 33.26 57.94 27.69 48.21 27.69C39.88 27.69 31.56 31.79 25.78 40.25L27.59 29.1H13.83ZM116.57 100H130.74L142.49 29.1H128.32ZM137.45 16.68C142.36 16.68 146.99 12.79 147.73 7.95C148.6 3.12 145.24 -0.78 140.34 -0.78C135.37 -0.78 130.81 3.12 130 7.95C129.26 12.79 132.55 16.68 137.45 16.68ZM174.54 -0.04H160.37L143.79 100H157.95Z';
const EV = 'M173.45 100H247.98L251.34 79.46H200.98L204.27 59.72H250.8L254.09 39.78H207.56L210.72 20.51H261.14L264.49 -0.04H190.04ZM283.52 100H314.94L365.02 -0.04H338.17L317.29 43.94C312.45 54.61 307.55 65.83 302.31 77.71C300.97 65.83 299.63 54.61 298.09 43.94L291.37 -0.04H265.72Z';
const POST = 'M384.75 101.41C393.95 101.41 402.48 97.45 408.59 89.32H408.79L407.04 100H420.87L432.62 29.1H418.79L417.05 39.31H416.91C413.69 31.52 406.04 27.69 396.84 27.69C378.51 27.69 363.67 42.66 360.05 64.55C356.49 86.51 366.22 101.41 384.75 101.41ZM389.59 89.19C378.24 89.19 371.8 80.53 374.41 64.55C377.1 48.5 386.37 39.84 397.78 39.84C409.86 39.84 416.04 49.65 413.56 64.55C411.07 79.46 401.74 89.19 389.59 89.19Z';
const BOLT = 'M281.9 -12L255.1 50L278.3 50L249.7 112';

export default function Wordmark({ className = 'wordmark', title = 'Mileva' }: { className?: string; title?: string }) {
  const id = 'wm' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  return (
    <svg className={className} viewBox="-4 -10 440 114" role="img" aria-label={title}>
      <defs>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6EE7FF" /><stop offset=".5" stopColor="#5B8CFF" /><stop offset="1" stopColor="#B26BFF" />
        </linearGradient>
        <mask id={`${id}m`} maskUnits="userSpaceOnUse" x="-20" y="-30" width="480" height="160">
          <rect x="-20" y="-30" width="480" height="160" fill="#fff" />
          <path d={BOLT} stroke="#000" strokeWidth="10" fill="none" strokeMiterlimit="10" />
        </mask>
      </defs>
      <path d={PRE} fill="currentColor" />
      <path d={EV} fill={`url(#${id}g)`} mask={`url(#${id}m)`} />
      <path d={POST} fill="currentColor" />
    </svg>
  );
}

/** Litery EV ikony (64×64), z błyskawicą do wycięcia. */
export const ICON_EV = 'M0.13 43H16.39L17.12 38.52H6.14L6.86 34.21H17.01L17.72 29.86H7.57L8.26 25.66H19.26L20 21.17H3.75ZM23.8 43H30.66L41.58 21.17H35.72L31.17 30.77C30.11 33.1 29.04 35.54 27.9 38.14C27.61 35.54 27.32 33.1 26.98 30.77L25.51 21.17H19.92Z';
export const ICON_EV_X = 11.34;
export const ICON_BOLT = 'M38 12L29 32L36.5 32L26 53';
