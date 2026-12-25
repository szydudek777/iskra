// Menu na telefonie: zamyka się po wyborze pozycji, dotknięciu poza listą i klawiszem Escape.
// Osobny plik, żeby nagłówek CSP mógł mieć script-src 'self'.
for (const menu of document.querySelectorAll('[data-menu]')) {
  menu.addEventListener('click', (e) => { if (e.target.closest('a')) menu.open = false; });
  document.addEventListener('click', (e) => { if (!menu.contains(e.target)) menu.open = false; });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !menu.open) return;
    menu.open = false;
    menu.querySelector('summary').focus();
  });
}
