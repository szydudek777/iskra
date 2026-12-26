/**
 * Dane strukturalne schema.org (JSON-LD) dla wyszukiwarek i asystentów AI.
 * Ceny (offers) pochodzą z src/lib/pricing.ts. W obu językach w złotych, bo tylko w nich można dziś zapłacić.
 */
import { APP_URL, COMPANY, CONTACT_EMAIL, SITE_URL } from './config';
import { PATHS, type Lang } from './paths';
import { SALES_FROM, TIERS } from './pricing';
import { DEFINITION, FAQ_PL, FAQ_EN } from '../i18n/geo';
import pl from '../i18n/pl';
import en from '../i18n/en';

const abs = (p: string) => new URL(p, SITE_URL).href;
const ORG_ID = `${SITE_URL}/#organization`;
const SITE_ID = `${SITE_URL}/#website`;
const APP_ID = `${SITE_URL}/#app`;

/** Na każdej stronie: kto stoi za stroną i jaka to witryna. */
export function baseGraph(lang: Lang) {
  return [
    {
      '@type': 'Organization', '@id': ORG_ID, name: 'Mileva', url: SITE_URL,
      logo: abs('/favicon.svg'),
      description: lang === 'pl' ? pl.pos : en.pos,
      legalName: COMPANY.name, vatID: `PL${COMPANY.taxId}`, email: CONTACT_EMAIL,
      address: { '@type': 'PostalAddress', streetAddress: COMPANY.street, postalCode: COMPANY.postalCode, addressLocality: COMPANY.city, addressCountry: 'PL' },
    },
    {
      '@type': 'WebSite', '@id': SITE_ID, name: 'Mileva', url: SITE_URL,
      inLanguage: ['pl', 'en'], publisher: { '@id': ORG_ID },
    },
  ];
}

/** Opis aplikacji: definicja, funkcje, języki, platforma. */
export function appNode(lang: Lang) {
  const t = lang === 'pl' ? pl : en;
  return {
    '@type': 'SoftwareApplication', '@id': APP_ID, name: 'Mileva',
    alternateName: lang === 'pl' ? 'Mileva – statystyki i analizy Tesli' : 'Mileva – Tesla statistics and analytics',
    description: DEFINITION[lang],
    url: abs(PATHS[lang].home),
    applicationCategory: 'UtilitiesApplication',
    applicationSubCategory: lang === 'pl' ? 'Statystyki i analizy dla właścicieli aut Tesla' : 'Statistics and analytics for Tesla owners',
    operatingSystem: 'Web browser (Windows, macOS, Linux, iOS, Android)',
    browserRequirements: 'Requires a modern web browser with JavaScript.',
    inLanguage: ['pl', 'en'],
    installUrl: APP_URL,
    screenshot: abs('/img/panel.jpg'),
    audience: { '@type': 'Audience', audienceType: lang === 'pl' ? 'Właściciele aut Tesla' : 'Tesla owners', geographicArea: { '@type': 'Place', name: 'Europe' } },
    featureList: [...t.pillars.flatMap((p) => p.p), ...t.extras.map((e) => e.t)],
    isAccessibleForFree: false,
    offers: {
      '@type': 'Offer', url: `${abs(PATHS[lang].home)}#cennik`, price: TIERS[0].price.toFixed(2), priceCurrency: 'PLN', validFrom: SALES_FROM,
      seller: { '@id': ORG_ID },
      priceSpecification: TIERS.map((t, i) => ({
        '@type': 'UnitPriceSpecification', price: t.price.toFixed(2), priceCurrency: 'PLN', valueAddedTaxIncluded: true,
        unitText: lang === 'pl' ? 'auto za miesiąc' : 'car per month',
        eligibleQuantity: { '@type': 'QuantitativeValue', minValue: t.from, ...(TIERS[i + 1] ? { maxValue: TIERS[i + 1].from - 1 } : {}) },
      })),
    },
    publisher: { '@id': ORG_ID },
  };
}

export function faqNode(lang: Lang) {
  const faq = lang === 'pl' ? FAQ_PL : FAQ_EN;
  return {
    '@type': 'FAQPage', '@id': `${abs(PATHS[lang].home)}#faq`, inLanguage: lang,
    mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
  };
}

export function pageNode(lang: Lang, path: string, name: string, description: string, extra: Record<string, unknown> = {}) {
  return {
    '@type': 'WebPage', '@id': abs(path), url: abs(path), name, description, inLanguage: lang,
    isPartOf: { '@id': SITE_ID }, about: { '@id': APP_ID }, ...extra,
  };
}

/** Artykuł poradnika: tytuł, daty i wydawca. */
export function articleNode(path: string, headline: string, description: string, published: string, modified: string) {
  return {
    '@type': 'Article', '@id': `${abs(path)}#article`, headline, description, inLanguage: 'pl',
    mainEntityOfPage: abs(path), datePublished: published, dateModified: modified,
    author: { '@id': ORG_ID }, publisher: { '@id': ORG_ID }, image: abs('/img/panel.jpg'),
  };
}

export function breadcrumb(lang: Lang, items: { name: string; path: string }[]) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name, item: abs(it.path) })),
  };
}

/** Gotowy tekst do <script type="application/ld+json">, z bezpiecznym „<”. */
export function ldJson(graph: unknown[]) {
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c');
}
