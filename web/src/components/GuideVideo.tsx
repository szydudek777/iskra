/** Film „Pierwsze kroki”: logowanie, połączenie Tesli, klucz Iskry i telemetria (ok. 2 min). */
export default function GuideVideo({ compact }: { compact?: boolean }) {
  return (
    <div className={`guide-video${compact ? ' compact' : ''}`}>
      <video controls playsInline preload="none" poster="/guide/pierwsze-kroki.jpg">
        <source src="/guide/pierwsze-kroki.mp4" type="video/mp4" />
      </video>
      <p className="muted">Film „Pierwsze kroki z Iskrą” (2 min): połączenie konta Tesli, dodanie klucza w aucie i włączenie telemetrii.</p>
    </div>
  );
}
