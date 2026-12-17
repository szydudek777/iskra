import { useEffect, useRef, useState } from 'react';
import { useVehicle, vehicleName } from '../vehicle';
import { fmt } from '../format';
import Icon from './Icon';
import { t } from '../i18n';

/** Wybór auta – wszystkie zakładki pokazują dane wybranego auta. */
export default function VehicleSwitcher() {
  const { vehicles, vehicle, select } = useVehicle();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  if (!vehicles?.length || !vehicle) return <div className="switcher empty">{t('Brak aut')}</div>;
  const many = vehicles.length > 1;

  return (
    <div className="switcher" ref={ref}>
      <button className="switcher-btn" onClick={() => many && setOpen(!open)} aria-haspopup="listbox" aria-expanded={open}>
        <span className={`dot ${vehicle.online ? 'on' : ''}`} />
        <span className="switcher-name">{vehicleName(vehicle)}</span>
        <span className="switcher-soc">{fmt(vehicle.summary.soc, 0, '%')}</span>
        {many && <Icon name="chevron" size={16} />}
      </button>
      {open && (
        <ul className="switcher-menu" role="listbox">
          {vehicles.map((v) => (
            <li key={v.vin} role="option" aria-selected={v.vin === vehicle.vin}
              onClick={() => { select(v.vin); setOpen(false); }} className={v.vin === vehicle.vin ? 'active' : ''}>
              <span className={`dot ${v.online ? 'on' : ''}`} />
              <span className="switcher-name">{vehicleName(v)}<small>{v.vin}</small></span>
              <span className="switcher-soc">{fmt(v.summary.soc, 0, '%')}</span>
              {v.vin === vehicle.vin && <Icon name="check" size={16} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
