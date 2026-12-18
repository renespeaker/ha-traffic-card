import { addSample, laterHint, parseHistory, routeRoads, trendOf, valueAt } from '../src/trend';

const MIN = 60_000;
const now = Date.UTC(2026, 11, 18, 8, 0);

describe('Tendenz der Fahrzeit', () => {
  it('nimmt den Wert von vor 15 Minuten', () => {
    const s = [{ t: now - 40 * MIN, v: 10 }, { t: now - 20 * MIN, v: 20 }, { t: now - 5 * MIN, v: 30 }];
    expect(valueAt(s, now - 15 * MIN)).toBe(20);
    expect(valueAt([{ t: now - 50 * MIN, v: 10 }], now - 15 * MIN)).toBeNull();
  });

  it('steigt, fällt oder bleibt', () => {
    const s = [{ t: now - 20 * MIN, v: 20 }];
    expect(trendOf([s], 24, now)).toBe('up');
    expect(trendOf([s], 17, now)).toBe('down');
    expect(trendOf([s], 21, now)).toBe('flat');
    expect(trendOf([[]], 21, now)).toBeNull();
    expect(trendOf([s], null, now)).toBeNull();
  });

  it('liest den Verlauf von Home Assistant', () => {
    const h = parseHistory({ 'sensor.a': [{ s: '20.4', lu: now / 1000 }, { s: 'unavailable', lu: now / 1000 }] }, ['sensor.a', 'sensor.b']);
    expect(h.get('sensor.a')).toEqual([{ t: now, v: 20.4 }]);
    expect(h.has('sensor.b')).toBe(false);
  });

  it('hält nur die letzten 45 Minuten', () => {
    const s = addSample([{ t: now - 60 * MIN, v: 1 }, { t: now - 10 * MIN, v: 2 }], { t: now, v: 3 }, now);
    expect(s.map((x) => x.v)).toEqual([2, 3]);
  });
});

describe('Strecken und Meldungen', () => {
  it('findet die Straßen im Weg', () => {
    expect(routeRoads('A59 · A565')).toEqual(['A59', 'A565']);
    expect(routeRoads('B 56, Königswinterer Str.')).toEqual(['B56']);
    expect(routeRoads('Hans-Böckler-Str.')).toEqual([]);
  });

  it('nennt eine bessere Abfahrt in der nächsten Stunde', () => {
    const d = new Date(2026, 11, 18, 8, 10);
    expect(laterHint(41, 30, d)).toBe('ab 09:00 meist 30 min');
    expect(laterHint(41, 39, d)).toBeNull();
    expect(laterHint(null, 30, d)).toBeNull();
  });
});
