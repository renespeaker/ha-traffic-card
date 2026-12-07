import { conditionLabel, loadInfo, parseAlerts, parseAutobahn, parseNina, parsePegel, parseWeather } from '../src/info';

const pegel = { unit: 'cm', currentMeasurement: { timestamp: '2026-12-07T22:30:00+01:00', value: 152.0, stateMnwMhw: 'normal' } };
const weather = { weather: { temperature: 0.5, condition: 'dry', icon: 'cloudy', wind_speed_10: 1.8, visibility: 11325 } };
const alerts = { alerts: [
  { event_de: 'FROST', headline_de: 'Amtliche WARNUNG vor FROST', severity: 'minor', expires: '2026-12-08T06:00:00+00:00' },
  { event_de: 'GLÄTTE', headline_de: 'Amtliche WARNUNG vor GLÄTTE', severity: 'moderate', expires: '2026-12-08T09:00:00+00:00' },
] };
const closures = { closure: [
  { title: 'A565 | Bonn-Nord - Bonn-Beuel', subtitle: ' Meckenheim -> Bonn', future: false, display_type: 'CLOSURE' },
  { title: 'A565 | Bonn-Lengsdorf - Merl', subtitle: ' Bonn -> Meckenheim', future: true, display_type: 'CLOSURE' },
  { title: 'BW Endenicher Ei', subtitle: '', future: false, display_type: 'CLOSURE_ENTRY_EXIT' },
] };
const warnings = { warning: [{ title: 'A59 | Köln - Bonn', subtitle: ' Stau zwischen Troisdorf und Bonn-Beuel', future: false, display_type: 'WARNING' }] };

describe('parsePegel', () => {
  it('liest Wasserstand, Lage und Zeit', () => {
    expect(parsePegel(pegel)).toEqual({ cm: 152, state: 'normal', time: '2026-12-07T22:30:00+01:00' });
  });
  it('gibt null zurück, wenn kein Messwert da ist', () => {
    expect(parsePegel({})).toBeNull();
    expect(parsePegel({ currentMeasurement: { value: 'x' } })).toBeNull();
    expect(parsePegel(null)).toBeNull();
  });
});

describe('parseWeather', () => {
  it('liest Temperatur, Zustand, Wind und Sicht', () => {
    expect(parseWeather(weather)).toEqual({ temperature: 0.5, label: 'bewölkt', wind_kmh: 2, visibility_m: 11325 });
  });
  it('kommt ohne Sichtweite aus und gibt ohne Temperatur null zurück', () => {
    expect(parseWeather({ weather: { temperature: 3, condition: 'rain', icon: 'rain', wind_speed_10: 10 } })!.visibility_m).toBeNull();
    expect(parseWeather({ weather: {} })).toBeNull();
  });
});

describe('conditionLabel', () => {
  it('übersetzt die Zustände von Bright Sky', () => {
    expect(conditionLabel('rain', 'rain')).toBe('Regen');
    expect(conditionLabel('fog', 'fog')).toBe('Nebel');
    expect(conditionLabel('snow', 'snow')).toBe('Schnee');
    expect(conditionLabel('dry', 'clear-night')).toBe('klar');
    expect(conditionLabel('dry', 'partly-cloudy-day')).toBe('wolkig');
    expect(conditionLabel('etwas-neues', '')).toBe('etwas-neues');
  });
});

describe('parseAlerts', () => {
  it('liest die Warnungen, die schwerste zuerst', () => {
    expect(parseAlerts(alerts).map((a) => a.event)).toEqual(['GLÄTTE', 'FROST']);
    expect(parseAlerts(alerts)[0]).toEqual({ event: 'GLÄTTE', headline: 'Amtliche WARNUNG vor GLÄTTE', severity: 'moderate', expires: '2026-12-08T09:00:00+00:00' });
  });
  it('gibt bei fehlender Liste eine leere Liste zurück', () => {
    expect(parseAlerts({})).toEqual([]);
  });
});

describe('parseNina', () => {
  const nina = [
    { id: 'mow.1', payload: { data: { headline: 'Rauchentwicklung in Bonn-Beuel', provider: 'MOWAS', severity: 'Minor' } }, i18nTitle: { de: 'Rauchentwicklung in Bonn-Beuel – Fenster schließen' }, sent: '2026-12-07T20:00:00+01:00' },
    { id: 'lhp.2', payload: { data: { headline: 'Hochwasserinformation Rhein', provider: 'LHP', severity: 'Severe' } } },
    { id: 'kaputt' },
  ];
  it('liest Titel, Herausgeber und Schwere, die schwerste zuerst', () => {
    expect(parseNina(nina)).toEqual([
      { event: 'Hochwasserinformation Rhein', headline: 'Hochwasserinformation Rhein', severity: 'severe', expires: '', source: 'LHP' },
      { event: 'Rauchentwicklung in Bonn-Beuel – Fenster schließen', headline: 'Rauchentwicklung in Bonn-Beuel', severity: 'minor', expires: '', source: 'MOWAS' },
    ]);
  });
  it('gibt bei leerer oder unbekannter Antwort eine leere Liste zurück', () => {
    expect(parseNina([])).toEqual([]);
    expect(parseNina({})).toEqual([]);
  });
});

describe('parseAutobahn', () => {
  it('nimmt bei Sperrungen nur laufende Sperrungen der Fahrbahn', () => {
    expect(parseAutobahn(closures, 'A565', 'closure')).toEqual([
      { road: 'A565', kind: 'closure', title: 'A565 | Bonn-Nord - Bonn-Beuel', detail: 'Meckenheim -> Bonn' },
    ]);
  });
  it('nimmt alle laufenden Warnungen', () => {
    expect(parseAutobahn(warnings, 'A59', 'warning')).toEqual([
      { road: 'A59', kind: 'warning', title: 'A59 | Köln - Bonn', detail: 'Stau zwischen Troisdorf und Bonn-Beuel' },
    ]);
  });
  it('gibt bei unbekanntem Aufbau eine leere Liste zurück', () => {
    expect(parseAutobahn({}, 'A59', 'warning')).toEqual([]);
    expect(parseAutobahn(null, 'A59', 'closure')).toEqual([]);
  });
});

describe('loadInfo', () => {
  const route = (url: string): unknown => {
    if (url.includes('pegelonline')) return pegel;
    if (url.includes('current_weather')) return weather;
    if (url.includes('warnung.bund.de')) return [{ id: 'x', payload: { data: { headline: 'Probealarm', provider: 'MOWAS', severity: 'Minor' } } }];
    if (url.includes('/alerts')) return alerts;
    if (url.includes('/closure')) return closures;
    return warnings;
  };
  const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
  const options = { lat: 50.74, lon: 7.13, roads: ['A59', 'A565'], ars: '053140000000' };

  it('holt Pegel, Wetter, Warnungen und Meldungen, Warnungen der Autobahn vor Sperrungen', async () => {
    const fetchFn = vi.fn(async (url: string) => ok(route(url)));
    const info = await loadInfo(fetchFn, options);
    expect(info.pegel?.cm).toBe(152);
    expect(info.weather?.label).toBe('bewölkt');
    expect(info.alerts).toHaveLength(2);
    expect(info.nina!.map((n) => n.event)).toEqual(['Probealarm']);
    expect(fetchFn.mock.calls.map((c) => c[0])).toContain('https://warnung.bund.de/api31/dashboard/053140000000.json');
    expect(info.notices!.map((n) => n.kind)).toEqual(['warning', 'closure']); // gleiche Meldung zweier Autobahnen nur einmal
    expect(fetchFn.mock.calls.map((c) => c[0])).toContain('https://api.brightsky.dev/current_weather?lat=50.74&lon=7.13');
    expect(fetchFn.mock.calls.map((c) => c[0])).toContain('https://verkehr.autobahn.de/o/autobahn/A565/services/closure');
  });

  it('lässt nur das Feld leer, dessen Quelle ausfällt', async () => {
    const fetchFn = vi.fn(async (url: string) => {
      if (url.includes('pegelonline')) throw new TypeError('Failed to fetch');
      if (url.includes('/alerts')) return { ok: false, status: 500, json: async () => ({}) };
      return ok(route(url));
    });
    const info = await loadInfo(fetchFn, options);
    expect(info.pegel).toBeNull();
    expect(info.alerts).toBeNull();
    expect(info.weather).not.toBeNull();
    expect(info.notices).not.toBeNull();
  });

  it('fragt NINA nicht ab, wenn kein Gebiet genannt ist', async () => {
    const fetchFn = vi.fn(async (url: string) => ok(route(url)));
    const info = await loadInfo(fetchFn, { lat: 50.74, lon: 7.13, roads: [] });
    expect(info.nina).toEqual([]);
    expect(fetchFn.mock.calls.some((c) => c[0].includes('warnung.bund.de'))).toBe(false);
  });

  it('meldet die Meldungen als ausgefallen, wenn keine Autobahn antwortet', async () => {
    const fetchFn = vi.fn(async (url: string) => {
      if (url.includes('autobahn')) throw new TypeError('Failed to fetch');
      return ok(route(url));
    });
    expect((await loadInfo(fetchFn, options)).notices).toBeNull();
  });
});
