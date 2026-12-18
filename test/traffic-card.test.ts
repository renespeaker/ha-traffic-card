import '../src/traffic-card';
import { DEFAULT_LEFT, DEFAULT_RIGHT } from '../src/builtin';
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
  el.setConfig({ catalog_url: '/local/catalog.json', info: false, river: false, ...config });
  document.body.appendChild(el);
  await settle(el);
  return el;
}

const side = (el: TrafficCard, name: 'left' | 'right') => el.shadowRoot!.querySelector(`.side.${name}`)!;
const grid = (el: TrafficCard, name: 'left' | 'right') => el.shadowRoot!.querySelector(`.side.${name} .grid`)!;
const statCalls = (fn: { mock: { calls: unknown[][] } }) => fn.mock.calls.filter((c) => (c[0] as { type?: string }).type === 'recorder/statistics_during_period');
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

  it('zeigt wenige Kacheln groß in einer Spalte und füllt nur die angefangene Aufteilung mit leeren Plätzen', async () => {
    const el = await mount({ left: ['a', 'b'], right: ['a', 'b', 'c', 'd', 'a'] });
    expect(grid(el, 'left').getAttribute('style')).toContain('--cols: 1');
    expect(side(el, 'left').querySelectorAll('.slot')).toHaveLength(3);
    expect(tiles(el, 'left').map((t) => t.source?.id)).toEqual(['a', 'b']);
    expect(side(el, 'left').querySelectorAll('.slot.empty')).toHaveLength(1);
    expect(grid(el, 'right').getAttribute('style')).toContain('--cols: 2');
    expect(grid(el, 'right').getAttribute('style')).toContain('--rows: 3');
    expect(side(el, 'right').querySelectorAll('.slot.empty')).toHaveLength(1);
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

  it('zeigt unten weder Quellenzeile noch Version', async () => {
    const el = await mount({ left: ['a', 'b'], right: ['c'] });
    expect(el.shadowRoot!.querySelector('.attribution')).toBeNull();
    expect(el.shadowRoot!.querySelector('.version')).toBeNull();
  });

  it('zeigt Titel, Untertitel und die Platzhalter der späteren Abschnitte', async () => {
    const el = await mount({ title: 'Lage Mitte', subtitle: 'Wandpanel' });
    for (const t of ['Lage Mitte', 'Wandpanel', 'Noch keine Strecken eingerichtet', 'Verkehrslage folgt']) {
      expect(text(el)).toContain(t);
    }
  });

  it('nimmt hass vor setConfig an, ohne zu werfen', () => {
    const el = document.createElement('traffic-card') as TrafficCard;
    expect(() => { el.hass = { states: {} }; }).not.toThrow();
  });

  it('zeigt ohne Katalogadresse den mitgelieferten Katalog, ohne etwas abzurufen', async () => {
    const el = document.createElement('traffic-card') as TrafficCard;
    el.setConfig({ info: false, river: false });
    document.body.appendChild(el);
    await settle(el);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(tiles(el, 'left').map((t) => t.source?.id).sort()).toEqual([...DEFAULT_LEFT].sort());
    expect(tiles(el, 'right').map((t) => t.source?.id)).toEqual(DEFAULT_RIGHT);
  });

  it('bietet Home Assistant eine Startkonfiguration ohne Pflichtangaben', () => {
    const ctor = customElements.get('traffic-card') as unknown as { getStubConfig(): Record<string, unknown> };
    const el = document.createElement('traffic-card') as TrafficCard;
    expect(() => el.setConfig(ctor.getStubConfig())).not.toThrow();
  });

  it('meldet sich bei Home Assistant als Karte an und nennt ihre Größe', () => {
    const cards = (window as unknown as { customCards: { type: string; name: string }[] }).customCards;
    expect(cards.filter((c) => c.type === 'traffic-card')).toEqual([expect.objectContaining({ name: 'ha-traffic-card' })]);
    expect((document.createElement('traffic-card') as TrafficCard).getCardSize()).toBe(12);
  });

  describe('Fahrzeiten und Karte', () => {
    const maps = { version: 1, sources: [src('a'), { ...src('m1'), kind: 'embed', url: 'https://example.org/m1' }, { ...src('m2'), kind: 'embed', url: 'https://example.org/m2' }] };
    const centerTile = (el: TrafficCard) => el.shadowRoot!.querySelector<TcTile>('.center tc-tile');

    it('weist ohne Strecken darauf hin, dass noch keine eingerichtet sind', async () => {
      const el = await mount({});
      expect(el.shadowRoot!.querySelector('.travel')!.textContent).toContain('Noch keine Strecken eingerichtet');
    });

    it('zeigt je Strecke Name, Weg, Median und Spanne aus den Sensoren von Home Assistant', async () => {
      const el = await mount({ routes: [{ name: 'Zuhause → Köln', via: 'A59', entities: ['sensor.a', 'sensor.b', 'sensor.c'] }] });
      el.hass = { states: { 'sensor.a': { state: '31' }, 'sensor.b': { state: '35.4' }, 'sensor.c': { state: '44' } } };
      await el.updateComplete;
      const route = el.shadowRoot!.querySelector('.route')!.textContent!.replace(/\s+/g, ' ');
      expect(route).toContain('Zuhause → Köln');
      expect(route).toContain('A59');
      expect(route).toContain('35 min');
      expect(route).toContain('31–44');
      expect(route).not.toContain('Quelle');
    });

    it('vergleicht die Fahrzeit mit dem Üblichen aus dem Verlauf von Home Assistant', async () => {
      vi.setSystemTime(new Date(2026, 11, 7, 8, 10));
      const at = (daysAgo: number) => new Date(2026, 11, 7 - daysAgo, 8, 0).getTime();
      const callWS = vi.fn(async (_message: unknown) => ({ 'sensor.a': [{ start: at(7), mean: 26 }, { start: at(14), mean: 30 }, { start: at(21), mean: 27 }] }));
      const el = await mount({ routes: [{ name: 'Zuhause → Köln', entities: ['sensor.a'] }] });
      el.hass = { states: { 'sensor.a': { state: '35' } }, callWS };
      await settle(el);
      const route = el.shadowRoot!.querySelector('.route')!;
      expect(route.textContent!.replace(/\s+/g, ' ')).toContain('+8 min');
      expect(route.textContent).toContain('üblich 27');
      expect(route.querySelector('.rdiff')!.classList.contains('warn')).toBe(true);
      expect(statCalls(callWS)).toHaveLength(1);
      expect(statCalls(callWS)[0][0]).toMatchObject({ type: 'recorder/statistics_during_period', statistic_ids: ['sensor.a'], period: 'hour', types: ['mean'] });

      el.hass = { states: { 'sensor.a': { state: '36' } }, callWS };
      await settle(el);
      expect(statCalls(callWS)).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(3_600_000);
      expect(statCalls(callWS)).toHaveLength(2);
    });

    it('holt das Übliche auch, wenn Home Assistant seine Daten schon vor dem Einhängen übergibt', async () => {
      const callWS = vi.fn(async (_message: unknown) => ({}));
      const el = document.createElement('traffic-card') as TrafficCard;
      el.setConfig({ catalog_url: '/local/catalog.json', info: false, routes: [{ name: 'R', entities: ['sensor.a'] }] });
      el.hass = { states: {}, callWS };
      document.body.appendChild(el);
      await settle(el);
      expect(statCalls(callWS)).toHaveLength(1);
    });

    it('zeigt keinen Vergleich, wenn der Verlauf fehlt oder die Abfrage scheitert', async () => {
      const el = await mount({ routes: [{ name: 'R', entities: ['sensor.a'] }] });
      el.hass = { states: { 'sensor.a': { state: '35' } }, callWS: vi.fn(async () => { throw new Error('nope'); }) };
      await settle(el);
      expect(el.shadowRoot!.querySelector('.rdiff')).toBeNull();
      expect(el.shadowRoot!.querySelector('.route')!.textContent).toContain('35');
    });

    it('nennt bei einer Ankunftszeit die späteste Abfahrt', async () => {
      vi.setSystemTime(new Date(2026, 11, 8, 6, 30));
      const el = await mount({ routes: [{ name: 'Zuhause → Köln', entities: ['sensor.a'], arrive: '08:00' }] });
      el.hass = { states: { 'sensor.a': { state: '38' } } };
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('.rleave')!.textContent!.replace(/\s+/g, ' ').trim()).toBe('los bis 07:22');
    });

    it('zeigt in der Kopfzeile die Gesamtlage mit dem Grund', async () => {
      vi.setSystemTime(new Date(2026, 11, 7, 8, 10));
      const at = (daysAgo: number) => new Date(2026, 11, 7 - daysAgo, 8, 0).getTime();
      const callWS = vi.fn(async (_message: unknown) => ({ 'sensor.a': [{ start: at(7), mean: 26 }, { start: at(14), mean: 28 }] }));
      const el = await mount({ routes: [{ name: 'Zuhause → Köln', entities: ['sensor.a'] }] });
      const status = () => el.shadowRoot!.querySelector('.status')!;
      expect(status().textContent).toContain('Lage ruhig');
      el.hass = { states: { 'sensor.a': { state: '48' } }, callWS };
      await settle(el);
      expect(status().classList.contains('bad')).toBe(true);
      expect(status().textContent!.replace(/\s+/g, ' ')).toContain('Lage kritisch');
      expect(status().textContent).toContain('Zuhause → Köln +21 min');
    });

    it('findet Waze-Sensoren von selbst, wenn keine Strecken eingetragen sind', async () => {
      const el = await mount({});
      el.hass = { states: { 'sensor.zuhause_koeln': { state: '34.6', attributes: { attribution: 'Powered by Waze', friendly_name: 'Zuhause → Köln', route: 'A59' } } } };
      await el.updateComplete;
      const route = el.shadowRoot!.querySelector('.route')!.textContent!.replace(/\s+/g, ' ');
      expect(route).toContain('Zuhause → Köln');
      expect(route).toContain('35 min');
      expect(route).toContain('A59');
    });

    it('nimmt eingetragene Strecken statt der gefundenen', async () => {
      const el = await mount({ routes: [{ name: 'Eigene', entities: ['sensor.a'] }] });
      el.hass = { states: { 'sensor.a': { state: '9' }, 'sensor.w': { state: '34', attributes: { attribution: 'Powered by Waze', friendly_name: 'Gefunden' } } } };
      await el.updateComplete;
      expect(el.shadowRoot!.querySelectorAll('.route')).toHaveLength(1);
      expect(el.shadowRoot!.querySelector('.route')!.textContent).toContain('Eigene');
    });

    it('zeigt „keine Daten“, wenn kein Sensor einen Wert liefert', async () => {
      const el = await mount({ routes: [{ name: 'R', entities: ['sensor.a'] }] });
      el.hass = { states: { 'sensor.a': { state: 'unavailable' } } };
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('.route')!.textContent).toContain('keine Daten');
    });

    it('zeigt höchstens sechs Strecken', async () => {
      const routes = Array.from({ length: 8 }, (_, i) => ({ name: `R${i}`, entities: ['sensor.a'] }));
      const el = await mount({ routes });
      expect(el.shadowRoot!.querySelectorAll('.route')).toHaveLength(6);
    });

    it('zeigt in der Mitte die erste Karte und wechselt beim Antippen zur nächsten und zurück', async () => {
      fetchMock.mockImplementation(async () => okResponse(maps));
      const el = await mount({ left: ['a'], map: ['m1', 'm2'] });
      expect(centerTile(el)!.source?.id).toBe('m1');
      centerTile(el)!.shadowRoot!.querySelector<HTMLElement>('.hit')!.click();
      await el.updateComplete;
      expect(centerTile(el)!.source?.id).toBe('m2');
      expect(el.expandedId).toBeNull();
      centerTile(el)!.shadowRoot!.querySelector<HTMLElement>('.hit')!.click();
      await el.updateComplete;
      expect(centerTile(el)!.source?.id).toBe('m1');
    });

    it('zeigt ohne Karte den Platzhalter', async () => {
      const el = await mount({ left: ['a'] });
      expect(centerTile(el)).toBeNull();
      expect(text(el)).toContain('Verkehrslage folgt');
    });
  });

  describe('Feinschliff', () => {
    it('blendet eine Kachel ohne Bild aus und versucht es nach fünf Minuten neu', async () => {
      const el = await mount({ left: ['a', 'b', 'c'] });
      tiles(el, 'left')[1].shadowRoot!.querySelector<HTMLImageElement>('img.loader')!.dispatchEvent(new Event('error'));
      await settle(el);
      expect(tiles(el, 'left').map((t) => t.source?.id)).toEqual(['a', 'c']);
      expect(side(el, 'left').querySelectorAll('.slot.empty')).toHaveLength(0);
      await vi.advanceTimersByTimeAsync(310_000);
      await el.updateComplete;
      expect(tiles(el, 'left').map((t) => t.source?.id)).toEqual(['a', 'b', 'c']);
    });

    it('zeigt Verknüpfungen als Chip in der Überschrift', async () => {
      fetchMock.mockImplementation(async () => okResponse({ version: 1, sources: [...catalog.sources, { id: 'l', name: 'Stadtkameras', group: 'G', kind: 'link', url: 'https://example.org/', access: 'direct' }] }));
      const el = await mount({ left: ['l', 'a'] });
      expect([...grid(el, 'left').querySelectorAll<TcTile>('tc-tile')].map((t) => t.source?.id)).toEqual(['a']);
      const link = side(el, 'left').querySelector<TcTile>('.hd tc-tile[compact]')!;
      expect(link.compact).toBe(true);
      expect(link.shadowRoot!.textContent).toContain('↗');
    });

    it('zeigt die Tendenz gegenüber vor 15 Minuten', async () => {
      vi.setSystemTime(new Date(2026, 11, 7, 8, 10));
      const callWS = vi.fn(async (m: { type: string }) =>
        m.type === 'history/history_during_period' ? { 'sensor.a': [{ s: '20', lu: (Date.now() - 20 * 60_000) / 1000 }] } : {},
      );
      const el = await mount({ routes: [{ name: 'R', entities: ['sensor.a'] }] });
      el.hass = { states: { 'sensor.a': { state: '26' } }, callWS };
      await settle(el);
      el.hass = { states: { 'sensor.a': { state: '26' } }, callWS };
      await settle(el);
      expect(el.shadowRoot!.querySelector('.trend')!.classList.contains('up')).toBe(true);
    });

    it('markiert eine Strecke, deren Autobahn eine Meldung hat', async () => {
      fetchMock.mockImplementation(async (url: string) =>
        okResponse(url.includes('/warning') && url.includes('A59') ? { warning: [{ title: 'A59 | Köln - Bonn', subtitle: ' Stau', future: false }] } : url.includes('autobahn') ? {} : catalog),
      );
      const el = await mount({ info: true, roads: ['A59'], routes: [{ name: 'R', via: 'A59', entities: ['sensor.a'] }, { name: 'S', via: 'Brücke', entities: ['sensor.b'] }] });
      const routes = el.shadowRoot!.querySelectorAll('.route');
      expect(routes[0].classList.contains('hit')).toBe(true);
      expect(routes[0].querySelector('.ralert')!.textContent).toContain('A59');
      expect(routes[1].classList.contains('hit')).toBe(false);
    });
  });

  describe('Ankunftszeiten', () => {
    const waze = (name: string, min: number) => ({ state: String(min), attributes: { attribution: 'Powered by Waze', friendly_name: name, route: 'A59' } });

    it('zeigt für selbst gefundene Strecken werktags die späteste Abfahrt', async () => {
      vi.setSystemTime(new Date(2026, 11, 18, 7, 30)); // Freitag
      const el = await mount({ arrive: { büro: '07:55' } });
      el.hass = { states: { 'sensor.s': waze('Waze Home Büro Home Büro', 12), 'sensor.k': waze('Waze Home Sportplatz Home Sportplatz', 9) } };
      await settle(el);
      const leaves = [...el.shadowRoot!.querySelectorAll('.rleave')].map((e) => e.textContent!.replace(/\s+/g, ' ').trim());
      expect(leaves).toEqual(['los bis 07:43']);
    });

    it('zeigt am Wochenende keine Abfahrt', async () => {
      vi.setSystemTime(new Date(2026, 11, 19, 7, 30)); // Samstag
      const el = await mount({ arrive: { Büro: '07:55' } });
      el.hass = { states: { 'sensor.s': waze('Waze Home Büro Home Büro', 12) } };
      await settle(el);
      expect(el.shadowRoot!.querySelector('.rleave')).toBeNull();
    });

    it('lehnt eine falsche Uhrzeit ab', () => {
      const el = document.createElement('traffic-card') as TrafficCard;
      expect(() => el.setConfig({ arrive: { Büro: 'früh' } })).toThrow(/arrive/);
    });
  });

  describe('Geplante Sperrungen und Rheinpegel', () => {
    const roadworks = {
      roadworks: [{
        future: true, display_type: 'ROADWORKS', title: 'A565 | Bonn-Lengsdorf - Meckenheim-Nord', subtitle: '',
        startTimestamp: '2026-12-22T06:00:00', description: ['Ende: 14.01.27 um 15:00 Uhr'],
      }],
    };

    it('zeigt geplante Sperrungen der nächsten Tage im Band', async () => {
      vi.setSystemTime(new Date(2026, 11, 18, 15, 0));
      fetchMock.mockImplementation(async (url: string) => okResponse(url.includes('/roadworks') ? roadworks : url.includes('autobahn') ? {} : catalog));
      const el = await mount({ info: true, roads: ['A565'] });
      const plan = [...el.shadowRoot!.querySelectorAll('.fline.plan')].map((e) => e.textContent!.trim());
      expect(plan).toEqual(['Di., 22.12. 06:00 · A565 | Bonn-Lengsdorf - Meckenheim-Nord · bis 14.01.']);
    });

    it('zeigt den Rheinpegel mit Tendenz im Kopf', async () => {
      fetchMock.mockImplementation(async (url: string) =>
        okResponse(url.includes('currentmeasurement') ? { value: 712, stateMnwMhw: 'high' } : url.includes('measurements') ? [{ value: 700 }, { value: 712 }] : catalog),
      );
      const el = await mount({ river: 'bonn' });
      const river = el.shadowRoot!.querySelector('.head .river')!;
      expect(river.textContent!.replace(/\s+/g, ' ')).toContain('Rhein · Bonn');
      expect(river.textContent).toContain('7,12 m');
      expect(river.classList.contains('high')).toBe(true);
      expect(river.querySelector('.trend.up')).not.toBeNull();
      expect(fetchMock.mock.calls.some((c) => String(c[0]).includes('/stations/BONN/W/'))).toBe(true);
      el.remove();
      expect(vi.getTimerCount()).toBe(0);
    });

    it('zeigt keinen Pegel, wenn er abgeschaltet ist', async () => {
      const el = await mount({});
      expect(el.shadowRoot!.querySelector('.river')).toBeNull();
    });
  });

  describe('Bonn überbrückt', () => {
    it('zeigt die neueste Meldung des Feeds und den Hinweis zur Nordbrücke', async () => {
      vi.setSystemTime(new Date('2026-12-18T15:00:00Z'));
      fetchMock.mockImplementation(async (url: string) => okResponse(url.includes('autobahn') ? {} : catalog));
      const el = await mount({ info: true, roads: ['A565'] });
      el.hass = {
        states: {
          'event.bonn_uberbruckt': { state: '2026-12-18T13:51:53Z', attributes: { title: 'Nordbrücke: Auftrag vergeben', link: 'https://www.xn--bonn-berbrckt-0obf.de/x/' } },
        },
      };
      await settle(el);
      const tick = el.shadowRoot!.querySelector('.fline.tick')!;
      expect(tick.textContent!.replace(/\s+/g, ' ').trim()).toBe('vor 1 Std. · Nordbrücke: Auftrag vergeben');
      expect(tick.getAttribute('data-src')).toBe('Bonn überbrückt');
      expect(el.shadowRoot!.querySelector('.info .note')!.textContent).toBe('Nordbrücke für Autos voraussichtlich ab Q2 2028');
    });

    it('lässt Ticker und Hinweis weg, wenn sie abgeschaltet sind', async () => {
      fetchMock.mockImplementation(async (url: string) => okResponse(url.includes('autobahn') ? {} : catalog));
      const el = await mount({ info: true, roads: ['A565'], ticker: false, note: false });
      el.hass = { states: { 'event.bonn_uberbruckt': { state: new Date().toISOString(), attributes: { title: 'X', link: 'https://www.xn--bonn-berbrckt-0obf.de/' } } } };
      await settle(el);
      expect(el.shadowRoot!.querySelector('.fline.tick')).toBeNull();
      expect(el.shadowRoot!.querySelector('.note')).toBeNull();
    });

    it('öffnet beim Antippen einer Strecke die Wochenübersicht und schließt sie wieder', async () => {
      vi.setSystemTime(new Date(2026, 11, 18, 9, 0));
      const rows = Array.from({ length: 28 * 24 }, (_, i) => {
        const t = new Date(2026, 10, 20, 0).getTime() + i * 3_600_000;
        return { start: t, mean: new Date(t).getHours() === 8 ? 25 : 12 };
      });
      const callWS = vi.fn(async (m: unknown) => ((m as { type: string }).type === 'recorder/statistics_during_period' ? { 'sensor.a': rows } : {}));
      const el = await mount({ routes: [{ name: 'Büro', entities: ['sensor.a'] }] });
      el.hass = { states: { 'sensor.a': { state: '12' } }, callWS };
      await settle(el);
      expect(el.shadowRoot!.querySelector('.week')).toBeNull();
      el.shadowRoot!.querySelector<HTMLElement>('.route')!.click();
      await settle(el);
      const week = el.shadowRoot!.querySelector('.week')!;
      expect(week.textContent).toContain('Wann ist es frei? · Büro');
      expect(week.querySelectorAll('.wc')).toHaveLength(7 * 17);
      expect(week.querySelector('.wsum')!.textContent!.replace(/\s+/g, ' ')).toContain('Am zähesten: Mo 8 Uhr (25 min)');
      await vi.advanceTimersByTimeAsync(30_000);
      await settle(el);
      expect(el.shadowRoot!.querySelector('.week')).toBeNull();
    });
  });

  describe('Hell und Dunkel', () => {
    it('ist ohne Angaben dunkel', async () => {
      const el = await mount({});
      expect(el.getAttribute('theme')).toBe('dark');
    });

    it('folgt in der Einstellung auto dem Modus von Home Assistant', async () => {
      const el = await mount({});
      el.hass = { themes: { darkMode: false } };
      await el.updateComplete;
      expect(el.getAttribute('theme')).toBe('light');
      el.hass = { themes: { darkMode: true } };
      await el.updateComplete;
      expect(el.getAttribute('theme')).toBe('dark');
    });

    it('bleibt bei fester Vorgabe hell oder dunkel, egal was Home Assistant meldet', async () => {
      const light = await mount({ theme: 'light' });
      light.hass = { themes: { darkMode: true } };
      await light.updateComplete;
      expect(light.getAttribute('theme')).toBe('light');
      const dark = await mount({ theme: 'dark' });
      dark.hass = { themes: { darkMode: false } };
      await dark.updateComplete;
      expect(dark.getAttribute('theme')).toBe('dark');
    });

    it('lehnt eine unbekannte Vorgabe ab', () => {
      const el = document.createElement('traffic-card') as TrafficCard;
      expect(() => el.setConfig({ theme: 'bunt' })).toThrow(/theme/);
    });
  });

  describe('Meldungen', () => {
    const closure = { closure: [{ title: 'A565 | Bonn-Nord - Bonn-Beuel', subtitle: ' Meckenheim -> Bonn', future: false, display_type: 'CLOSURE' }] };
    const infoRoute = (url: string): unknown => {
      if (url.includes('/closure')) return closure;
      if (url.includes('/warning')) return { warning: [{ title: 'A59 | Köln - Bonn', subtitle: ' Stau', future: false }] };
      return catalog;
    };
    const band = (el: TrafficCard) => el.shadowRoot!.querySelector('.info')!.textContent!.replace(/\s+/g, ' ');

    it('zeigt unten nur die Meldungen der Autobahnen', async () => {
      fetchMock.mockImplementation(async (url: string) => okResponse(infoRoute(url)));
      const el = await mount({ info: true, roads: ['A565'] });
      expect(band(el)).toContain('A565 | Bonn-Nord - Bonn-Beuel');
      expect(band(el)).toContain('A59 | Köln - Bonn');
      expect(el.shadowRoot!.querySelectorAll('.info .field')).toHaveLength(1);
      for (const gone of ['Pegel', 'Wetter', 'Warnungen', 'Abfahrten']) expect(band(el)).not.toContain(gone);
      expect(fetchMock.mock.calls.every((c) => String(c[0]).includes('autobahn') || String(c[0]).includes('catalog'))).toBe(true);
    });

    it('schreibt „nicht erreichbar“, wenn keine Autobahn antwortet, und „keine Meldungen“, wenn es keine gibt', async () => {
      fetchMock.mockImplementation(async (url: string) => {
        if (url.includes('autobahn')) throw new TypeError('Failed to fetch');
        return okResponse(catalog);
      });
      const down = await mount({ info: true, roads: ['A565'] });
      expect(band(down)).toContain('nicht erreichbar');
      fetchMock.mockImplementation(async (url: string) => okResponse(url.includes('/closure') ? { closure: [] } : url.includes('/warning') ? { warning: [] } : catalog));
      const none = await mount({ info: true, roads: ['A565'] });
      expect(band(none)).toContain('keine Meldungen');
    });

    it('holt die Meldungen alle fünf Minuten neu und hört nach dem Entfernen auf', async () => {
      fetchMock.mockImplementation(async (url: string) => okResponse(infoRoute(url)));
      const el = await mount({ info: true, roads: ['A565'] });
      const before = fetchMock.mock.calls.length;
      await vi.advanceTimersByTimeAsync(300_000);
      expect(fetchMock.mock.calls.length).toBe(before + 2);
      el.remove();
      expect(vi.getTimerCount()).toBe(0);
    });

    it('ruft ohne Meldungsband nichts ab und zeigt es nicht', async () => {
      const el = await mount({ info: false });
      expect(el.shadowRoot!.querySelector('.info')).toBeNull();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  describe('Umschalter', () => {
    const buttons = (el: TrafficCard) => [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('.side button.toggle')];
    const ids = (el: TrafficCard, name: 'left' | 'right') => tiles(el, name).map((t) => t.source?.id);
    const config = { left: ['a'], right: ['b'], toggles: [{ name: 'Köln', right: ['c', 'd'] }] };
    beforeEach(() => localStorage.clear());

    it('setzt die Umschalter in die Überschrift ihres Kamerabereichs, mit dem eigenen Namen als erstem Knopf', async () => {
      const el = await mount({ ...config, left_name: 'Bonn', right_name: 'Flughafen' });
      expect(side(el, 'left').querySelector('h2')!.textContent).toBe('Kameras · Bonn');
      expect(side(el, 'left').querySelectorAll('button')).toHaveLength(0);
      const tabs = [...side(el, 'right').querySelectorAll<HTMLButtonElement>('button.tab')];
      expect(tabs.map((b) => b.textContent!.trim())).toEqual(['Flughafen', 'Köln']);
      expect(tabs[0].getAttribute('aria-pressed')).toBe('true');
      tabs[1].click();
      await el.updateComplete;
      expect(ids(el, 'right')).toEqual(['c', 'd']);
      side(el, 'right').querySelector<HTMLButtonElement>('button.base')!.click();
      await el.updateComplete;
      expect(ids(el, 'right')).toEqual(['b']);
      expect(el.shadowRoot!.querySelector('header button')).toBeNull();
    });

    it('zeigt ohne Umschalter keinen Knopf', async () => {
      const el = await mount({ left: ['a'] });
      expect(buttons(el)).toHaveLength(0);
    });

    it('blendet beim Antippen die Kacheln des Umschalters ein und beim zweiten Antippen wieder aus', async () => {
      const el = await mount(config);
      expect(buttons(el).map((b) => b.textContent!.trim())).toEqual(['Köln']);
      expect(buttons(el)[0].getAttribute('aria-pressed')).toBe('false');

      buttons(el)[0].click();
      await el.updateComplete;
      expect(ids(el, 'right')).toEqual(['c', 'd']);
      expect(ids(el, 'left')).toEqual(['a']);
      expect(buttons(el)[0].getAttribute('aria-pressed')).toBe('true');

      buttons(el)[0].click();
      await el.updateComplete;
      expect(ids(el, 'right')).toEqual(['b']);
    });

    it('merkt sich die Wahl über ein Neuladen hinweg', async () => {
      const first = await mount(config);
      buttons(first)[0].click();
      await first.updateComplete;
      first.remove();
      const second = await mount(config);
      expect(ids(second, 'right')).toEqual(['c', 'd']);
    });

    it('schließt eine vergrößerte Kachel beim Umschalten', async () => {
      const el = await mount(config);
      tiles(el, 'left')[0].shadowRoot!.querySelector<HTMLElement>('.hit')!.click();
      await el.updateComplete;
      buttons(el)[0].click();
      await el.updateComplete;
      expect(el.expandedId).toBeNull();
    });
  });

  describe('Vergrößern', () => {
    const tap = async (el: TrafficCard, tile: TcTile) => {
      tile.shadowRoot!.querySelector<HTMLElement>('.hit')!.click();
      await el.updateComplete;
    };

    it('vergrößert die angetippte Kachel und behält dasselbe Element', async () => {
      const el = await mount({ left: ['a', 'b'] });
      const before = tiles(el, 'left')[0];
      await tap(el, before);
      expect(el.expandedId).toBe('a');
      expect(tiles(el, 'left')[0]).toBe(before);
      expect(before.expanded).toBe(true);
      expect(tiles(el, 'left')[1].expanded).toBe(false);
    });

    it('zeigt vergrößert die Live-Quelle der Kachel und schließt über deren Knopf', async () => {
      fetchMock.mockImplementation(async () =>
        okResponse({ version: 1, sources: [{ ...src('bild'), live: 'player' }, { ...src('player'), kind: 'embed', url: 'https://example.org/p', access: 'embed_only', interactive: true }] }),
      );
      const el = await mount({ left: ['bild'] });
      expect(tiles(el, 'left')[0].source!.id).toBe('bild');
      await tap(el, tiles(el, 'left')[0]);
      expect(el.expandedId).toBe('bild');
      expect(tiles(el, 'left')[0].source!.id).toBe('player');
      await vi.advanceTimersByTimeAsync(60_000);
      expect(el.expandedId).toBe('bild');
      tiles(el, 'left')[0].shadowRoot!.querySelector<HTMLElement>('.zoom')!.click();
      await el.updateComplete;
      expect(el.expandedId).toBeNull();
      expect(tiles(el, 'left')[0].source!.id).toBe('bild');
    });

    it('schließt beim zweiten Antippen derselben Kachel', async () => {
      const el = await mount({ left: ['a', 'b'] });
      await tap(el, tiles(el, 'left')[0]);
      await tap(el, tiles(el, 'left')[0]);
      expect(el.expandedId).toBeNull();
      expect(tiles(el, 'left')[0].expanded).toBe(false);
    });

    it('wechselt direkt, wenn eine andere Kachel angetippt wird', async () => {
      const el = await mount({ left: ['a'], right: ['b'] });
      await tap(el, tiles(el, 'left')[0]);
      await tap(el, tiles(el, 'right')[0]);
      expect(el.expandedId).toBe('b');
      expect(tiles(el, 'left')[0].expanded).toBe(false);
      expect(tiles(el, 'right')[0].expanded).toBe(true);
    });

    it('schließt nach 30 Sekunden von selbst, nach 29 noch nicht', async () => {
      const el = await mount({ left: ['a'] });
      await tap(el, tiles(el, 'left')[0]);
      await vi.advanceTimersByTimeAsync(29_000);
      expect(el.expandedId).toBe('a');
      await vi.advanceTimersByTimeAsync(1_000);
      expect(el.expandedId).toBeNull();
    });

    it('zählt die 30 Sekunden ab dem letzten Antippen', async () => {
      const el = await mount({ left: ['a'], right: ['b'] });
      await tap(el, tiles(el, 'left')[0]);
      await vi.advanceTimersByTimeAsync(20_000);
      await tap(el, tiles(el, 'right')[0]);
      await vi.advanceTimersByTimeAsync(20_000);
      expect(el.expandedId).toBe('b');
    });

    it('vergrößert bei doppelt genannter Kennung nur die erste Kachel', async () => {
      const el = await mount({ left: ['a', 'a'] });
      await tap(el, tiles(el, 'left')[1]);
      expect(tiles(el, 'left').map((t) => t.expanded)).toEqual([true, false]);
    });

    it('vergrößert keine Kachel ohne Quelle', async () => {
      const el = await mount({ left: ['gibtsnicht'] });
      tiles(el, 'left')[0].dispatchEvent(new CustomEvent('tc-toggle', { detail: { id: 'gibtsnicht' }, bubbles: true, composed: true }));
      await el.updateComplete;
      expect(el.expandedId).toBeNull();
    });

    it('ist nach Entfernen und erneutem Einhängen wieder geschlossen', async () => {
      const el = await mount({ left: ['a'] });
      await tap(el, tiles(el, 'left')[0]);
      el.remove();
      document.body.appendChild(el);
      await settle(el);
      expect(el.expandedId).toBeNull();
    });

    it('lässt nach dem Entfernen keinen Zeitgeber für das Schließen zurück', async () => {
      const el = await mount({ left: ['a'] });
      await tap(el, tiles(el, 'left')[0]);
      el.remove();
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  it('hinterlässt nach dem Entfernen keine Zeitgeber', async () => {
    fetchMock.mockImplementation(async () => ({ ok: false, status: 500, json: async () => ({}) }));
    const el = await mount({ left: ['a'] });
    el.remove();
    expect(vi.getTimerCount()).toBe(0);
  });
});
