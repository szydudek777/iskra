/** Adresy podstron w obu językach. */
export const PATHS = {
  pl: { home: '/', terms: '/regulamin/', privacy: '/polityka-prywatnosci/' },
  en: { home: '/en/', terms: '/en/terms/', privacy: '/en/privacy/' },
} as const;
export type Lang = keyof typeof PATHS;
export type PageKey = keyof (typeof PATHS)['pl'];
