// Formularz „Poproś o dostęp”. Osobny plik, bo CSP pozwala tylko na script-src 'self'.
for (const f of document.querySelectorAll('[data-access]')) {
  const btn = f.querySelector('button'), err = f.querySelector('[data-err]'), label = btn.textContent;
  const done = f.parentElement.querySelector('[data-done]');
  const fail = (kind) => {
    err.querySelector('[data-text]').textContent = f.querySelector(`[data-msg="${kind}"]`).content.textContent;
    err.hidden = false;
  };
  // Podstrona „Dla firm” prowadzi tu z ?dla=firma
  if (new URLSearchParams(location.search).get('dla') === 'firma') f.querySelector('[name="use"][value="company"]').checked = true;
  btn.disabled = false;
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (btn.disabled) return;
    err.hidden = true;
    btn.disabled = true;
    btn.textContent = btn.dataset.busy;
    try {
      const r = await fetch('/api/access-request', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...Object.fromEntries(new FormData(f)), lang: f.dataset.lang }),
      });
      // Samo 200 nie wystarcza: inny serwer mógłby odpowiedzieć stroną HTML
      if (r.ok && (await r.json()).ok === true) {
        f.hidden = true;
        done.hidden = false;
        done.focus();
        // Dla statystyk (zgoda.js): sam fakt wysłania, nigdy treść formularza
        document.dispatchEvent(new Event('mileva:dostep'));
      } else fail(r.status === 429 ? 'limit' : r.status === 400 ? 'invalid' : 'fail');
    } catch { fail('fail'); }
    btn.disabled = false;
    btn.textContent = label;
  });
}
