// Kalkulator kosztu ładowania w poradniku. Osobny plik, bo CSP pozwala tylko na script-src 'self'.
for (const f of document.querySelectorAll('[data-cost]')) {
  const q = (n) => f.querySelector(`[data-${n}]`);
  const num = (n) => { const v = q(n).valueAsNumber; return Number.isFinite(v) && v >= 0 ? v : NaN; };
  const put = (n, v) => { q(n).textContent = Number.isFinite(v) ? `${v.toLocaleString('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} zł` : '–'; };
  const own = { use: q('use').value, loss: q('loss').value };
  const render = () => {
    const kwh = 1 + num('loss') / 100, price = num('price'), km = num('km') / 100;
    const per100 = num('use') * kwh * price;
    put('r100', per100);
    // Do pełna zawsze ze stratami: pole strat jest zerowane tylko dla zużycia WLTP
    put('rfull', num('bat') * (q('model').value ? 1 + Number(own.loss) / 100 : kwh) * price);
    put('rmonth', per100 * km);
    put('rfuel', num('l') * num('pb') * km);
  };
  q('model').addEventListener('change', () => {
    const v = q('model').value;
    q('use').value = v || own.use;
    q('loss').value = v ? '0' : own.loss;
    render();
  });
  q('place').addEventListener('change', () => { if (q('place').value) q('price').value = q('place').value; else q('price').focus(); render(); });
  f.addEventListener('input', (e) => {
    // Własne zużycie po wyborze modelu WLTP: wracają też straty ładowania
    if (e.target === q('use') && q('model').value) q('loss').value = own.loss;
    if (e.target === q('use') || e.target === q('loss')) { q('model').value = ''; own[e.target === q('use') ? 'use' : 'loss'] = e.target.value; }
    if (e.target === q('price')) q('place').value = '';
    render();
  });
  f.addEventListener('submit', (e) => e.preventDefault());
}
