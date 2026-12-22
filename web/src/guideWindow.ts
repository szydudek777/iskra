/**
 * Film „Pierwsze kroki” poza stroną. Najpierw obraz w obrazie: małe okno, które zostaje nad aplikacją,
 * więc można oglądać i klikać. Gdy przeglądarka tego nie potrafi (np. Firefox), otwiera się zwykłe osobne okno.
 * Odtwarzacz jest poza Reactem, dzięki czemu przejście na inną zakładkę nie zamyka filmu.
 */
export const GUIDE_SRC = '/guide/pierwsze-kroki.mp4';
export const GUIDE_POSTER = '/guide/pierwsze-kroki.jpg';

let player: HTMLVideoElement | null = null;

const close = () => {
  if (!player) return;
  player.pause();
  player.remove();
  player = null;
};

function openPopup() {
  const w = Math.min(860, screen.availWidth), h = Math.min(560, screen.availHeight);
  const left = Math.max(0, screen.availWidth - w - 20);
  window.open(GUIDE_SRC, 'mileva-film', `popup,width=${w},height=${h},left=${left},top=20`);
}

/** Otwiera film od podanej sekundy. Wywołuj z kliknięcia, bo inaczej przeglądarka zablokuje okno. */
export async function openGuideWindow(from = 0): Promise<void> {
  if (!document.pictureInPictureEnabled) return openPopup();
  if (player && document.pictureInPictureElement === player) { void player.play(); return; }
  close();
  const v = document.createElement('video');
  player = v;
  v.src = GUIDE_SRC;
  v.playsInline = true;
  v.className = 'guide-pip';
  v.setAttribute('aria-hidden', 'true');
  document.body.appendChild(v);
  v.addEventListener('leavepictureinpicture', () => { if (player === v) close(); });
  try {
    await new Promise<void>((ok, fail) => {
      v.addEventListener('loadedmetadata', () => ok(), { once: true });
      v.addEventListener('error', () => fail(v.error), { once: true });
      v.load();
    });
    if (from) v.currentTime = from;
    await v.requestPictureInPicture();
    await v.play();
  } catch {
    if (player === v) close();
    openPopup();
  }
}
