import { loadRiver, riverLabel, riverTrend } from '../src/river';

describe('Rheinpegel', () => {
  it('erkennt steigend, fallend und gleich', () => {
    expect(riverTrend([{ value: 260 }, { value: 267 }])).toBe('up');
    expect(riverTrend([{ value: 270 }, { value: 262 }])).toBe('down');
    expect(riverTrend([{ value: 265 }, { value: 267 }])).toBe('flat');
    expect(riverTrend([{ value: 265 }])).toBeNull();
    expect(riverTrend(null)).toBeNull();
  });

  it('lädt Stand und Tendenz', async () => {
    const fetchFn = vi.fn(async (url: string) => ({
      ok: true, status: 200,
      json: async () => (url.includes('currentmeasurement') ? { value: 267, stateMnwMhw: 'normal' } : [{ value: 255 }, { value: 267 }]),
    }));
    expect(await loadRiver(fetchFn, 'BONN')).toEqual({ cm: 267, trend: 'up', state: 'normal' });
    expect(fetchFn.mock.calls[0][0]).toContain('/stations/BONN/W/currentmeasurement.json');
  });

  it('gibt null bei Fehlern', async () => {
    expect(await loadRiver(vi.fn(async () => ({ ok: false, status: 500, json: async () => null })), 'BONN')).toBeNull();
    expect(await loadRiver(vi.fn(async () => { throw new Error('offline'); }), 'BONN')).toBeNull();
  });

  it('schreibt Meter mit Komma', () => {
    expect(riverLabel(267)).toBe('2,67 m');
    expect(riverLabel(1005)).toBe('10,05 m');
  });
});
