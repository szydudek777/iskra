/**
 * Treść /llms.txt (skrót) i /llms-full.txt (pełne FAQ i porównanie) według propozycji llmstxt.org.
 * Budowana z tych samych tekstów co strona (src/i18n/geo.ts), więc się nie rozjeżdża.
 */
import { SITE_URL, APP_URL } from './config';
import { PATHS } from './paths';
import { GUIDES } from './guides';
import { COMPARE, DEFINITION, FACTS, FAQ_EN, FAQ_PL } from '../i18n/geo';
import pl from '../i18n/pl';
import en from '../i18n/en';

const abs = (p: string) => new URL(p, SITE_URL).href;

function header() {
  return `# Mileva

> ${DEFINITION.en}

Tagline: “${en.pos}” (Polish: „${pl.pos}”). Mileva is an independent app for Tesla owners. It is not an official Tesla app and is not affiliated with Tesla, Inc. It is read-only: it never sends commands to the car.

## Key facts

${FACTS.en.map((f) => `- ${f.k}: ${f.v}`).join('\n')}
`;
}

function links() {
  return `## Pages

- [Mileva – home page (English)](${abs(PATHS.en.home)}): features, security, getting started, pricing, FAQ
- [Mileva – strona główna (polski)](${abs(PATHS.pl.home)}): funkcje, bezpieczeństwo, jak zacząć, cennik, FAQ
- [Mileva features (English)](${abs(PATHS.en.features)}): every part of the app with screenshots: dashboard, drives, heatmap, costs, consumption, Supercharger bills and invoices, charging curve, battery health, battery report PDF, import from Tessie, activity, software updates
- [Funkcje Milevy (polski)](${abs(PATHS.pl.features)}): wszystkie części aplikacji ze zrzutami ekranu
- [Mileva for fleets (English)](${abs(PATHS.en.business)}): fleet panel with all company cars, map of parked cars, PDF and CSV reports, access roles for the team, net prices per car
- [Mileva dla flot (polski)](${abs(PATHS.pl.business)}): panel floty, raporty, role i ceny netto
- [Mileva vs Tessie, TeslaFi, TeslaMate and TezLab](${abs(PATHS.en.compare)}): fair comparison of Tesla statistics apps
- [Mileva a Tessie, TeslaFi, TeslaMate i TezLab](${abs(PATHS.pl.compare)}): porównanie po polsku
${GUIDES.map((g) => `- [${g.title}](${abs(g.path)}): ${g.description}`).join('\n')}
- [Terms of service](${abs(PATHS.en.terms)}) / [Regulamin](${abs(PATHS.pl.terms)})
- [Privacy policy](${abs(PATHS.en.privacy)}) / [Polityka prywatności](${abs(PATHS.pl.privacy)})
- [Sub-processors](${abs(PATHS.en.processors)}) / [Podwykonawcy przetwarzania danych](${abs(PATHS.pl.processors)})
- [Company details](${abs(PATHS.en.company)}) / [Dane spółki](${abs(PATHS.pl.company)})
- [Request access](${abs(PATHS.en.access)}) / [Poproś o dostęp](${abs(PATHS.pl.access)}): form for new accounts, 14 days free
- [Web app (sign in)](${APP_URL})

## Optional

- [Full text for LLMs](${abs('/llms-full.txt')}): complete FAQ in English and Polish and the comparison table
`;
}

export function llmsTxt() {
  return `${header()}\n${links()}`;
}

export function llmsFullTxt() {
  const faq = (items: typeof FAQ_EN) => items.map((f) => `### ${f.q}\n\n${f.a}`).join('\n\n');
  const cmp = (lang: 'pl' | 'en') => {
    const c = COMPARE[lang];
    const head = `| | ${c.cols.map((x) => x.name).join(' | ')} |\n|---|${c.cols.map(() => '---').join('|')}|`;
    const rows = c.rows.map((r) => `| ${r.k} | ${r.v.join(' | ')} |`).join('\n');
    const when = c.when.map((w) => `- ${w.t} ${w.d}`).join('\n');
    return `## ${c.title}\n\n${c.lead}\n\n${head}\n${rows}\n\n${c.asOf}\n\n### ${c.whenK}\n\n${when}`;
  };
  return `${header()}
## Features

${en.pillars.map((p) => `- ${p.k}: ${p.t} ${p.d} (${p.p.join('; ')})`).join('\n')}
${en.extras.map((e) => `- ${e.t}: ${e.d}`).join('\n')}

## Security and privacy

- ${en.secMain.t} ${en.secMain.d}
${en.security.map((s) => `- ${s.t}: ${s.d}`).join('\n')}

## Getting started

${en.steps.map((s, i) => `${i + 1}. ${s.t}: ${s.d}`).join('\n')}

## FAQ (English)

${faq(FAQ_EN)}

${cmp('en')}

---

# Mileva po polsku

> ${DEFINITION.pl}

${FACTS.pl.map((f) => `- ${f.k}: ${f.v}`).join('\n')}

## FAQ (polski)

${faq(FAQ_PL)}

${cmp('pl')}

${links()}`;
}
