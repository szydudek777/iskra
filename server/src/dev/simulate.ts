/**
 * Symulator auta do testów bez prawdziwej Tesli: publikuje do MQTT dane
 * w tym samym formacie co fleet-telemetry (dispatcher MQTT).
 * Przejazd po Warszawie, potem ładowanie.
 *
 * MQTT_URL=mqtt://localhost:1883 npm run simulate -- [VIN] [przyspieszenie]
 */
import mqtt from 'mqtt';

const url = process.env.MQTT_URL ?? 'mqtt://localhost:1883';
const base = process.env.MQTT_TOPIC_BASE ?? 'telemetry';
const vin = process.argv[2] ?? '5YJ3SIMULATOR0001';
const speedup = Number(process.argv[3] ?? 20);
const client = mqtt.connect(url);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms / speedup));
const pub = (field: string, value: unknown) => client.publishAsync(`${base}/${vin}/v/${field}`, JSON.stringify(value), { qos: 1 });

// Trasa: Mokotów -> Śródmieście -> Praga (punkty pośrednie)
const route: [number, number][] = [
  [52.1935, 21.0346], [52.2005, 21.0251], [52.2101, 21.0180], [52.2200, 21.0120], [52.2297, 21.0122],
  [52.2360, 21.0200], [52.2420, 21.0330], [52.2480, 21.0450], [52.2530, 21.0560],
];

await new Promise((r) => client.on('connect', r));
console.log('symulacja', vin);
let odoMi = 12000, energy = 55, soc = 74;
await pub('VehicleName', 'Symulowana Tesla');
await pub('Gear', 'ShiftStateP');
await pub('Location', { latitude: route[0][0], longitude: route[0][1] });
await pub('BatteryLevel', soc); await pub('EnergyRemaining', energy); await pub('Odometer', odoMi);
await pub('OutsideTemp', 4); await pub('InsideTemp', 19); await pub('Locked', true);
await pub('DetailedChargeState', 'DetailedChargeStateDisconnected');
// Bateria
await pub('NominalFullPackEnergyKwh', 72.6); await pub('IdealBatteryRange', 260);
await pub('ModuleTempMin', 9.5); await pub('ModuleTempMax', 11.0);
await pub('BrickVoltageMin', 3.905); await pub('BrickVoltageMax', 3.918); await pub('BrickSocMinPercent', 73);
await pub('PackVoltage', 388.2); await pub('PackCurrent', -1.2); await pub('BatteryHeaterOn', false); await pub('BMSState', 'BMSStateStandby');
await pub('LifetimeEnergyChargedKwh', 4120.5); await pub('LifetimeDcChargeEnergyKwh', 980.2);
await pub('LifetimeEnergyGainedRegen', 610.4); await pub('LifetimeEnergyUsed', 3890.1);
await sleep(2000);

await pub('Locked', false);
await pub('Gear', 'ShiftStateD');
for (let i = 0; i < route.length - 1; i++) {
  const [a, b] = [route[i], route[i + 1]];
  for (let s = 0; s < 10; s++) {
    const f = s / 10;
    const speedMph = 20 + Math.round(Math.random() * 20);
    odoMi += 0.06; energy -= 0.012 + Math.random() * 0.006; soc = Math.round((energy / 75) * 100);
    await pub('VehicleSpeed', speedMph);
    await pub('Odometer', Number(odoMi.toFixed(2)));
    await pub('EnergyRemaining', Number(energy.toFixed(3)));
    await pub('BatteryLevel', soc);
    await pub('Location', { latitude: a[0] + (b[0] - a[0]) * f, longitude: a[1] + (b[1] - a[1]) * f });
    await sleep(5000);
  }
}
await pub('VehicleSpeed', 0);
await pub('Gear', 'ShiftStateP');
await pub('Locked', true);
await sleep(3000);

console.log('ładowanie');
await pub('FastChargerPresent', false);
await pub('DetailedChargeState', 'DetailedChargeStateCharging');
for (let i = 0; i < 20; i++) {
  energy += 0.18; soc = Math.round((energy / 75) * 100);
  await pub('ACChargingPower', 11);
  await pub('ACChargingEnergyIn', Number((0.18 * (i + 1)).toFixed(2)));
  await pub('BatteryLevel', soc); await pub('EnergyRemaining', Number(energy.toFixed(3)));
  await sleep(30000);
}
await pub('ACChargingPower', 0);
await pub('DetailedChargeState', 'DetailedChargeStateComplete');
await sleep(3000);
console.log('koniec');
await client.endAsync();
