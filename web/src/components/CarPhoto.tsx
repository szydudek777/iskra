/** Zdjęcia aut z Wikimedia Commons (szczegóły licencji w public/cars/CREDITS.md). */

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

export default function CarPhoto({ look, credit = true }: { look: CarLook; credit?: boolean }) {
  const p = PHOTOS[look];
  return (
    <figure className="car-photo">
      <img src={p.src} alt={`Tesla ${p.label}`} loading="lazy" decoding="async" />
      {credit && (
        <figcaption>
          Zdjęcie: <a href={p.page} target="_blank" rel="noreferrer">{p.author}</a>, <a href={p.licenseUrl} target="_blank" rel="noreferrer">{p.license}</a>, Wikimedia Commons
        </figcaption>
      )}
    </figure>
  );
}
