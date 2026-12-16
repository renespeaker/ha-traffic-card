import { distanceKm, loadNotices, nearNotices, parseAutobahn, roadStates, type Notice } from '../src/info';

const closures = { closure: [
  { title: 'A565 | Bonn-Nord - Bonn-Beuel', subtitle: ' Meckenheim -> Bonn', future: false, display_type: 'CLOSURE' },
  { title: 'A565 | Bonn-Lengsdorf - Merl', subtitle: ' Bonn -> Meckenheim', future: true, display_type: 'CLOSURE' },
  { title: 'BW Endenicher Ei', subtitle: '', future: false, display_type: 'CLOSURE_ENTRY_EXIT' },
] };
const warnings = { warning: [{ title: 'A59 | Köln - Bonn', subtitle: ' Stau zwischen Troisdorf und Bonn-Beuel', future: false, display_type: 'WARNING' }] };
const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });

describe('parseAutobahn', () => {
  it('nimmt bei Sperrungen nur laufende Sperrungen der Fahrbahn', () => {
    expect(parseAutobahn(closures, 'A565', 'closure')).toEqual([
      { road: 'A565', kind: 'closure', title: 'A565 | Bonn-Nord - Bonn-Beuel', detail: 'Meckenheim -> Bonn' },
    ]);
  });
  it('nimmt alle laufenden Warnungen', () => {
    expect(parseAutobahn(warnings, 'A59', 'warning')).toEqual([
      { road: 'A59', kind: 'warning', title: 'A59 | Köln - Bonn', detail: 'Stau zwischen Troisdorf und Bonn-Beuel', jam: 'stau' },
    ]);
  });
  it('liest Lage und Verkehrsart', () => {
    const raw = { warning: [{ title: 'A3 | Siebengebirge', subtitle: 'Köln -> Frankfurt', future: false, abnormalTrafficType: 'SLOW_TRAFFIC', coordinate: { lat: '50.7', long: '7.2' } }] };
    expect(parseAutobahn(raw, 'A3', 'warning')[0]).toMatchObject({ lat: 50.7, lon: 7.2, jam: 'zaeh' });
  });
  it('gibt bei unbekanntem Aufbau eine leere Liste zurück', () => {
    expect(parseAutobahn({}, 'A59', 'warning')).toEqual([]);
    expect(parseAutobahn(null, 'A59', 'closure')).toEqual([]);
  });
});

describe('loadNotices', () => {
  const route = (url: string): unknown => (url.includes('/closure') ? closures : warnings);

  it('holt je Autobahn Warnungen und Sperrungen, Warnungen zuerst, gleiche Meldungen nur einmal', async () => {
    const fetchFn = vi.fn(async (url: string) => ok(route(url)));
    const notices = await loadNotices(fetchFn, ['A59', 'A565']);
    expect(notices!.map((n) => n.kind)).toEqual(['warning', 'closure']);
    expect(fetchFn.mock.calls.map((c) => c[0])).toContain('https://verkehr.autobahn.de/o/autobahn/A565/services/closure');
    expect(fetchFn).toHaveBeenCalledTimes(4);
  });

  it('behält die Meldungen der übrigen Autobahnen, wenn eine nicht antwortet', async () => {
    const fetchFn = vi.fn(async (url: string) => {
      if (url.includes('A59')) throw new TypeError('Failed to fetch');
      return ok(route(url));
    });
    expect(await loadNotices(fetchFn, ['A59', 'A565'])).toHaveLength(2);
  });

  it('meldet einen Ausfall, wenn keine Autobahn antwortet', async () => {
    const fetchFn = vi.fn(async (_url: string) => ({ ok: false, status: 500, json: async () => ({}) }));
    expect(await loadNotices(fetchFn, ['A59'])).toBeNull();
  });
});

describe('Umkreis und Lage je Autobahn', () => {
  const home = { lat: 50.75, lon: 7.13 };
  const near: Notice = { road: 'A59', kind: 'warning', title: 'A59 | Beuel', detail: '', lat: 50.76, lon: 7.12, jam: 'stau' };
  const far: Notice = { road: 'A3', kind: 'warning', title: 'A3 | Passau', detail: '', lat: 48.74, lon: 13.11 };
  const noPos: Notice = { road: 'A565', kind: 'closure', title: 'A565 | Bonn-Nord', detail: '' };

  it('rechnet Entfernungen in Kilometern', () => {
    expect(distanceKm(50.7374, 7.0982, 50.9375, 6.9603)).toBeCloseTo(24.4, 0);
  });
  it('behält nur Meldungen im Umkreis, solche ohne Lage bleiben', () => {
    expect(nearNotices([near, far, noPos], home, 25)).toEqual([near, noPos]);
    expect(nearNotices([near, far], null, 25)).toEqual([near, far]);
  });
  it('gibt je Autobahn die schwerste Lage an, ohne Meldung frei', () => {
    const states = roadStates(['A59', 'A565', 'A3', 'A555'], [near, noPos, { ...far, lat: undefined, lon: undefined }]);
    expect(states.map((s) => `${s.road} ${s.label}`)).toEqual(['A59 Stau', 'A565 gesperrt', 'A3 Meldung', 'A555 frei']);
  });
});
