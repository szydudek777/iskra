/**
 * Cennik: jedyne miejsce z kwotami. Korzystają z niego kalkulator na stronie głównej, FAQ, fakty, porównanie,
 * llms.txt i dane strukturalne. Kwoty są też w regulaminie (§5 w src/legal/, PL i EN): zmieniaj je razem.
 * Ceny brutto za auto i miesiąc; próg `from` to numer auta, od którego obowiązuje cena. `price` w złotych, `eur` w euro.
 * Wersja angielska pokazuje euro, ale aplikacja przyjmuje na razie tylko złotówki. Dlatego przy każdej cenie w euro
 * strona podaje też kwotę w złotych. Po uruchomieniu płatności w euro usuń te dopiski i popraw §5 ust. 4 regulaminu.
 */
import type { Lang } from './paths';

export const TIERS = [
  { from: 1, price: 19.9, eur: 5 },
  { from: 2, price: 18.99, eur: 4.8 },
  { from: 6, price: 17.99, eur: 4.5 },
] as const;

/** Dzień, od którego najwcześniej przyjmujemy płatności. */
export const SALES_FROM = '2027-01-29';

/** Kwota w zapisie danego języka, np. „19,90 zł” albo „PLN 19.90”. */
export const money = (v: number, lang: Lang) =>
  lang === 'pl' ? `${v.toFixed(2).replace('.', ',')} zł` : `PLN ${v.toFixed(2)}`;

/** Ceny kolejnych progów w złotych jako gotowe teksty. */
export const prices = (lang: Lang) => TIERS.map((t) => money(t.price, lang));

/** Ceny kolejnych progów w euro, np. „€4.80” (tylko wersja angielska). */
export const pricesEur = () => TIERS.map((t) => `€${t.eur.toFixed(2)}`);
