import { useEffect, useRef, useState } from 'react';
import { useLive, realVin, useVehicle, vehicleName } from '../vehicle';
import type { Vehicle } from '../api';
import { fmt } from '../format';
import Icon from './Icon';
import { t } from '../i18n';

/** Wybór auta – wszystkie zakładki pokazują dane wybranego auta. */
export default function VehicleSwitcher() {
  const { vehicles, vehicle, select } = useVehicle();
  const live = useLive();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  // Po otwarciu fokus jest na wybranym aucie, więc strzałki i Enter działają od razu
  useEffect(() => { if (open) menu.current?.querySelector<HTMLElement>('.active')?.focus(); }, [open]);

  // Lista aut jeszcze się wczytuje: puste miejsce, a nie „Brak aut”
  if (!vehicles) return <div className="switcher empty" aria-busy="true">&nbsp;</div>;
  if (!vehicles.length || !vehicle) return <div className="switcher empty">{t('Brak aut')}</div>;
  const many = vehicles.length > 1;
  const online = (v: Vehicle) => live[v.vin]?.online ?? v.online;
  const soc = (v: Vehicle) => v.sold_at ? t('sprzedane') : fmt((live[v.vin]?.summary ?? v.summary).soc, 0, '%');

  const current = (
    <>
      <span className={`dot ${online(vehicle) ? 'on' : ''}`} />
      <span className="switcher-name">{vehicleName(vehicle)}</span>
      <span className="switcher-soc">{soc(vehicle)}</span>
    </>
  );
  // Jedno auto: nie ma czego wybierać, więc to nie jest przycisk
  if (!many) return <div className="switcher"><div className="switcher-btn">{current}</div></div>;
  const onKey = (e: React.KeyboardEvent) => {
    if (!open) return;
    if (e.key === 'Escape') { setOpen(false); btn.current?.focus(); return; }
    const items = [...(menu.current?.querySelectorAll('button') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    const to = { ArrowDown: (at + 1) % items.length, ArrowUp: (at <= 0 ? items.length : at) - 1, Home: 0, End: items.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    items[to].focus();
  };

  return (
    <div className="switcher" ref={ref} onKeyDown={onKey}
      onBlur={(e) => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <button ref={btn} type="button" className="switcher-btn" onClick={() => setOpen(!open)} aria-expanded={open}>
        {current}
        <Icon name="chevron" size={16} />
      </button>
      {open && (
        <ul className="switcher-menu" ref={menu}>
          {vehicles.map((v) => (
            <li key={v.vin}>
              <button type="button" aria-current={v.vin === vehicle.vin} className={v.vin === vehicle.vin ? 'active' : ''}
                onClick={() => { select(v.vin); setOpen(false); btn.current?.focus(); }}>
                <span className={`dot ${online(v) ? 'on' : ''}`} />
                <span className="switcher-name">{vehicleName(v)}<small>{realVin(v.vin)}</small></span>
                <span className="switcher-soc">{soc(v)}</span>
                {v.vin === vehicle.vin && <Icon name="check" size={16} />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
