import { discoverRoutes, median, summarizeRoute } from '../src/travel';
import { shortRouteName } from '../src/travel';

const NOW = Date.parse('2026-12-07T08:00:00Z');
const at = (minAgo: number) => new Date(NOW - minAgo * 60_000).toISOString();

describe('median', () => {
  it('nimmt den mittleren Wert und bei gerader Anzahl das Mittel der beiden mittleren', () => {
    expect(median([12])).toBe(12);
    expect(median([30, 10, 20])).toBe(20);
    expect(median([10, 20, 30, 100])).toBe(25);
    expect(median([])).toBeNull();
  });
});

describe('discoverRoutes', () => {
  const waze = (name: string, route?: string) => ({ state: '21', attributes: { attribution: 'Powered by Waze', friendly_name: name, route, unit_of_measurement: 'min' } });

  it('findet Waze-Fahrzeiten und nimmt Namen und Weg aus dem Sensor, nach Namen sortiert', () => {
    const states = {
      'sensor.zuhause_koeln': waze('Zuhause → Köln', 'A59'),
      'sensor.bonn_zentrum': waze('Beuel → Bonn Zentrum', 'Sankt Augustiner Straße; Kennedybrücke'),
      'sensor.temperatur': { state: '21', attributes: { friendly_name: 'Temperatur' } },
      'binary_sensor.waze': waze('Kein Sensor'),
    };
    expect(discoverRoutes(states)).toEqual([
      { name: 'Beuel → Bonn Zentrum', via: 'Sankt Augustiner Straße; Kennedybrücke', entities: ['sensor.bonn_zentrum'], arrive: '' },
      { name: 'Zuhause → Köln', via: 'A59', entities: ['sensor.zuhause_koeln'], arrive: '' },
    ]);
  });

  it('nimmt die Kennung als Namen, wenn der Sensor keinen hat, und kommt ohne Daten aus', () => {
    expect(discoverRoutes({ 'sensor.x': { state: '5', attributes: { attribution: 'Powered by Waze' } } })).toEqual([
      { name: 'sensor.x', via: '', entities: ['sensor.x'], arrive: '' },
    ]);
    expect(discoverRoutes(undefined)).toEqual([]);
  });

  it('stellt die Strecken aus order in dieser Reihenfolge vorn an, den Rest nach Namen dahinter', () => {
    const states = {
      'sensor.hbf': waze('Waze Home BN Hbf Home BN Hbf'),
      'sensor.bnlw': waze('Waze Home BNLW Home BNLW'),
      'sensor.hq': waze('Waze Home HQ Home HQ'),
      'sensor.kita': waze('Waze Home KiTa Home KiTa'),
      'sensor.schule': waze('Waze Home Schule Home Schule'),
    };
    expect(discoverRoutes(states, ['Schule', 'bnlw', 'KiTa', 'HQ', 'Gibt es nicht']).map((r) => r.name)).toEqual([
      'Schule', 'BNLW', 'KiTa', 'HQ', 'Bonn Hauptbahnhof',
    ]);
    expect(discoverRoutes(states, ['Schule'], ['bonn hauptbahnhof', 'HQ']).map((r) => r.name)).toEqual(['Schule', 'BNLW', 'KiTa']);
  });
});

describe('summarizeRoute', () => {
  it('bildet den Median über alle brauchbaren Quellen und nennt die Spanne', () => {
    const states = {
      'sensor.a': { state: '14.2', last_reported: at(2) },
      'sensor.b': { state: '18', last_reported: at(3) },
      'sensor.c': { state: '15', last_reported: at(1) },
    };
    expect(summarizeRoute(states, ['sensor.a', 'sensor.b', 'sensor.c'], NOW)).toEqual({ minutes: 15, min: 14, max: 18, count: 3 });
  });

  it('lässt fehlende, nicht verfügbare und nicht numerische Werte aus', () => {
    const states = {
      'sensor.a': { state: 'unavailable' },
      'sensor.b': { state: 'unknown' },
      'sensor.c': { state: 'abc' },
      'sensor.d': { state: '21' },
    };
    expect(summarizeRoute(states, ['sensor.a', 'sensor.b', 'sensor.c', 'sensor.d', 'sensor.fehlt'], NOW)).toEqual({ minutes: 21, min: 21, max: 21, count: 1 });
  });

  it('lässt Werte aus, die seit mehr als 20 Minuten nicht gemeldet wurden', () => {
    const states = { 'sensor.a': { state: '40', last_reported: at(21) }, 'sensor.b': { state: '12', last_reported: at(20) } };
    expect(summarizeRoute(states, ['sensor.a', 'sensor.b'], NOW).minutes).toBe(12);
  });

  it('behält Werte ohne Meldezeit', () => {
    expect(summarizeRoute({ 'sensor.a': { state: '9' } }, ['sensor.a'], NOW).count).toBe(1);
  });

  it('meldet keine Minuten, wenn nichts Brauchbares da ist', () => {
    expect(summarizeRoute({}, ['sensor.a'], NOW)).toEqual({ minutes: null, min: null, max: null, count: 0 });
    expect(summarizeRoute(undefined, ['sensor.a'], NOW).minutes).toBeNull();
  });
});

describe('shortRouteName', () => {
  it('kürzt die Namen der Waze-Sensoren auf das Ziel', () => {
    expect(
      ['Waze Home BN Hbf Home BN Hbf', 'Waze Home BNLW Home BNLW', 'Waze Home HQ Home HQ', 'Waze Home KiTa Home KiTa', 'Waze Home Schule Travel Time'].map(shortRouteName),
    ).toEqual(['Bonn Hauptbahnhof', 'BNLW', 'HQ', 'KiTa', 'Schule']);
  });
  it('lässt eigene Namen stehen', () => {
    expect(shortRouteName('Beuel → Köln')).toBe('Beuel → Köln');
    expect(shortRouteName('Waze')).toBe('Waze');
  });
});
