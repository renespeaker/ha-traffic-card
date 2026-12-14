import { loadNotices, parseAutobahn } from '../src/info';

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
      { road: 'A59', kind: 'warning', title: 'A59 | Köln - Bonn', detail: 'Stau zwischen Troisdorf und Bonn-Beuel' },
    ]);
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
