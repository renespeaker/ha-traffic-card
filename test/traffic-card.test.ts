import '../src/traffic-card';
import type { TrafficCard } from '../src/traffic-card';
import type { TcTile } from '../src/tile';

vi.mock('../src/hls', () => ({ attachHls: () => () => undefined }));

const src = (id: string, attribution?: string) => ({
  id, name: `Kamera ${id}`, group: 'G', kind: 'image', url: `https://example.org/${id}.jpg`, access: 'direct', attribution,
});
const catalog = { version: 1, sources: [src('a', 'Quelle A'), src('b', 'Quelle A'), src('c', 'Quelle B'), src('d', 'Quelle D')] };

const okResponse = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
let fetchMock: ReturnType<typeof vi.fn>;

async function settle(el: TrafficCard): Promise<void> {
  for (let i = 0; i < 5; i++) await vi.advanceTimersByTimeAsync(0);
  await el.updateComplete;
}

async function mount(config: Record<string, unknown>): Promise<TrafficCard> {
  const el = document.createElement('traffic-card') as TrafficCard;
  el.setConfig({ catalog_url: '/local/catalog.json', ...config });
  document.body.appendChild(el);
  await settle(el);
  return el;
}

const side = (el: TrafficCard, name: 'left' | 'right') => el.shadowRoot!.querySelector(`.side.${name}`)!;
const tiles = (el: TrafficCard, name: 'left' | 'right') => [...side(el, name).querySelectorAll<TcTile>('tc-tile')];
const text = (el: TrafficCard) => el.shadowRoot!.textContent ?? '';

describe('traffic-card', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    fetchMock = vi.fn(async () => okResponse(catalog));
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('zeigt links acht Plätze, belegt mit den genannten Quellen und sonst leer', async () => {
    const el = await mount({ left: ['a', 'b'] });
    expect(side(el, 'left').querySelectorAll('.slot')).toHaveLength(8);
    expect(tiles(el, 'left').map((t) => t.source?.id)).toEqual(['a', 'b']);
    expect(side(el, 'left').querySelectorAll('.slot.empty')).toHaveLength(6);
    expect(side(el, 'right').querySelectorAll('.slot.empty')).toHaveLength(8);
  });

  it('zeigt je Seite höchstens acht Kacheln', async () => {
    const el = await mount({ left: ['a', 'b', 'c', 'd', 'a', 'b', 'c', 'd', 'a', 'b'] });
    expect(tiles(el, 'left')).toHaveLength(8);
  });

  it('gibt eine unbekannte Kennung an die Kachel weiter', async () => {
    const el = await mount({ left: ['gibtsnicht'] });
    expect(tiles(el, 'left')[0].missingId).toBe('gibtsnicht');
    expect(tiles(el, 'left')[0].source).toBeUndefined();
  });

  it('meldet einen nicht ladbaren Katalog mit Adresse und versucht es nach 60 Sekunden erneut', async () => {
    fetchMock.mockImplementation(async () => ({ ok: false, status: 404, json: async () => ({}) }));
    const el = await mount({ left: ['a'] });
    expect(text(el)).toContain('Katalog nicht ladbar: /local/catalog.json (Status 404)');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockImplementation(async () => okResponse(catalog));
    await vi.advanceTimersByTimeAsync(60_000);
    await settle(el);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(text(el)).not.toContain('Katalog nicht ladbar');
    expect(tiles(el, 'left')).toHaveLength(1);
  });

  it('meldet einen Katalog, der kein JSON ist, genauso', async () => {
    fetchMock.mockImplementation(async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('x'); } }));
    const el = await mount({ left: ['a'] });
    expect(text(el)).toContain('Katalog nicht ladbar: /local/catalog.json (kein gültiges JSON)');
  });

  it('meldet einen Katalog mit falschem Aufbau genauso', async () => {
    fetchMock.mockImplementation(async () => okResponse({ version: 2, sources: [] }));
    const el = await mount({ left: ['a'] });
    expect(text(el)).toContain('Katalog nicht ladbar: /local/catalog.json');
  });

  it('zeigt während des Ladens „Katalog wird geladen“', async () => {
    fetchMock.mockImplementation(() => new Promise(() => undefined));
    const el = await mount({ left: ['a'] });
    expect(text(el)).toContain('Katalog wird geladen');
  });

  it('schreibt übersprungene Katalogeinträge einmal in die Konsole und nicht auf den Bildschirm', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    fetchMock.mockImplementation(async () => okResponse({ version: 1, sources: [src('a'), { id: 'kaputt' }] }));
    const el = await mount({ left: ['a'] });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(text(el)).not.toContain('kaputt');
    expect(tiles(el, 'left')).toHaveLength(1);
  });

  it('nennt in der Quellenzeile jede Quelle der gezeigten Kacheln genau einmal', async () => {
    const el = await mount({ left: ['a', 'b'], right: ['c'] });
    expect(el.shadowRoot!.querySelector('.attribution')!.textContent!.trim()).toBe('Quelle A · Quelle B');
  });

  it('zeigt Titel, Untertitel und die Platzhalter der späteren Abschnitte', async () => {
    const el = await mount({ title: 'Lage Beuel', subtitle: 'Wandpanel' });
    for (const t of ['Lage Beuel', 'Wandpanel', 'Fahrzeiten folgen', 'Verkehrslage folgt', 'Meldungen, Abfahrten, Rhein und Wetter folgen']) {
      expect(text(el)).toContain(t);
    }
  });

  it('nimmt hass vor setConfig an, ohne zu werfen', () => {
    const el = document.createElement('traffic-card') as TrafficCard;
    expect(() => { el.hass = { states: {} }; }).not.toThrow();
  });

  it('wirft in setConfig bei fehlender Katalogadresse', () => {
    const el = document.createElement('traffic-card') as TrafficCard;
    expect(() => el.setConfig({})).toThrow(/catalog_url/);
  });

  it('meldet sich bei Home Assistant als Karte an und nennt ihre Größe', () => {
    const cards = (window as unknown as { customCards: { type: string; name: string }[] }).customCards;
    expect(cards.filter((c) => c.type === 'traffic-card')).toEqual([expect.objectContaining({ name: 'Traffic Card' })]);
    expect((document.createElement('traffic-card') as TrafficCard).getCardSize()).toBe(12);
  });

  it('hinterlässt nach dem Entfernen keine Zeitgeber', async () => {
    fetchMock.mockImplementation(async () => ({ ok: false, status: 500, json: async () => ({}) }));
    const el = await mount({ left: ['a'] });
    el.remove();
    expect(vi.getTimerCount()).toBe(0);
  });
});
