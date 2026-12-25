// Zgoda na Google Analytics. Skrypt Google ładuje się dopiero po kliknięciu „Zgadzam się”; bez zgody nic nie trafia do Google.
// Osobny plik, bo CSP nie pozwala na skrypty wpisane w stronę.
(() => {
  const box = document.querySelector('[data-consent]');
  if (!box) return;
  const KEY = 'mileva-analityka', DAYS = 180, id = box.dataset.ga;
  let loaded = false;

  const read = () => {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      return s && Date.now() - s.t < DAYS * 864e5 ? s.v : null;
    } catch { return null; }
  };
  const save = (v) => { try { localStorage.setItem(KEY, JSON.stringify({ v, t: Date.now() })); } catch { /* zapytamy ponownie */ } };

  window.dataLayer = window.dataLayer || [];
  // Google wymaga obiektu arguments, zwykła tablica nie zadziała
  function gtag() { window.dataLayer.push(arguments); }

  function start() {
    window[`ga-disable-${id}`] = false;
    // Kopie testowe strony nie zaśmiecają statystyk
    if (loaded || location.hostname !== box.dataset.host) return;
    loaded = true;
    gtag('consent', 'default', { analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
    gtag('js', new Date());
    gtag('config', id, {
      cookie_domain: 'none', // tylko mileva-app.com: ciasteczka nie trafiają do app.mileva-app.com
      cookie_expires: DAYS * 86400,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
    });
    const s = document.createElement('script');
    s.async = true;
    s.src = `https://www.googletagmanager.com/gtag/js?id=${id}`;
    document.head.append(s);
  }

  function stop() {
    window[`ga-disable-${id}`] = true;
    for (const c of document.cookie.split('; ')) {
      const name = c.split('=')[0];
      if (name === '_ga' || name.startsWith('_ga_')) document.cookie = `${name}=; Max-Age=0; path=/`;
    }
  }

  box.addEventListener('click', (e) => {
    const v = e.target.closest('[data-choice]')?.dataset.choice;
    if (!v) return;
    save(v);
    box.hidden = true;
    if (v === 'granted') start(); else stop();
  });
  for (const b of document.querySelectorAll('[data-consent-open]')) {
    b.hidden = false;
    b.addEventListener('click', () => { box.hidden = false; box.focus(); });
  }

  // Wysłany formularz „Poproś o dostęp”, bez jego treści
  document.addEventListener('mileva:dostep', () => {
    if (loaded && !window[`ga-disable-${id}`]) gtag('event', 'generate_lead');
  });

  const choice = read();
  if (choice === 'granted') start();
  else {
    stop(); // także po wygaśnięciu zgody
    box.hidden = choice === 'denied';
  }
})();
