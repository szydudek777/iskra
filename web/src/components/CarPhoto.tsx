/**
 * Obrazek auta: najpierw wizualizacja z konfiguratora Tesli (Twój kolor, felgi i wersja),
 * a gdy jej nie ma albo się nie wczyta, zdjęcie z Wikimedia Commons (licencje w public/cars/CREDITS.md).
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { t } from '../i18n';

export type CarLook = 'm3' | 'my' | 'myj';

interface Photo { label: string; src: string; author: string; license: string; licenseUrl: string; page: string }

export const PHOTOS: Record<CarLook, Photo> = {
  m3: {
    label: 'Model 3 Highland', src: '/cars/model3-highland.webp', author: 'Kazyakuruma', license: 'CC0',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    page: 'https://commons.wikimedia.org/wiki/File:Tesla_Model_3_(2023),_long_range,_Japan,_left-front.jpg',
  },
  my: {
    label: 'Model Y (2020–2024)', src: '/cars/modely.webp', author: 'Ethan Llamas', license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    page: 'https://commons.wikimedia.org/wiki/File:2024_Tesla_Model_Y_Long_Range,_front_left,_07-28-2024.jpg',
  },
  myj: {
    label: 'Model Y Juniper (od 2025)', src: '/cars/modely-juniper.webp', author: 'Damian B Oh', license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    page: 'https://commons.wikimedia.org/wiki/File:Tesla_Model_Y_Juniper_Stealth_Grey_(5).jpg',
  },
};

type V = { vin?: string; name?: string | null; look?: string | null; state?: Record<string, unknown> | null } | null | undefined;

/** Model z telemetrii (CarType), z VIN (4. znak: model, 10. znak: rok modelowy) albo z nazwy. */
export function autoLook(v: V): CarLook {
  const type = String(v?.state?.CarType ?? '').toLowerCase();
  const vin = v?.vin?.toUpperCase() ?? '';
  const isY = type ? type.includes('y') : vin[3] === 'Y' || (!/^[A-Z0-9]{17}$/.test(vin) && /\by\b/i.test(v?.name ?? ''));
  if (!isY) return 'm3';
  // Rok modelowy 2025+ (S, T, V…) to zwykle już Juniper; w razie pomyłki zmienisz w Ustawieniach
  return 'STVWXY'.includes(vin[9] ?? '') ? 'myj' : 'my';
}

export function carLook(v: V): CarLook {
  const l = v?.look;
  return l === 'm3' || l === 'my' || l === 'myj' ? l : autoLook(v);
}

/** Adresy wizualizacji Tesli dla auta, chyba że w Ustawieniach wybrano zdjęcie. */
export function teslaRenders(v: { tesla_image?: boolean; tesla_images?: string[] } | null | undefined): string[] {
  return v?.tesla_image === false ? [] : v?.tesla_images ?? [];
}

export default function CarPhoto({ look, renders = [], credit = true, fallback }: { look: CarLook; renders?: string[]; credit?: boolean; /** Zamiast zdjęcia, gdy nie ma wizualizacji */ fallback?: ReactNode }) {
  const key = renders.join('|');
  // Stan zależy od listy adresów. Zerujemy go w trakcie renderu, a nie w useEffect: obrazek z pamięci przeglądarki
  // (np. po przejściu z Panelu do szczegółów) potrafi się wczytać, zanim ruszy efekt, a efekt kasował wtedy
  // „wczytano” i auto zostawało niewidoczne.
  const [st, setSt] = useState({ key, i: 0, loaded: false });
  const cur = st.key === key ? st : { key, i: 0, loaded: false };
  if (cur !== st) setSt(cur);
  const { i, loaded } = cur;
  const img = useRef<HTMLImageElement | null>(null);
  // Obrazek, który był już gotowy przed podpięciem zdarzenia onLoad
  useEffect(() => {
    const el = img.current;
    if (el && el.complete && el.naturalWidth > 0 && !loaded) setSt((s) => (s.key === key && s.i === i ? { ...s, loaded: true } : s));
  }, [key, i, loaded]);
  const p = PHOTOS[look];
  if (i < renders.length) {
    return (
      <figure className={`car-photo render${loaded ? ' loaded' : ''}`}>
        <img ref={img} key={renders[i]} src={renders[i]} alt={t('Twoja Tesla')} decoding="async" referrerPolicy="no-referrer"
          onLoad={() => setSt((s) => (s.key === key && s.i === i ? { ...s, loaded: true } : s))}
          onError={() => setSt((s) => (s.key === key && s.i === i ? { ...s, i: s.i + 1, loaded: false } : s))} />
        {credit && <figcaption>{t('Wizualizacja: konfigurator Tesli')}</figcaption>}
      </figure>
    );
  }
  if (fallback) return <>{fallback}</>;
  return (
    <figure className="car-photo">
      <img src={p.src} alt={`Tesla ${p.label}`} loading="lazy" decoding="async" />
      {credit && (
        <figcaption>{t('Zdjęcie:')}{' '}<a href={p.page} target="_blank" rel="noreferrer">{p.author}</a>, <a href={p.licenseUrl} target="_blank" rel="noreferrer">{p.license}</a>{t(', Wikimedia Commons')}</figcaption>
      )}
    </figure>
  );
}
