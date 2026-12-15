import { describe, expect, it, vi } from 'vitest';

// Moduł nie łączy się z bazą, ale config.ts wymaga adresu bazy
vi.hoisted(() => { process.env.DATABASE_URL ??= 'postgres://test@localhost/test'; process.env.SESSION_SECRET ??= 'test'; });
import { codesFromConfig, modelOf, paintName, parseOptions, teslaImageUrls } from '../src/lib/carImage.js';

describe('wizualizacja z konfiguratora Tesli', () => {
  it('czyta listę opcji w różnych kształtach odpowiedzi', () => {
    expect(parseOptions({ response: { codes: [{ code: '$MT369', displayName: 'Long Range', isActive: true }, { code: 'PN01', displayName: 'Stealth Grey' }, { code: '$W38A', isActive: false }] } }))
      .toEqual([{ code: '$MT369', name: 'Long Range' }, { code: '$PN01', name: 'Stealth Grey' }]);
    expect(parseOptions({ codes: ['$PPSW', ' '] })).toEqual([{ code: '$PPSW', name: null }]);
    expect(parseOptions(null)).toEqual([]);
  });

  it('rozpoznaje model z kodów, vehicle_config i VIN', () => {
    expect(modelOf(['$MTY90'], null, 'LRW3E7FS0RC000000')).toBe('my');
    expect(modelOf([], { car_type: 'modely' }, 'LRW3E7FS0RC000000')).toBe('my');
    expect(modelOf([], null, 'XP7YGCEK0SB000000')).toBe('my');
    expect(modelOf([], null, 'LRW3E7FS0RC000000')).toBe('m3');
  });

  it('buduje adresy: najpierw wszystkie kody, potem tylko wygląd', () => {
    const urls = teslaImageUrls({ vin: 'XP7YGCEK0SB000000', option_codes: parseOptions({ codes: ['$MTY90', '$PN01', '$WY19P', '$IPB12', '$APBS', '$PL31'] }) });
    expect(urls[0]).toContain('options=$MTY90,$PN01,$WY19P,$IPB12,$APBS,$PL31');
    expect(urls[0]).toContain('model=my');
    expect(urls[0]).toContain('view=FRONT34');
    expect(urls[1]).toContain('view=STUD_3QTR');
    expect(urls[2]).toContain('options=$MTY90,$PN01,$WY19P,$IPB12&');
    expect(urls.every((u) => u.startsWith('https://static-assets.tesla.com/configurator/compositor?'))).toBe(true);
    // VIN nigdy nie trafia do Tesli w adresie obrazka
    expect(urls.some((u) => u.includes('XP7'))).toBe(false);
  });

  it('bez lakieru w danych nie ma wizualizacji (zostaje zdjęcie)', () => {
    expect(teslaImageUrls({ vin: 'LRW3E7FS0RC000000', option_codes: [] })).toEqual([]);
    expect(teslaImageUrls({ vin: 'LRW3E7FS0RC000000', option_codes: [{ code: '$MT369', name: null }] })).toEqual([]);
  });

  it('składa kody z vehicle_config dla Highlanda i Junipera', () => {
    expect(codesFromConfig({ exterior_color: 'StealthGrey', wheel_type: 'Photon18' }, 'm3', 'LRW3E7FS0RC000000'))
      .toEqual(['$MT369', '$IPB11', '$W38A', '$PN01']);
    expect(codesFromConfig({ exterior_color: 'PearlWhite', wheel_type: 'Crossflow19' }, 'my', 'XP7YGCEK0SB000000'))
      .toEqual(['$MTY90', '$IPB12', '$WY19P', '$PPSW']);
    expect(codesFromConfig({ exterior_color: 'MidnightSilver', wheel_type: 'Gemini19' }, 'my', 'XP7YGCEK0NB000000'))
      .toEqual(['$MTY13', '$INPB0', '$WY19B', '$PMNG']);
    expect(teslaImageUrls({ vin: 'XP7YGCEK0SB000000', vehicle_config: { car_type: 'modely', exterior_color: 'UltraRed' } })[0]).toContain('$PR01');
  });

  it('podaje nazwę lakieru', () => {
    expect(paintName({ option_codes: [{ code: '$MT369', name: 'LR' }, { code: '$PN01', name: 'Stealth Grey' }] })).toBe('Stealth Grey');
    expect(paintName({ vehicle_config: { exterior_color: 'DeepBlue' } })).toBe('Deep Blue');
    expect(paintName({})).toBeNull();
  });
});
