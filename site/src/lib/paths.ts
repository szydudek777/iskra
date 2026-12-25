/** Adresy podstron w obu językach. */
export const PATHS = {
  pl: { home: '/', features: '/funkcje/', compare: '/porownanie/', terms: '/regulamin/', privacy: '/polityka-prywatnosci/', access: '/dostep/' },
  en: { home: '/en/', features: '/en/features/', compare: '/en/comparison/', terms: '/en/terms/', privacy: '/en/privacy/', access: '/en/access/' },
} as const;
export type Lang = keyof typeof PATHS;
export type PageKey = keyof (typeof PATHS)['pl'];
/** Strony do mapy witryny (sitemap.xml) i llms.txt. */
export const INDEXED: PageKey[] = ['home', 'features', 'compare', 'access', 'terms', 'privacy'];
