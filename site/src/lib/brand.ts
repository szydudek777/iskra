// Kopia web/src/components/brand.ts (kształty logo). Zmieniasz logo w aplikacji? Skopiuj plik także tutaj.
/**
 * Kształty znaku Mileva (0.25.0), rysowane od zera, nie z kroju pisma.
 * Litery mają wysokość 100 jednostek, linię bazową y=100 i kursywę skewX(-11°) wokół linii bazowej.
 * Napis: MILEVA, EV w gradiencie Zorzy, ostatnie A to droga z linią środkową w gradiencie.
 * Ikona: monogram „mEV” (białe m, EV w gradiencie, cienka błyskawica przez EV).
 */
export const SKEW = -11;

/** Napis MILEVA: kształty liter (już na swoich miejscach) i czy są w gradiencie. */
export const WORD: { d: string; grad: boolean }[] = [
  { d: 'M0 0h21v100h-21zM91 0h21v100h-21zM21 0L41 0L56 46L71 0L91 0L66 72L46 72Z', grad: false },
  { d: 'M126 0h21v100h-21z', grad: false },
  { d: 'M161 0L182 0L182 80L227 80L227 100L161 100Z', grad: false },
  { d: 'M241 0h21v100h-21zM262 0h45v20h-45zM262 40h37v20h-37zM262 80h45v20h-45z', grad: true },
  { d: 'M321 0L344 0L367 70L390 0L413 0L378 100L356 100Z', grad: true },
  { d: 'M427 100L467 0L473 0L453 100ZM497 100L477 0L483 0L523 100Z', grad: false },
  { d: 'M469.5 72L480.5 72L483 100L467 100ZM471.5 40L478.5 40L479.8 60L470.2 60ZM473.2 12L476.8 12L477.5 28L472.5 28Z', grad: true },
];
/** Szerokość napisu po pochyleniu (do viewBox). */
export const WORD_W = 542;

export const MONO = {
  m: 'M0 100V28H19V37Q26 27 40 27Q53 27 57 38Q64 27 78 27Q97 27 97 50V100H77V55Q77 45 68 45Q58 45 58 56V100H39V55Q39 45 30 45Q19 45 19 57V100Z',
  e: 'M0 0h21v100h-21zM21 0h45v20h-45zM21 40h37v20h-37zM21 80h45v20h-45z',
  v: 'M0 0L23 0L46 70L69 0L92 0L57 100L35 100Z',
  ex: 104, vx: 173,
  bolt: 'M180.8 -14L161.6 50L178.2 50L157.8 114',
  /** Skala i położenie monogramu w kafelku 64×64 (wyśrodkowane po pochyleniu). */
  s: 0.1758, tx: 7.0, ty: 23.21,
};
