import { useState } from 'react';
import { MOTION } from '../motion';
import { Area, Bar, BarChart, CartesianGrid, ComposedChart, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Pending, SkelLine, SkelSection, SkelStats, SkelTitle } from '../components/Loading';
import { useApi } from '../hooks';
import { useVinPath } from '../vehicle';
import { downloadFile } from '../api';
import { fmt, fmtDate } from '../format';
import ChartInfo from '../components/ChartInfo';
import Stat from '../components/Stat';
import { getLang, locale, t } from '../i18n';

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
const dayLabel = (d: string) => new Date(d).toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
const round = (v: number | null, d = 1) => (v === null ? null : Number(v.toFixed(d)));

/** Raport baterii w PDF dla kupującego auto. Serwer może najpierw odświeżać dane z Tesli, więc pokazujemy, że trwa praca. */
function ReportCard() {
  const [fullVin, setFullVin] = useState(false);
  const path = useVinPath(`/api/battery/report.pdf?lang=${getLang()}${fullVin ? '&full_vin=1' : ''}`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const download = async () => {
    if (!path) return;
    setBusy(true); setError(null);
    try { await downloadFile(path); } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  return (
    <div className="card report-card">
      <div>
        <b>{t('Sprzedajesz auto? Pobierz raport baterii')}</b>
        <p className="muted">{t('PDF dla kupującego: pojemność, zasięg, zmiana w czasie, kondycja według Tesli, gwarancja i nawyki ładowania. Bez lokalizacji.')}</p>
        <label className="switch-row"><input type="checkbox" checked={fullVin} onChange={(e) => setFullVin(e.target.checked)} />{t('Umieść w raporcie pełny numer VIN (bez zaznaczenia: 6 ostatnich znaków)')}</label>
        {error && <p className="error">{error}</p>}
      </div>
      <button type="button" onClick={download} disabled={busy}>{busy ? t('Przygotowuję…') : t('Pobierz PDF')}</button>
    </div>
  );
}

export default function Battery() {
  const { data, ...state } = useApi<BatteryResp>(useVinPath('/api/battery'));
  const { data: hist } = useApi<Day[]>(useVinPath('/api/battery/history?period=365d'));
  if (!data) return <><h1>{t('Bateria')}</h1><Pending of={state}><SkelLine w={240} /><SkelTitle /><SkelStats /><SkelTitle /><SkelStats n={3} /><SkelSection stats={4} /></Pending></>;
  const { current: c, derived: d } = data;
  const days = (hist ?? []).map((h) => ({
    ...h, label: dayLabel(h.day),
    full: round(h.nominal_full_kwh ?? h.est_full_kwh),
    tmin: round(h.module_temp_min), tmax: round(h.module_temp_max), out: round(h.outside_temp),
    imb: round(h.imbalance_mv, 0), imbMax: round(h.imbalance_max_mv, 0),
    ac: round(h.ac_kwh), dc: round(h.dc_kwh), regen: round(h.regen_kwh),
    tempRange: h.module_temp_min !== null && h.module_temp_max !== null ? [round(h.module_temp_min), round(h.module_temp_max)] : null,
  }));
  // Licznik rekuperacji jest w dokumentacji Tesli, ale auta go nie wysyłają. Pokazujemy go dopiero, gdy przyjdą dane.
  const hasRegen = days.some((x) => x.regen !== null);
  const hasData = Object.values(c).some((v) => v !== null);
  const collecting = !!data.forecast && data.forecast.cyclesPerMonth === null && (data.forecast.historyDays ?? 0) < (data.forecast.minHistoryDays ?? 14);

  return (
    <>
      <h1>{t('Bateria')}</h1>
      <p className="page-sub">{t('aktualizacja')}{' '}{fmtDate(data.updated_at)}{d.trackingSince && <>{' '}{t('· historia od')}{' '}{fmtDate(d.trackingSince)}</>}</p>
      {!hasData && <p className="muted">{t('Brak danych o baterii. Pojawią się po włączeniu telemetrii z nowymi polami (configureTelemetry).')}</p>}

      <h2>{t('Kondycja')}</h2>
      <div className="grid">
        <Stat label={t('Pojemność przy 100%')} value={fmt(d.fullKwh, 1, 'kWh')} sub={d.fullKwhEstimated ? t('szacunek z SoC i energii') : t('wg BMS')} />
        <Stat label={t('Degradacja')} value={fmt(d.degradationPct, 1, '%')}
          sub={d.referenceKwh ? t('względem {v} ({src})', { v: fmt(d.referenceKwh, 1, 'kWh'), src: d.referenceSource === 'settings' ? t('z ustawień') : t('najwyższa zaobserwowana') }) : t('wpisz pojemność nowej baterii w Ustawieniach')} />
        <Stat label={t('Zasięg przy 100%')} value={fmt(d.rangeAt100Km, 0, 'km')} sub={t('idealny, wg auta')} />
        <Stat label={t('Pełne cykle')} value={fmt(d.cycles, 0)} sub={t('naładowano łącznie {v}', { v: fmt(c.lifetimeChargedKwh, 0, 'kWh') })} />
      </div>

      {hasData && <ReportCard />}

      {data.forecast && (
        <>
          <h2>{t('Prognoza żywotności')}</h2>
          <div className="grid">
            <Stat label={t('Wystarczy jeszcze na')} value={data.forecast.yearsLeft !== null ? t('{n} lat', { n: fmt(data.forecast.yearsLeft, 1) }) : collecting ? t('zbieram dane') : '–'}
              sub={collecting
                ? t('prognoza po {min} dniach danych (jest {n})', { min: data.forecast.minHistoryDays ?? 14, n: fmt(data.forecast.historyDays, 0) })
                : data.forecast.cyclesLeft !== null ? t('zostało {left} z {all} cykli', { left: fmt(data.forecast.cyclesLeft, 0), all: data.forecast.ratedCycles }) : t('potrzebna pojemność baterii i liczniki energii')} />
            <Stat label={t('Przebieg na koniec')} value={fmt(data.forecast.kmAtEnd, 0, 'km')} sub={data.forecast.kmPerCycle ? t('ok. {v} na jeden cykl', { v: fmt(data.forecast.kmPerCycle, 0, 'km') }) : undefined} />
            <Stat label={t('Tempo')} value={data.forecast.cyclesPerMonth !== null ? t('{n} cyklu / mies.', { n: fmt(data.forecast.cyclesPerMonth, 1) }) : collecting ? t('zbieram dane') : '–'}
              sub={data.forecast.kmPerMonth !== null ? t('{v} miesięcznie', { v: fmt(data.forecast.kmPerMonth, 0, 'km') }) : undefined} />
          </div>
          <p className="muted" style={{ fontSize: 13 }}>{t('Cykl to naładowanie całej pojemności, np. dwa ładowania 20→70% to jeden cykl. Zakładamy, że bateria wytrzyma co najmniej {cycles} cykli, a tempo liczymy {src} (najwcześniej po {days} dniach danych).', { cycles: data.forecast.ratedCycles, src: data.forecast.rateSource === 'battery' ? t('z liczników energii baterii') : t('z ładowań z ostatnich 90 dni'), days: data.forecast.minHistoryDays ?? 14 })}{' '}{t('Kilometry na cykl to przebieg auta podzielony przez dotychczasowe cykle. To szacunek: wiele baterii wytrzymuje znacznie więcej.')}</p>
        </>
      )}

      <h2>{t('Teraz')}</h2>
      <div className="grid">
        <Stat label={t('Naładowanie')} value={fmt(c.soc, 0, '%')} sub={t('{v} w baterii', { v: fmt(c.energyKwh, 1, 'kWh') })} />
        <Stat label={t('Temperatura modułów')} value={c.moduleTempMin !== null ? `${fmt(c.moduleTempMin, 0)}–${fmt(c.moduleTempMax, 0, '°C')}` : '–'}
          sub={c.heaterOn ? t('grzałka baterii włączona') : c.heaterOn === false ? t('grzałka wyłączona') : undefined} />
        <Stat label={t('Balans ogniw')} value={fmt(c.imbalanceMv, 0, 'mV')} sub={c.brickVMin !== null ? `${fmt(c.brickVMin, 3)}–${fmt(c.brickVMax, 3, 'V')}` : undefined} />
        <Stat label={t('Pakiet')} value={fmt(c.packVoltage, 0, 'V')} sub={`${fmt(c.packCurrent, 1, 'A')} · ${fmt(c.packPowerKw, 1, 'kW')}`} />
        <Stat label={t('Stan BMS')} value={c.bmsState ? (BMS[c.bmsState] ? t(BMS[c.bmsState]) : c.bmsState) : '–'} sub={c.brickSocMin !== null ? t('min. SoC ogniwa {p}', { p: fmt(c.brickSocMin, 0, '%') }) : undefined} />
      </div>

      <h2>{t('Energia przez cały okres eksploatacji')}</h2>
      <div className="grid">
        <Stat label={t('Ładowanie DC (Supercharger itp.)')} value={fmt(d.dcSharePct, 0, '%')} sub={`${fmt(c.lifetimeDcKwh, 0, 'kWh')} z ${fmt(c.lifetimeChargedKwh, 0, 'kWh')}`} />
        {c.lifetimeRegenKwh !== null && <Stat label={t('Odzysk z rekuperacji')} value={fmt(c.lifetimeRegenKwh, 0, 'kWh')} sub={d.regenSharePct !== null ? t('{p} zużytej energii', { p: fmt(d.regenSharePct, 1, '%') }) : undefined} />}
        <Stat label={t('Energia zużyta')} value={fmt(c.lifetimeUsedKwh, 0, 'kWh')} />
      </div>

      {days.length > 0 && (
        <>
          <div className="panels">
          <section>
          <h2>{t('Pojemność baterii w czasie')}</h2>
          <div className="card chart">
            <ResponsiveContainer>
              <LineChart data={days}>
                <CartesianGrid stroke="rgba(255,255,255,.08)" />
                <XAxis dataKey="label" {...axis} />
                <YAxis {...axis} unit=" kWh" domain={['dataMin - 2', 'dataMax + 1']} />
                <Tooltip {...tip} />
                <Line isAnimationActive={MOTION} dataKey="full" name={t('Pojemność przy 100%')} stroke="#8E7BFF" dot={false} connectNulls />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <ChartInfo
            meaning={t('Ile energii mieści bateria naładowana do 100%. Powolny spadek z miesiącami to normalne starzenie. Wahania z dnia na dzień to zwykle dokładność pomiaru, więc patrz na trend, nie na pojedynczy dzień.')}
            source={t('Pojemność podaje komputer baterii w aucie (BMS). Gdy auto jej nie wysyła, Mileva szacuje ją z energii i poziomu naładowania, tylko powyżej 50%. Wykres pokazuje najwyższą wartość z każdego dnia.')} />

          </section>
          <section>
          <h2>{t('Temperatura modułów (min–max) i na zewnątrz')}</h2>
          <div className="card chart">
            <ResponsiveContainer>
              <ComposedChart data={days}>
                <CartesianGrid stroke="rgba(255,255,255,.08)" />
                <XAxis dataKey="label" {...axis} />
                <YAxis {...axis} unit="°C" />
                <Tooltip {...tip} />
                <Area isAnimationActive={MOTION} dataKey="tempRange" name={t('Moduły min–max')} stroke="#B26BFF" fill="#B26BFF44" connectNulls />
                <Line isAnimationActive={MOTION} dataKey="out" name={t('Na zewnątrz')} stroke="#6EE7FF" dot={false} connectNulls />
                <Legend />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <ChartInfo
            meaning={t('Pas to najniższa i najwyższa temperatura wewnątrz baterii danego dnia, a linia to średnia temperatura na zewnątrz. Zimna bateria wolniej się ładuje i słabiej odzyskuje energię przy hamowaniu. Podczas jazdy i szybkiego ładowania bateria się nagrzewa.')}
            source={t('Czujniki w modułach baterii i czujnik temperatury zewnętrznej auta. Mileva zapisuje odczyt najwyżej co 10 minut, gdy auto przesyła dane.')} />

          </section>
          <section>
          <h2>{t('Balans ogniw (rozrzut napięć)')}</h2>
          <div className="card chart">
            <ResponsiveContainer>
              <LineChart data={days}>
                <CartesianGrid stroke="rgba(255,255,255,.08)" />
                <XAxis dataKey="label" {...axis} />
                <YAxis {...axis} unit=" mV" />
                <Tooltip {...tip} />
                <Line isAnimationActive={MOTION} dataKey="imb" name={t('Średnio')} stroke="#4BE3A0" dot={false} connectNulls />
                <Line isAnimationActive={MOTION} dataKey="imbMax" name={t('Maksymalnie')} stroke="#FF6B8A" dot={false} connectNulls strokeDasharray="4 3" />
                <Legend />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <ChartInfo
            meaning={t('Różnica między najwyższym i najniższym napięciem ogniw. Im mniejsza, tym równiej pracuje bateria. Podczas jazdy i ładowania chwilowo rośnie, dlatego maksimum bywa dużo wyższe od średniej. Uwagę zwraca dopiero średnia, która rośnie przez wiele tygodni.')}
            source={t('Napięcia ogniw podaje komputer baterii w aucie (BMS), a różnicę liczy Mileva. Linie to średnia i największa wartość z odczytów danego dnia.')} />

          </section>
          <section>
          <h2>{hasRegen ? t('Ładowanie AC / DC i odzysk z rekuperacji dziennie') : t('Ładowanie AC / DC dziennie')}</h2>
          <div className="card chart">
            <ResponsiveContainer>
              <BarChart data={days}>
                <CartesianGrid stroke="rgba(255,255,255,.08)" vertical={false} />
                <XAxis dataKey="label" {...axis} />
                <YAxis {...axis} unit=" kWh" />
                <Tooltip {...tip} />
                <Bar isAnimationActive={MOTION} dataKey="ac" name="AC" stackId="c" fill="#4BE3A0" />
                <Bar isAnimationActive={MOTION} dataKey="dc" name="DC" stackId="c" fill="#B26BFF" />
                {hasRegen && <Bar isAnimationActive={MOTION} dataKey="regen" name={t('Rekuperacja')} fill="#6EE7FF" />}
                <Legend />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <ChartInfo
            meaning={hasRegen
              ? t('Ile energii trafiło do baterii każdego dnia: z ładowania wolnego (AC, np. w domu), z szybkiego (DC, np. Supercharger) i z hamowania (rekuperacja). Energia z rekuperacji wraca do baterii podczas jazdy, więc nic nie kosztuje.')
              : t('Ile energii trafiło do baterii każdego dnia: z ładowania wolnego (AC, np. w domu) i z szybkiego (DC, np. Supercharger).')}
            source={t('Liczniki energii w aucie, które rosną przez całe jego życie. Mileva odejmuje stan z poprzedniego dnia z danymi, a AC to całe ładowanie minus DC. Po dniach bez danych energia z przerwy trafia do pierwszego dnia po niej.')} />
          </section>
          </div>
        </>
      )}
    </>
  );
}
