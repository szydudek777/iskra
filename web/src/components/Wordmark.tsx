import { useId } from 'react';
import { SKEW, WORD, WORD_W } from './brand';

/**
 * Napis MILEVA (0.25.0): kursywa, EV w gradiencie Zorzy, ostatnie A jako droga z linią środkową w gradiencie.
 * Litery są narysowane jako krzywe (brand.ts), więc napis nie zależy od fontów. Białe litery mają kolor tekstu (currentColor).
 */
export default function Wordmark({ className = 'wordmark', title = 'Mileva' }: { className?: string; title?: string }) {
  const id = 'wm' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  return (
    <svg className={className} viewBox={`-4 -6 ${WORD_W + 8} 112`} role="img" aria-label={title}>
      <defs>
        <linearGradient id={`${id}g`} gradientUnits="userSpaceOnUse" x1="241" y1="0" x2="440" y2="100">
          <stop offset="0" stopColor="#6EE7FF" /><stop offset=".5" stopColor="#5B8CFF" /><stop offset="1" stopColor="#B26BFF" />
        </linearGradient>
      </defs>
      <g transform={`translate(0 100) skewX(${SKEW}) translate(0 -100)`}>
        {WORD.map((p, i) => <path key={i} d={p.d} fill={p.grad ? `url(#${id}g)` : 'currentColor'} fillRule="evenodd" />)}
      </g>
    </svg>
  );
}
