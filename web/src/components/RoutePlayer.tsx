import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMap } from 'react-leaflet';
import * as L from 'leaflet';
import { fmt } from '../format';
import { locale, t } from '../i18n';
import { buildTrack, frameAt, type Track, type TrackPoint } from '../routePlayback';

const RATES = [1, 2, 4, 0.5];
/** Gdy auto zbliży się do krawędzi mapy na tyle pikseli, mapa jedzie za nim (mniej niż margines dopasowania widoku) */
const EDGE_PX = 24;

/** Auto z góry, przodem na północ (własny rysunek). */
const CAR = `<svg width="21" height="40" viewBox="0 0 26 50" aria-hidden="true">
  <path d="M3.2 17.5 1 19.2v2l2.2-.6zM22.8 17.5 25 19.2v2l-2.2-.6z" fill="#D5DAF2"/>
  <path d="M13 1.5c5.2 0 8.3 1.6 9.1 5.5.7 3.4.9 7 .9 11v18c0 4-.2 7-.9 9.3-.8 2.3-3.9 3.2-9.1 3.2s-8.3-.9-9.1-3.2C3.2 43 3 40 3 36V18c0-4 .2-7.6.9-11C4.7 3.1 7.8 1.5 13 1.5z" fill="#F5F7FF" stroke="#0B1030" stroke-width="1.2"/>
  <path d="M5.4 19.5c.9-3 3.5-4.3 7.6-4.3s6.7 1.3 7.6 4.3l-.9 13.5c-.2 5.5-.8 8.3-1.7 9.3-1 .8-2.7 1.1-5 1.1s-4-.3-5-1.1c-.9-1-1.5-3.8-1.7-9.3z" fill="#1A2150"/>
  <path d="M6.8 22.3c1.7-.9 3.8-1.3 6.2-1.3s4.5.4 6.2 1.3" fill="none" stroke="#6E7BC4" stroke-width=".9"/>
  <path d="M5 6.8c.6-1.5 1.7-2.5 3.3-3M21 6.8c-.6-1.5-1.7-2.5-3.3-3" fill="none" stroke="#6EE7FF" stroke-width="1.6" stroke-linecap="round"/>
  <path d="M4.7 45.2c.6 1 1.7 1.6 3.3 1.9M21.3 45.2c-.6 1-1.7 1.6-3.3 1.9" fill="none" stroke="#FF5C7A" stroke-width="1.6" stroke-linecap="round"/>
</svg>`;

/** Odtwarzanie przejazdu: autko na mapie (wewnątrz MapContainer) i pasek sterowania rysowany w elemencie `bar`. */
export default function RoutePlayer({ points, bar }: { points: TrackPoint[]; bar: HTMLElement | null }) {
  const track = useMemo(() => buildTrack(points), [points]);
  return track && bar ? <Player track={track} bar={bar} /> : null;
}

function Player({ track, bar }: { track: Track; bar: HTMLElement }) {
  const map = useMap();
  const [pos, setPos] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(RATES[0]);
  const marker = useRef<L.Marker | null>(null);
  const zooming = useRef(false);
  /** Mapa podąża za autem od odtworzenia albo ruchu suwakiem, dopóki użytkownik sam jej nie przesunie */
  const follow = useRef(false);
  const lastPan = useRef(0);
  const frame = frameAt(track, pos);

  useEffect(() => {
    const m = L.marker([track.points[0].lat, track.points[0].lon], {
      icon: L.divIcon({ className: 'route-car', html: CAR, iconSize: [21, 40], iconAnchor: [10.5, 20] }),
      interactive: false, keyboard: false, zIndexOffset: 1000,
    }).addTo(map);
    marker.current = m;
    const onZoomStart = () => { zooming.current = true; };
    const onZoomEnd = () => { zooming.current = false; };
    const onDrag = () => { follow.current = false; };
    map.on('zoomstart', onZoomStart).on('zoomend', onZoomEnd).on('dragstart', onDrag);
    return () => {
      map.off('zoomstart', onZoomStart).off('zoomend', onZoomEnd).off('dragstart', onDrag);
      m.remove();
      marker.current = null;
    };
  }, [map, track]);

  useEffect(() => {
    const m = marker.current;
    // W trakcie zbliżania Leaflet sam animuje znacznik; zmiana położenia przerwałaby tę animację
    if (!m || zooming.current) return;
    m.setLatLng([frame.lat, frame.lon]);
    const svg = m.getElement()?.firstElementChild as SVGElement | null | undefined;
    if (svg) svg.style.transform = `rotate(${frame.heading}deg)`;
    if (!follow.current) return;
    const p = map.latLngToContainerPoint(m.getLatLng()), size = map.getSize();
    const inside = p.x >= EDGE_PX && p.y >= EDGE_PX && p.x <= size.x - EDGE_PX && p.y <= size.y - EDGE_PX;
    const now = performance.now();
    if (!inside && now - lastPan.current > 450) {
      lastPan.current = now;
      map.panTo(m.getLatLng(), { duration: 0.4 });
    }
  }, [map, frame.lat, frame.lon, frame.heading]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0, last: number | null = null;
    const step = (now: number) => {
      // Po powrocie do karty przeglądarki auto rusza dalej z tego samego miejsca, bez skoku
      const dt = last === null ? 0 : Math.min(0.1, (now - last) / 1000);
      last = now;
      setPos((p) => Math.min(1, p + (dt * rate) / track.seconds));
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, rate, track]);

  useEffect(() => { if (pos >= 1) setPlaying(false); }, [pos]);

  const toggle = () => {
    if (!playing) {
      follow.current = true;
      if (pos >= 1) setPos(0);
    }
    setPlaying(!playing);
  };
  const clock = new Date(frame.ts).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });

  return createPortal(
    <>
      <button type="button" className="route-play" onClick={toggle} aria-label={playing ? t('Wstrzymaj') : t('Odtwórz przejazd')} title={playing ? t('Wstrzymaj') : t('Odtwórz przejazd')}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d={playing ? 'M6 4h4v16H6zM14 4h4v16h-4z' : 'M7 4.2v15.6a1 1 0 0 0 1.5.850l12.5-7.8a1 1 0 0 0 0-1.7L8.5 3.35A1 1 0 0 0 7 4.2z'} />
        </svg>
      </button>
      <div className="route-track">
        <div className="route-readout">
          <b>{clock}</b><span>{fmt(frame.speed, 0, 'km/h')}</span><span>{t('Bateria')} {fmt(frame.soc, 0, '%')}</span>
        </div>
        <input type="range" min={0} max={1000} value={Math.round(pos * 1000)} onChange={(e) => { follow.current = true; setPos(Number(e.target.value) / 1000); }}
          aria-label={t('Moment przejazdu')} aria-valuetext={clock} style={{ ['--p' as string]: `${pos * 100}%` }} />
      </div>
      <button type="button" className="ghost small route-rate" onClick={() => setRate(RATES[(RATES.indexOf(rate) + 1) % RATES.length])}
        aria-label={t('Tempo odtwarzania: {n}×', { n: fmt(rate, rate < 1 ? 1 : 0) })} title={t('Tempo odtwarzania: {n}×', { n: fmt(rate, rate < 1 ? 1 : 0) })}>
        {fmt(rate, rate < 1 ? 1 : 0)}×
      </button>
    </>, bar);
}
