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
  el.setConfig({ catalog_url: '/local/catalog.json', info: false, stops: [], ...config });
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

  it('zeigt wenige Kacheln groß in einer Spalte und füllt nur die angefangene Aufteilung mit leeren Plätzen', async () => {
    const el = await mount({ left: ['a', 'b'], right: ['a', 'b', 'c', 'd', 'a'] });
    expect(side(el, 'left').getAttribute('style')).toContain('--cols: 1');
    expect(side(el, 'left').querySelectorAll('.slot')).toHaveLength(3);
    expect(tiles(el, 'left').map((t) => t.source?.id)).toEqual(['a', 'b']);
    expect(side(el, 'left').querySelectorAll('.slot.empty')).toHaveLength(1);
    expect(side(el, 'right').getAttribute('style')).toContain('--cols: 2');
    expect(side(el, 'right').getAttribute('style')).toContain('--rows: 3');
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

  it('nennt in der Quellenzeile jede Quelle der gezeigten Kacheln genau einmal', async () => {
    const el = await mount({ left: ['a', 'b'], right: ['c'] });
    expect(el.shadowRoot!.querySelector('.attribution')!.textContent!.trim()).toBe('Quelle A · Quelle B');
  });

  it('zeigt Titel, Untertitel und die Platzhalter der späteren Abschnitte', async () => {
    const el = await mount({ title: 'Lage Beuel', subtitle: 'Wandpanel' });
    for (const t of ['Lage Beuel', 'Wandpanel', 'Noch keine Strecken eingerichtet', 'Verkehrslage folgt']) {
      expect(text(el)).toContain(t);
    }
  });

  it('nennt unten rechts die Version, damit erkennbar ist, welche Fassung läuft', async () => {
    const el = await mount({ left: ['a'] });
    expect(el.shadowRoot!.querySelector('.version')!.textContent).toMatch(/^v\d+\.\d+\.\d+$/);
  });

  it('nimmt hass vor setConfig an, ohne zu werfen', () => {
    const el = document.createElement('traffic-card') as TrafficCard;
    expect(() => { el.hass = { states: {} }; }).not.toThrow();
  });

  it('zeigt ohne Katalogadresse den mitgelieferten Katalog, ohne etwas abzurufen', async () => {
    const el = document.createElement('traffic-card') as TrafficCard;
    el.setConfig({ info: false });
    document.body.appendChild(el);
    await settle(el);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(tiles(el, 'left').map((t) => t.source?.id)).toEqual(DEFAULT_LEFT);
    expect(tiles(el, 'right').map((t) => t.source?.id)).toEqual(DEFAULT_RIGHT);
  });

  it('bietet Home Assistant eine Startkonfiguration ohne Pflichtangaben', () => {
    const ctor = customElements.get('traffic-card') as unknown as { getStubConfig(): Record<string, unknown> };
    const el = document.createElement('traffic-card') as TrafficCard;
    expect(() => el.setConfig(ctor.getStubConfig())).not.toThrow();
  });

  it('meldet sich bei Home Assistant als Karte an und nennt ihre Größe', () => {
    const cards = (window as unknown as { customCards: { type: string; name: string }[] }).customCards;
    expect(cards.filter((c) => c.type === 'traffic-card')).toEqual([expect.objectContaining({ name: 'Traffic Card' })]);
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
      const el = await mount({ routes: [{ name: 'Beuel → Köln', via: 'A59', entities: ['sensor.a', 'sensor.b', 'sensor.c'] }] });
      el.hass = { states: { 'sensor.a': { state: '31' }, 'sensor.b': { state: '35.4' }, 'sensor.c': { state: '44' } } };
      await el.updateComplete;
      const route = el.shadowRoot!.querySelector('.route')!.textContent!.replace(/\s+/g, ' ');
      expect(route).toContain('Beuel → Köln');
      expect(route).toContain('A59');
      expect(route).toContain('35 min');
      expect(route).toContain('31–44');
      expect(route).toContain('3 Quellen');
    });

    it('vergleicht die Fahrzeit mit dem Üblichen aus dem Verlauf von Home Assistant', async () => {
      vi.setSystemTime(new Date(2026, 11, 7, 8, 10));
      const at = (daysAgo: number) => new Date(2026, 11, 7 - daysAgo, 8, 0).getTime();
      const callWS = vi.fn(async (_message: unknown) => ({ 'sensor.a': [{ start: at(7), mean: 26 }, { start: at(14), mean: 30 }, { start: at(21), mean: 27 }] }));
      const el = await mount({ routes: [{ name: 'Beuel → Köln', entities: ['sensor.a'] }] });
      el.hass = { states: { 'sensor.a': { state: '35' } }, callWS };
      await settle(el);
      const route = el.shadowRoot!.querySelector('.route')!;
      expect(route.textContent!.replace(/\s+/g, ' ')).toContain('+8 min');
      expect(route.textContent).toContain('üblich 27');
      expect(route.querySelector('.rdiff')!.classList.contains('warn')).toBe(true);
      expect(callWS).toHaveBeenCalledTimes(1);
      expect(callWS.mock.calls[0][0]).toMatchObject({ type: 'recorder/statistics_during_period', statistic_ids: ['sensor.a'], period: 'hour', types: ['mean'] });

      el.hass = { states: { 'sensor.a': { state: '36' } }, callWS };
      await settle(el);
      expect(callWS).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(3_600_000);
      expect(callWS).toHaveBeenCalledTimes(2);
    });

    it('holt das Übliche auch, wenn Home Assistant seine Daten schon vor dem Einhängen übergibt', async () => {
      const callWS = vi.fn(async (_message: unknown) => ({}));
      const el = document.createElement('traffic-card') as TrafficCard;
      el.setConfig({ catalog_url: '/local/catalog.json', info: false, stops: [], routes: [{ name: 'R', entities: ['sensor.a'] }] });
      el.hass = { states: {}, callWS };
      document.body.appendChild(el);
      await settle(el);
      expect(callWS).toHaveBeenCalledTimes(1);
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
      const el = await mount({ routes: [{ name: 'Beuel → Köln', entities: ['sensor.a'], arrive: '08:00' }] });
      el.hass = { states: { 'sensor.a': { state: '38' } } };
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('.rleave')!.textContent!.replace(/\s+/g, ' ').trim()).toBe('los bis 07:22');
    });

    it('zeigt in der Kopfzeile die Gesamtlage mit dem Grund', async () => {
      vi.setSystemTime(new Date(2026, 11, 7, 8, 10));
      const at = (daysAgo: number) => new Date(2026, 11, 7 - daysAgo, 8, 0).getTime();
      const callWS = vi.fn(async (_message: unknown) => ({ 'sensor.a': [{ start: at(7), mean: 26 }, { start: at(14), mean: 28 }] }));
      const el = await mount({ routes: [{ name: 'Beuel → Köln', entities: ['sensor.a'] }] });
      const status = () => el.shadowRoot!.querySelector('.status')!;
      expect(status().textContent).toContain('Lage ruhig');
      el.hass = { states: { 'sensor.a': { state: '48' } }, callWS };
      await settle(el);
      expect(status().classList.contains('bad')).toBe(true);
      expect(status().textContent!.replace(/\s+/g, ' ')).toContain('Lage kritisch');
      expect(status().textContent).toContain('Beuel → Köln +21 min');
    });

    it('findet Waze-Sensoren von selbst, wenn keine Strecken eingetragen sind', async () => {
      const el = await mount({});
      el.hass = { states: { 'sensor.beuel_koeln': { state: '34.6', attributes: { attribution: 'Powered by Waze', friendly_name: 'Beuel → Köln', route: 'A59' } } } };
      await el.updateComplete;
      const route = el.shadowRoot!.querySelector('.route')!.textContent!.replace(/\s+/g, ' ');
      expect(route).toContain('Beuel → Köln');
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

  describe('Infoband', () => {
    const infoRoute = (url: string): unknown => {
      if (url.includes('pegelonline')) return { currentMeasurement: { value: 152, stateMnwMhw: 'normal', timestamp: 't' } };
      if (url.includes('warnung.bund.de')) return [{ id: 'x', payload: { data: { headline: 'Rauchentwicklung in Beuel', provider: 'MOWAS', severity: 'Severe' } } }];
      if (url.includes('current_weather')) return { weather: { temperature: 0.5, condition: 'dry', icon: 'cloudy', wind_speed_10: 7.4, visibility: 11325 } };
      if (url.includes('/alerts')) return { alerts: [{ event_de: 'GLÄTTE', headline_de: 'Amtliche WARNUNG vor GLÄTTE', severity: 'minor', expires: 'x' }] };
      if (url.includes('/closure')) return { closure: [{ title: 'A565 | Bonn-Nord - Bonn-Beuel', subtitle: ' Meckenheim -> Bonn', future: false, display_type: 'CLOSURE' }] };
      if (url.includes('/warning')) return { warning: [] };
      return catalog;
    };
    const band = (el: TrafficCard) => el.shadowRoot!.querySelector('.info')!.textContent!.replace(/\s+/g, ' ');

    it('zeigt Meldungen, Rheinpegel, Wetter und Warnungen', async () => {
      fetchMock.mockImplementation(async (url: string) => okResponse(infoRoute(url)));
      const el = await mount({ info: true, roads: ['A565'] });
      expect(band(el)).toContain('A565 | Bonn-Nord - Bonn-Beuel');
      expect(band(el)).toContain('152 cm');
      expect(band(el)).toContain('0,5 °C');
      expect(band(el)).toContain('bewölkt');
      expect(band(el)).toContain('GLÄTTE');
      expect(band(el)).toContain('Rauchentwicklung in Beuel');
    });

    it('schreibt „nicht erreichbar“ nur in das Feld, dessen Quelle ausfällt', async () => {
      fetchMock.mockImplementation(async (url: string) => {
        if (url.includes('pegelonline')) throw new TypeError('Failed to fetch');
        return okResponse(infoRoute(url));
      });
      const el = await mount({ info: true, roads: ['A565'] });
      expect(el.shadowRoot!.querySelector('.field.rhein')!.textContent).toContain('nicht erreichbar');
      expect(el.shadowRoot!.querySelector('.field.wetter')!.textContent).toContain('0,5 °C');
    });

    it('sagt ausdrücklich, wenn es keine Meldungen und keine Warnungen gibt', async () => {
      fetchMock.mockImplementation(async (url: string) => {
        if (url.includes('/alerts')) return okResponse({ alerts: [] });
        if (url.includes('warnung.bund.de')) return okResponse([]);
        if (url.includes('/closure')) return okResponse({ closure: [] });
        return okResponse(infoRoute(url));
      });
      const el = await mount({ info: true, roads: ['A565'] });
      expect(band(el)).toContain('keine Meldungen');
      expect(band(el)).toContain('keine Warnungen');
    });

    it('holt die Werte alle fünf Minuten neu und hört nach dem Entfernen auf', async () => {
      fetchMock.mockImplementation(async (url: string) => okResponse(infoRoute(url)));
      const el = await mount({ info: true, roads: ['A565'] });
      const before = fetchMock.mock.calls.length;
      await vi.advanceTimersByTimeAsync(300_000);
      expect(fetchMock.mock.calls.length).toBe(before + 6);
      el.remove();
      expect(vi.getTimerCount()).toBe(0);
    });

    it('zeigt je Haltestelle die nächsten Abfahrten mit Minuten und Verspätung und holt sie jede Minute neu', async () => {
      vi.setSystemTime(Date.parse('2026-12-07T21:50:00Z'));
      const departures = { stopEvents: [
        { realtimeStatus: ['MONITORED'], departureTimePlanned: '2026-12-07T21:55:00Z', departureTimeEstimated: '2026-12-07T21:57:00Z', transportation: { number: '603', destination: { name: 'Bonn Röttgen Schleife' } } },
      ] };
      fetchMock.mockImplementation(async (url: string) => okResponse(url.includes('XML_DM_REQUEST') ? departures : infoRoute(url)));
      const el = await mount({ info: true, roads: ['A565'], stops: [{ name: 'Nonnenpfad', id: 'de:05314:65343' }] });
      const field = () => el.shadowRoot!.querySelector('.field.abfahrten')!.textContent!.replace(/\s+/g, ' ');
      expect(field()).toContain('Nonnenpfad');
      expect(field()).toContain('603');
      expect(field()).toContain('Röttgen Schleife');
      expect(field()).toContain('7 min');
      expect(field()).toContain('+2');
      const calls = () => fetchMock.mock.calls.filter((c) => String(c[0]).includes('XML_DM_REQUEST')).length;
      expect(calls()).toBe(1);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(calls()).toBe(2);
      el.remove();
      expect(vi.getTimerCount()).toBe(0);
    });

    it('zeigt ohne Haltestellen kein Abfahrtsfeld', async () => {
      fetchMock.mockImplementation(async (url: string) => okResponse(infoRoute(url)));
      const el = await mount({ info: true, roads: ['A565'], stops: [] });
      expect(el.shadowRoot!.querySelector('.field.abfahrten')).toBeNull();
    });

    it('liest Abfahrten aus einem Sensor von Home Assistant, wenn die Haltestelle einen nennt, ohne selbst abzurufen', async () => {
      vi.setSystemTime(Date.parse('2026-12-07T21:50:00Z'));
      fetchMock.mockImplementation(async (url: string) => okResponse(infoRoute(url)));
      const el = await mount({ info: true, roads: ['A565'], stops: [{ name: 'Nonnenpfad', entity: 'sensor.abfahrten_nonnenpfad' }] });
      const field = () => el.shadowRoot!.querySelector('.field.abfahrten')!.textContent!.replace(/\s+/g, ' ');
      expect(field()).toContain('Sensor fehlt');
      el.hass = { states: { 'sensor.abfahrten_nonnenpfad': { state: '1', attributes: { stopEvents: [
        { realtimeStatus: ['MONITORED'], departureTimePlanned: '2026-12-07T21:55:00Z', transportation: { number: '603', destination: { name: 'Bonn Röttgen Schleife' } } },
      ] } } } };
      await el.updateComplete;
      expect(field()).toContain('603');
      expect(field()).toContain('5 min');
      expect(fetchMock.mock.calls.some((c) => String(c[0]).includes('XML_DM_REQUEST'))).toBe(false);
    });

    it('ruft ohne Infoband nichts ab und zeigt es nicht', async () => {
      const el = await mount({ info: false });
      expect(el.shadowRoot!.querySelector('.info')).toBeNull();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  describe('Umschalter', () => {
    const buttons = (el: TrafficCard) => [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('header button.toggle')];
    const ids = (el: TrafficCard, name: 'left' | 'right') => tiles(el, name).map((t) => t.source?.id);
    const config = { left: ['a'], right: ['b'], toggles: [{ name: 'Köln', right: ['c', 'd'] }] };
    beforeEach(() => localStorage.clear());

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

    it('nennt in der Quellenzeile die eingeblendeten Quellen', async () => {
      const el = await mount(config);
      buttons(el)[0].click();
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('.attribution')!.textContent!.trim()).toBe('Quelle A · Quelle B · Quelle D');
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
