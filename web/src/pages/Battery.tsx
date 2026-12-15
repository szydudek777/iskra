import { MOTION } from '../motion';
import { Area, Bar, BarChart, CartesianGrid, ComposedChart, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useApi } from '../hooks';
import { useVinPath } from '../vehicle';
import { fmt, fmtDate } from '../format';
import Stat from '../components/Stat';

interface BatteryResp {
  updated_at: string;
  forecast: {
    ratedCycles: number; cyclesLeft: number | null; yearsLeft: number | null; kmAtEnd: number | null; kmPerCycle: number | null;
    cyclesPerMonth: number | null; kmPerMonth: number | null; rateSource: 'battery' | 'charges' | null;
    historyDays?: number; minHistoryDays?: number;
  };
  current: {
    soc: number | null; energyKwh: number | null; nominalFullKwh: number | null; idealRangeKm: number | null;
    moduleTempMin: number | null; moduleTempMax: number | null; brickVMin: number | null; brickVMax: number | null;
    imbalanceMv: number | null; brickSocMin: number | null; packVoltage: number | null; packCurrent: number | null;
    packPowerKw: number | null; heaterOn: boolean | null; bmsState: string | null;
    lifetimeChargedKwh: number | null; lifetimeDcKwh: number | null; lifetimeRegenKwh: number | null; lifetimeUsedKwh: number | null;
  };
  derived: {
    referenceKwh: number | null; referenceSource: 'settings' | 'observed_max' | null; fullKwh: number | null; fullKwhEstimated: boolean;
    degradationPct: number | null; rangeAt100Km: number | null; dcSharePct: number | null; regenSharePct: number | null;
    cycles: number | null; trackingSince: string | null;
  };
}
interface Day {
  day: string; nominal_full_kwh: number | null; est_full_kwh: number | null; module_temp_min: number | null; module_temp_max: number | null;
  outside_temp: number | null; imbalance_mv: number | null; imbalance_max_mv: number | null;
  ac_kwh: number | null; dc_kwh: number | null; regen_kwh: number | null; used_kwh: number | null;
}

const BMS: Record<string, string> = {
  Standby: 'Czuwanie', Drive: 'Jazda', Support: 'Podtrzymanie', Charge: 'Ładowanie', FEIM: 'FEIM', ClearFault: 'Kasowanie błędu',
  Fault: 'Błąd', Weld: 'Weld', Test: 'Test', SNA: 'Niedostępny', Unknown: 'Nieznany',
};
const axis = { stroke: '#A8AEDA', fontSize: 12 };
const tip = { contentStyle: { background: 'rgba(16,21,52,.95)', border: '1px solid rgba(255,255,255,.13)', borderRadius: 12 } };
const dayLabel = (d: string) => new Date(d).toLocaleDateString('pl-PL', { day: 'numeric', month: 'short' });
const round = (v: number | null, d = 1) => (v === null ? null : Number(v.toFixed(d)));

export default function Battery() {
  const { data, error } = useApi<BatteryResp>(useVinPath('/api/battery'));
  const { data: hist } = useApi<Day[]>(useVinPath('/api/battery/history?period=365d'));
  if (error) return <p className="error">{error}</p>;
  if (!data) return null;
  const { current: c, derived: d } = data;
  const days = (hist ?? []).map((h) => ({
    ...h, label: dayLabel(h.day),
    full: round(h.nominal_full_kwh ?? h.est_full_kwh),
    tmin: round(h.module_temp_min), tmax: round(h.module_temp_max), out: round(h.outside_temp),
    imb: round(h.imbalance_mv, 0), imbMax: round(h.imbalance_max_mv, 0),
    ac: round(h.ac_kwh), dc: round(h.dc_kwh), regen: round(h.regen_kwh),
    tempRange: h.module_temp_min !== null && h.module_temp_max !== null ? [round(h.module_temp_min), round(h.module_temp_max)] : null,
  }));
  const hasData = Object.values(c).some((v) => v !== null);
  const collecting = !!data.forecast && data.forecast.cyclesPerMonth === null && (data.forecast.historyDays ?? 0) < (data.forecast.minHistoryDays ?? 14);

  return (
    <>
      <h1>Bateria</h1>
      <p className="page-sub">aktualizacja {fmtDate(data.updated_at)}{d.trackingSince && <> · historia od {fmtDate(d.trackingSince)}</>}</p>
      {!hasData && <p className="muted">Brak danych o baterii. Pojawią się po włączeniu telemetrii z nowymi polami (configureTelemetry).</p>}

      <h2>Kondycja</h2>
      <div className="grid">
        <Stat label="Pojemność przy 100%" value={fmt(d.fullKwh, 1, 'kWh')} sub={d.fullKwhEstimated ? 'szacunek z SoC i energii' : 'wg BMS'} />
        <Stat label="Degradacja" value={fmt(d.degradationPct, 1, '%')}
          sub={d.referenceKwh ? `względem ${fmt(d.referenceKwh, 1, 'kWh')} (${d.referenceSource === 'settings' ? 'z ustawień' : 'najwyższa zaobserwowana'})` : 'wpisz pojemność nowej baterii w Ustawieniach'} />
        <Stat label="Zasięg przy 100%" value={fmt(d.rangeAt100Km, 0, 'km')} sub="idealny, wg auta" />
        <Stat label="Pełne cykle" value={fmt(d.cycles, 0)} sub={`naładowano łącznie ${fmt(c.lifetimeChargedKwh, 0, 'kWh')}`} />
      </div>

      {data.forecast && (
        <>
          <h2>Prognoza żywotności</h2>
          <div className="grid">
            <Stat label="Wystarczy jeszcze na" value={data.forecast.yearsLeft !== null ? `${fmt(data.forecast.yearsLeft, 1)} lat` : collecting ? 'zbieram dane' : '–'}
              sub={collecting
                ? `prognoza po ${data.forecast.minHistoryDays} dniach danych (jest ${fmt(data.forecast.historyDays, 0)})`
                : data.forecast.cyclesLeft !== null ? `zostało ${fmt(data.forecast.cyclesLeft, 0)} z ${data.forecast.ratedCycles} cykli` : 'potrzebna pojemność baterii i liczniki energii'} />
            <Stat label="Przebieg na koniec" value={fmt(data.forecast.kmAtEnd, 0, 'km')} sub={data.forecast.kmPerCycle ? `ok. ${fmt(data.forecast.kmPerCycle, 0, 'km')} na jeden cykl` : undefined} />
            <Stat label="Tempo" value={data.forecast.cyclesPerMonth !== null ? `${fmt(data.forecast.cyclesPerMonth, 1)} cyklu / mies.` : collecting ? 'zbieram dane' : '–'}
              sub={data.forecast.kmPerMonth !== null ? `${fmt(data.forecast.kmPerMonth, 0, 'km')} miesięcznie` : undefined} />
          </div>
          <p className="muted" style={{ fontSize: 13 }}>
            Cykl to naładowanie całej pojemności, np. dwa ładowania 20→70% to jeden cykl. Zakładamy, że bateria wytrzyma co najmniej {data.forecast.ratedCycles} cykli,
            a tempo liczymy {data.forecast.rateSource === 'battery' ? 'z liczników energii baterii' : 'z ładowań z ostatnich 90 dni'} (najwcześniej po {data.forecast.minHistoryDays ?? 14} dniach danych). Kilometry na cykl to przebieg auta podzielony przez dotychczasowe cykle. To szacunek: wiele baterii wytrzymuje znacznie więcej.
          </p>
        </>
      )}

      <h2>Teraz</h2>
      <div className="grid">
        <Stat label="Naładowanie" value={fmt(c.soc, 0, '%')} sub={`${fmt(c.energyKwh, 1, 'kWh')} w baterii`} />
        <Stat label="Temperatura modułów" value={c.moduleTempMin !== null ? `${fmt(c.moduleTempMin, 0)}–${fmt(c.moduleTempMax, 0, '°C')}` : '–'}
          sub={c.heaterOn ? 'grzałka baterii włączona' : c.heaterOn === false ? 'grzałka wyłączona' : undefined} />
        <Stat label="Balans ogniw" value={fmt(c.imbalanceMv, 0, 'mV')} sub={c.brickVMin !== null ? `${fmt(c.brickVMin, 3)}–${fmt(c.brickVMax, 3, 'V')}` : undefined} />
        <Stat label="Pakiet" value={fmt(c.packVoltage, 0, 'V')} sub={`${fmt(c.packCurrent, 1, 'A')} · ${fmt(c.packPowerKw, 1, 'kW')}`} />
        <Stat label="Stan BMS" value={c.bmsState ? BMS[c.bmsState] ?? c.bmsState : '–'} sub={c.brickSocMin !== null ? `min. SoC ogniwa ${fmt(c.brickSocMin, 0, '%')}` : undefined} />
      </div>

      <h2>Energia przez cały okres eksploatacji</h2>
      <div className="grid">
        <Stat label="Ładowanie DC (Supercharger itp.)" value={fmt(d.dcSharePct, 0, '%')} sub={`${fmt(c.lifetimeDcKwh, 0, 'kWh')} z ${fmt(c.lifetimeChargedKwh, 0, 'kWh')}`} />
        <Stat label="Odzysk z rekuperacji" value={fmt(c.lifetimeRegenKwh, 0, 'kWh')} sub={d.regenSharePct !== null ? `${fmt(d.regenSharePct, 1, '%')} zużytej energii` : undefined} />
        <Stat label="Energia zużyta" value={fmt(c.lifetimeUsedKwh, 0, 'kWh')} />
      </div>

      {days.length > 0 && (
        <>
          <h2>Pojemność baterii w czasie</h2>
          <div className="card chart">
            <ResponsiveContainer>
              <LineChart data={days}>
                <CartesianGrid stroke="rgba(255,255,255,.08)" />
                <XAxis dataKey="label" {...axis} />
                <YAxis {...axis} unit=" kWh" domain={['dataMin - 2', 'dataMax + 1']} />
                <Tooltip {...tip} />
                <Line isAnimationActive={MOTION} dataKey="full" name="Pojemność przy 100%" stroke="#8E7BFF" dot={false} connectNulls />
              </LineChart>
            </ResponsiveContainer>
          </div>

          <h2>Temperatura modułów (min–max) i na zewnątrz</h2>
          <div className="card chart">
            <ResponsiveContainer>
              <ComposedChart data={days}>
                <CartesianGrid stroke="rgba(255,255,255,.08)" />
                <XAxis dataKey="label" {...axis} />
                <YAxis {...axis} unit="°C" />
                <Tooltip {...tip} />
                <Area isAnimationActive={MOTION} dataKey="tempRange" name="Moduły min–max" stroke="#B26BFF" fill="#B26BFF44" connectNulls />
                <Line isAnimationActive={MOTION} dataKey="out" name="Na zewnątrz" stroke="#6EE7FF" dot={false} connectNulls />
                <Legend />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          <h2>Balans ogniw (rozrzut napięć)</h2>
          <div className="card chart">
            <ResponsiveContainer>
              <LineChart data={days}>
                <CartesianGrid stroke="rgba(255,255,255,.08)" />
                <XAxis dataKey="label" {...axis} />
                <YAxis {...axis} unit=" mV" />
                <Tooltip {...tip} />
                <Line isAnimationActive={MOTION} dataKey="imb" name="Średnio" stroke="#4BE3A0" dot={false} connectNulls />
                <Line isAnimationActive={MOTION} dataKey="imbMax" name="Maksymalnie" stroke="#FF6B8A" dot={false} connectNulls strokeDasharray="4 3" />
                <Legend />
              </LineChart>
            </ResponsiveContainer>
          </div>

          <h2>Ładowanie AC / DC i odzysk z rekuperacji dziennie</h2>
          <div className="card chart">
            <ResponsiveContainer>
              <BarChart data={days}>
                <CartesianGrid stroke="rgba(255,255,255,.08)" vertical={false} />
                <XAxis dataKey="label" {...axis} />
                <YAxis {...axis} unit=" kWh" />
                <Tooltip {...tip} />
                <Bar isAnimationActive={MOTION} dataKey="ac" name="AC" stackId="c" fill="#4BE3A0" />
                <Bar isAnimationActive={MOTION} dataKey="dc" name="DC" stackId="c" fill="#B26BFF" />
                <Bar isAnimationActive={MOTION} dataKey="regen" name="Rekuperacja" fill="#6EE7FF" />
                <Legend />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </>
  );
}
