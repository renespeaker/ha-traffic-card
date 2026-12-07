import { median, summarizeRoute } from '../src/travel';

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
