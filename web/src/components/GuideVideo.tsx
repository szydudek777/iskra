/** Film „Pierwsze kroki”: logowanie, zgoda na lokalizację, połączenie Tesli, klucz Milevy, telemetria i krótki przegląd aplikacji (ok. 3 min). */
import { t } from '../i18n';
export default function GuideVideo({ compact }: { compact?: boolean }) {
  return (
    <div className={`guide-video${compact ? ' compact' : ''}`}>
      <video controls playsInline preload="none" poster="/guide/pierwsze-kroki.jpg">
        <source src="/guide/pierwsze-kroki.mp4" type="video/mp4" />
      </video>
      <p className="muted">{t('Film „Pierwsze kroki z Milevą” (3 min): połączenie konta Tesli, dodanie klucza w aucie i włączenie telemetrii.')}</p>
    </div>
  );
}
