/** Adresy podstron w obu językach. */
export const PATHS = {
  pl: { home: '/', compare: '/porownanie/', terms: '/regulamin/', privacy: '/polityka-prywatnosci/' },
  en: { home: '/en/', compare: '/en/comparison/', terms: '/en/terms/', privacy: '/en/privacy/' },
} as const;
export type Lang = keyof typeof PATHS;
export type PageKey = keyof (typeof PATHS)['pl'];
/** Strony do mapy witryny (sitemap.xml) i llms.txt. Regulamin i polityka mają noindex, dopóki są zapowiedzią. */
export const INDEXED: PageKey[] = ['home', 'compare'];
