import { endOf, loadPlanned, nearPlanned, parsePlanned, plannedLabel } from '../src/planned';

const now = new Date(2026, 11, 18, 15, 0).getTime();
const item = (over: Record<string, unknown> = {}) => ({
  future: true,
  display_type: 'ROADWORKS',
  title: 'A565 | Bonn-Lengsdorf - Meckenheim-Nord',
  subtitle: 'Meckenheim Richtung Bonn',
  startTimestamp: '2026-12-22T06:00:00',
  description: ['Beginn: 22.12.26 um 06:00 Uhr', 'Ende: 14.01.27 um 15:00 Uhr'],
  coordinate: { lat: '50.70', long: '7.05' },
  ...over,
});

describe('geplante Sperrungen', () => {
  it('liest das Ende aus der Beschreibung', () => {
    expect(endOf(['Beginn: 22.12.26 um 06:00 Uhr', 'Ende: 14.01.27 um 15:00 Uhr'])).toBe(new Date(2027, 0, 14, 15, 0).getTime());
    expect(endOf(['Ende: 03.02.2027'])).toBe(new Date(2027, 1, 3).getTime());
    expect(endOf(['nichts'])).toBeNull();
    expect(endOf(undefined)).toBeNull();
  });

  it('nimmt nur künftige Baustellen und Sperrungen der nächsten 7 Tage', () => {
    const raw = {
      roadworks: [
        item(),
        item({ future: false }),
        item({ display_type: 'SHORT_TERM_ROADWORKS' }),
        item({ startTimestamp: '2027-01-10T06:00:00' }),
        item({ startTimestamp: '2026-12-17T06:00:00' }),
      ],
    };
    const list = parsePlanned(raw, 'A565', now);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ road: 'A565', lat: 50.7, lon: 7.05, end: new Date(2027, 0, 14, 15, 0).getTime() });
  });

  it('holt Baustellen und Sperrungen, entfernt Doppelte und sortiert', async () => {
    const later = item({ title: 'A59 | Später', startTimestamp: '2026-12-23T20:00:00', display_type: 'CLOSURE' });
    const fetchFn = vi.fn(async (url: string) => ({
      ok: true, status: 200,
      json: async () => (url.includes('roadworks') ? { roadworks: [later, item()] } : { closure: [item()] }),
    }));
    const list = await loadPlanned(fetchFn, ['A565'], now);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(list!.map((p) => p.title)).toEqual(['A565 | Bonn-Lengsdorf - Meckenheim-Nord', 'A59 | Später']);
  });

  it('meldet null, wenn nichts geklappt hat', async () => {
    const fetchFn = vi.fn(async () => ({ ok: false, status: 500, json: async () => null }));
    expect(await loadPlanned(fetchFn, ['A565'], now)).toBeNull();
  });

  it('filtert nach Umkreis und beschriftet', () => {
    const [p] = parsePlanned({ roadworks: [item()] }, 'A565', now);
    expect(nearPlanned([p], { lat: 50.7, lon: 7.05 }, 5)).toHaveLength(1);
    expect(nearPlanned([p], { lat: 52.5, lon: 13.4 }, 25)).toHaveLength(0);
    expect(plannedLabel(p)).toBe('Di., 22.12. 06:00 · A565 | Bonn-Lengsdorf - Meckenheim-Nord · bis 14.01.');
  });
});
