/** Film „Pierwsze kroki”: logowanie, zgoda na lokalizację, połączenie Tesli, wygląd aut, klucz Milevy, telemetria, miejsca i ceny prądu (ok. 4 min). */
import { useRef } from 'react';
import { GUIDE_POSTER, GUIDE_SRC, openGuideWindow } from '../guideWindow';
import { t } from '../i18n';
export default function GuideVideo({ compact }: { compact?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const popOut = () => {
    const v = ref.current;
    v?.pause();
    void openGuideWindow(v && !v.ended ? v.currentTime : 0);
  };
  return (
    <div className={`guide-video${compact ? ' compact' : ''}`}>
      <video ref={ref} controls playsInline preload="none" poster={GUIDE_POSTER}>
        <source src={GUIDE_SRC} type="video/mp4" />
      </video>
      <div className="row guide-actions">
        <button type="button" className="ghost small" onClick={popOut}>{t('Pokaż film w osobnym oknie')}</button>
        <span className="muted">{t('Możesz oglądać i jednocześnie klikać w aplikacji.')}</span>
      </div>
      <p className="muted">{t('Film „Pierwsze kroki z Milevą” (4 min): połączenie konta Tesli, dodanie klucza w aucie i włączenie telemetrii.')}</p>
    </div>
  );
}
