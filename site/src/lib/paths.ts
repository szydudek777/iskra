/** Adresy podstron w obu językach. */
export const PATHS = {
  pl: { home: '/', features: '/funkcje/', business: '/dla-firm/', compare: '/porownanie/', terms: '/regulamin/', privacy: '/polityka-prywatnosci/', access: '/dostep/', company: '/dane-spolki/', processors: '/podwykonawcy/' },
  en: { home: '/en/', features: '/en/features/', business: '/en/business/', compare: '/en/comparison/', terms: '/en/terms/', privacy: '/en/privacy/', access: '/en/access/', company: '/en/company-details/', processors: '/en/sub-processors/' },
} as const;
export type Lang = keyof typeof PATHS;
export type PageKey = keyof (typeof PATHS)['pl'];
/** Strony do mapy witryny (sitemap.xml) i llms.txt. */
export const INDEXED: PageKey[] = ['home', 'features', 'business', 'compare', 'access', 'terms', 'privacy', 'processors', 'company'];
