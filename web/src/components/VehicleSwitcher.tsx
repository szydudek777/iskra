import { useEffect, useRef, useState } from 'react';
import { useLive, useVehicle, vehicleName } from '../vehicle';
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
  useEffect(() => {
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  // Lista aut jeszcze się wczytuje: puste miejsce, a nie „Brak aut”
  if (!vehicles) return <div className="switcher empty" aria-busy="true">&nbsp;</div>;
  if (!vehicles.length || !vehicle) return <div className="switcher empty">{t('Brak aut')}</div>;
  const many = vehicles.length > 1;
  const online = (v: Vehicle) => live[v.vin]?.online ?? v.online;
  const soc = (v: Vehicle) => fmt((live[v.vin]?.summary ?? v.summary).soc, 0, '%');

  return (
    <div className="switcher" ref={ref}>
      <button className="switcher-btn" onClick={() => many && setOpen(!open)} aria-haspopup="listbox" aria-expanded={open}>
        <span className={`dot ${online(vehicle) ? 'on' : ''}`} />
        <span className="switcher-name">{vehicleName(vehicle)}</span>
        <span className="switcher-soc">{soc(vehicle)}</span>
        {many && <Icon name="chevron" size={16} />}
      </button>
      {open && (
        <ul className="switcher-menu" role="listbox">
          {vehicles.map((v) => (
            <li key={v.vin} role="option" aria-selected={v.vin === vehicle.vin}
              onClick={() => { select(v.vin); setOpen(false); }} className={v.vin === vehicle.vin ? 'active' : ''}>
              <span className={`dot ${online(v) ? 'on' : ''}`} />
              <span className="switcher-name">{vehicleName(v)}<small>{v.vin}</small></span>
              <span className="switcher-soc">{soc(v)}</span>
              {v.vin === vehicle.vin && <Icon name="check" size={16} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
