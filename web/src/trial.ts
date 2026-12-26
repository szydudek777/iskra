import type { Me } from './api';
import { locale, plural, t } from './i18n';

export const trialDate = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString(locale(), { day: 'numeric', month: 'long', timeZone: 'UTC' });

/** Jedno zdanie o okresie próbnym albo opłaconym dostępie (menu konta i Ustawienia); null dla kont bez limitu. */
export function trialText({ trial, subscription: sub }: Pick<Me, 'trial' | 'subscription'>): string | null {
  if (!trial || trial.status === 'none') return null;
  if (sub?.status === 'active') return t('Dostęp opłacony do {day}', { day: trialDate(sub.paidUntil!) });
  if (sub?.graceUntil) return t('Czekamy na Twój przelew. Dane zapisujemy do {day}.', { day: trialDate(sub.graceUntil) });
  if (sub?.status === 'expired' && trial.status === 'ended') return trial.paused ? t('Opłacony dostęp się skończył. Historia zostaje, ale nowe dane się nie zapisują.') : null;
  if (trial.status === 'waiting') return t('Okres próbny: 14 dni, ruszy po połączeniu konta Tesli');
  if (trial.status === 'ended') return trial.paused ? t('Okres próbny się skończył. Historia zostaje, ale nowe dane się nie zapisują.') : t('Okres próbny się skończył. Mileva działa dalej bezpłatnie.');
  const n = trial.daysLeft ?? 0;
  if (n === 0) return t('Okres próbny: dziś jest ostatni dzień');
  return t('Okres próbny do {day}, {left}', { day: trialDate(trial.lastDay!), left: `${plural(n, ['został', 'zostały', 'zostało'], ['', ''])} ${n} ${plural(n, ['dzień', 'dni', 'dni'], ['day left', 'days left'])}`.trim() });
}
