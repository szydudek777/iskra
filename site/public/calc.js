// Kalkulator cen na stronie głównej: liczba aut 1–10 i progi cenowe z atrybutu data-tiers (src/lib/pricing.ts).
// Osobny plik zamiast skryptu w HTML, żeby nagłówek CSP mógł mieć script-src 'self'.
for (const box of document.querySelectorAll('[data-calc]')) {
  const MAX = 10;
  const out = box.querySelector('[data-n]');
  const total = box.querySelector('[data-total]');
  const dec = box.querySelector('[data-dec]');
  const inc = box.querySelector('[data-inc]');
  const tiers = JSON.parse(box.dataset.tiers);
  const pl = document.documentElement.lang === 'pl';
  const fmt = (v) => (pl ? `${v.toFixed(2).replace('.', ',')} zł` : `PLN ${v.toFixed(2)}`);
  const priceOf = (car) => tiers.filter((t) => t.from <= car).at(-1).price;
  let n = 1;
  const render = () => {
    out.value = String(n);
    dec.disabled = n <= 1;
    inc.disabled = n >= MAX;
    let sum = 0;
    for (let car = 1; car <= n; car++) sum += priceOf(car);
    total.textContent = fmt(sum);
  };
  dec.addEventListener('click', () => { n = Math.max(1, n - 1); render(); });
  inc.addEventListener('click', () => { n = Math.min(MAX, n + 1); render(); });
  render();
}
