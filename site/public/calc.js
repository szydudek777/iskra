// Kalkulator cen na stronie głównej: liczba aut 1–9, pierwsze auto i każde kolejne (kwoty z atrybutów data-*).
// Osobny plik zamiast skryptu w HTML, żeby nagłówek CSP mógł mieć script-src 'self'.
for (const box of document.querySelectorAll('[data-calc]')) {
  const out = box.querySelector('[data-n]');
  const total = box.querySelector('[data-total]');
  const dec = box.querySelector('[data-dec]');
  const inc = box.querySelector('[data-inc]');
  const { first = '', next = '', unit = '' } = box.dataset;
  const num = (s) => Number(s.replace(',', '.'));
  const fmt = (v) => v.toLocaleString(document.documentElement.lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  let n = 1;
  const render = () => {
    out.value = String(n);
    dec.disabled = n <= 1;
    inc.disabled = n >= 9;
    const a = num(first), b = num(next);
    total.textContent = Number.isFinite(a) && Number.isFinite(b)
      ? `${fmt(a + (n - 1) * b)} ${unit}`
      : n === 1 ? `${first} ${unit}` : `${first} + ${n - 1} × ${next} ${unit}`;
  };
  dec.addEventListener('click', () => { n = Math.max(1, n - 1); render(); });
  inc.addEventListener('click', () => { n = Math.min(9, n + 1); render(); });
  render();
}
