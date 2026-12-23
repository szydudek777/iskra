import { t } from '../i18n';

/** Objaśnienie pod wykresem: skąd są dane i jak je czytać. Teksty przekazujemy już przetłumaczone przez t(). */
export default function ChartInfo({ source, meaning }: { source: string; meaning: string }) {
  return (
    <div className="chart-info">
      <p><b>{t('Co oznacza:')}</b> {meaning}</p>
      <p><b>{t('Skąd dane:')}</b> {source}</p>
    </div>
  );
}
