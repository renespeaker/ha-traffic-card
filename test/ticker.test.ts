import { findTicker, tickerAge, tickerFresh } from '../src/ticker';

const now = Date.UTC(2026, 11, 18, 15, 0);
const states = {
  'event.andere': { state: '2026-12-18T10:00:00Z', attributes: { title: 'Fremd', link: 'https://example.org/x' } },
  'event.bonn_uberbruckt': {
    state: '2026-12-18T13:51:53Z',
    attributes: { title: 'Nordbrücke: Auftrag vergeben', link: 'https://www.xn--bonn-berbrckt-0obf.de/nordbruecke/aktueller-stand/x/' },
  },
};

describe('Ticker', () => {
  it('findet den Feed von „Bonn überbrückt“ von selbst', () => {
    expect(findTicker(states, 'auto')).toEqual({
      entity: 'event.bonn_uberbruckt',
      title: 'Nordbrücke: Auftrag vergeben',
      link: 'https://www.xn--bonn-berbrckt-0obf.de/nordbruecke/aktueller-stand/x/',
      at: Date.UTC(2026, 11, 18, 13, 51, 53),
    });
  });

  it('nimmt eine genannte Entität und ist aus mit leerem Namen', () => {
    expect(findTicker(states, 'event.andere')?.title).toBe('Fremd');
    expect(findTicker(states, '')).toBeNull();
    expect(findTicker({}, 'auto')).toBeNull();
  });

  it('zeigt nur Meldungen der letzten drei Tage und schreibt das Alter', () => {
    const t = findTicker(states, 'auto')!;
    expect(tickerFresh(t, now)).toBe(true);
    expect(tickerFresh(t, now + 4 * 86_400_000)).toBe(false);
    expect(tickerAge(t.at, now)).toBe('vor 1 Std.');
    expect(tickerAge(now - 20 * 60_000, now)).toBe('vor 20 Min.');
    expect(tickerAge(now - 2 * 86_400_000, now)).toBe('vor 2 Tagen');
  });
});
