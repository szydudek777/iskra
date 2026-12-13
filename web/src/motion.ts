/** false, gdy użytkownik włączył w systemie „ogranicz ruch” – wtedy wykresy rysują się bez animacji. */
export const MOTION = typeof window === 'undefined' || !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
