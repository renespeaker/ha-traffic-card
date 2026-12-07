import { loadDepartures, parseDepartures } from '../src/departures';

const NOW = Date.parse('2026-12-07T21:50:00Z');
const event = (planned: string, estimated: string | undefined, number: string, destination: string, status: string[] = ['MONITORED']) => ({
  realtimeStatus: status,
  departureTimePlanned: planned,
  ...(estimated ? { departureTimeEstimated: estimated } : {}),
  transportation: { number, destination: { name: destination } },
});
const raw = { stopEvents: [
  event('2026-12-07T21:55:00Z', '2026-12-07T21:55:00Z', '603', 'Bonn Bechlinghoven Alte Schulstr.'),
  event('2026-12-07T22:17:00Z', '2026-12-07T22:20:12Z', '603', 'Bonn Röttgen Schleife'),
  event('2026-12-07T22:25:00Z', undefined, '66', 'Siegburg Bf'),
  event('2026-12-07T21:40:00Z', '2026-12-07T21:41:00Z', '603', 'Bonn Hbf'),
  event('2026-12-07T22:30:00Z', undefined, '529', 'Bonn Hbf', ['CANCELLED']),
] };

describe('parseDepartures', () => {
  it('liest Linie, Ziel, Abfahrtszeit und Verspätung und lässt Vergangenes weg', () => {
    expect(parseDepartures(raw, NOW)).toEqual([
      { line: '603', destination: 'Bechlinghoven Alte Schulstr.', timeMs: Date.parse('2026-12-07T21:55:00Z'), delayMin: 0, cancelled: false },
      { line: '603', destination: 'Röttgen Schleife', timeMs: Date.parse('2026-12-07T22:20:12Z'), delayMin: 3, cancelled: false },
      { line: '66', destination: 'Siegburg Bf', timeMs: Date.parse('2026-12-07T22:25:00Z'), delayMin: 0, cancelled: false },
      { line: '529', destination: 'Hbf', timeMs: Date.parse('2026-12-07T22:30:00Z'), delayMin: 0, cancelled: true },
    ]);
  });

  it('gibt bei unbekanntem Aufbau eine leere Liste zurück', () => {
    expect(parseDepartures({}, NOW)).toEqual([]);
    expect(parseDepartures(null, NOW)).toEqual([]);
    expect(parseDepartures({ stopEvents: [{ transportation: {} }] }, NOW)).toEqual([]);
  });
});

describe('loadDepartures', () => {
  const stops = [{ name: 'Nonnenpfad', id: 'de:05314:65343' }, { name: 'Gerhardstr.', id: 'de:05314:65355' }];

  it('fragt jede Haltestelle über ihre Kennung ab', async () => {
    const fetchFn = vi.fn(async (_url: string) => ({ ok: true, status: 200, json: async () => raw }));
    const result = await loadDepartures(fetchFn, stops, NOW);
    expect(result.map((r) => r.name)).toEqual(['Nonnenpfad', 'Gerhardstr.']);
    expect(result[0].items).toHaveLength(4);
    expect(fetchFn.mock.calls[0][0]).toContain('name_dm=de%3A05314%3A65343');
    expect(fetchFn.mock.calls[0][0]).toContain('useRealtime=1');
  });

  it('leert nur die Haltestelle, deren Abruf scheitert', async () => {
    const fetchFn = vi.fn(async (url: string) => {
      if (url.includes('65355')) throw new TypeError('Failed to fetch');
      return { ok: true, status: 200, json: async () => raw };
    });
    const result = await loadDepartures(fetchFn, stops, NOW);
    expect(result[0].items).not.toBeNull();
    expect(result[1].items).toBeNull();
  });
});
