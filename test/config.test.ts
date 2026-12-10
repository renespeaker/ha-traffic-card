import { builtinCatalog, DEFAULT_LEFT, DEFAULT_MAPS, DEFAULT_RIGHT, DEFAULT_STOPS, DEFAULT_TOGGLES } from '../src/builtin';
import { fitScale, parseConfig, sideGrid } from '../src/config';

describe('parseConfig', () => {
  it('kommt ohne Angaben aus und nimmt dann den mitgelieferten Katalog mit Standardaufteilung', () => {
    const c = parseConfig({});
    expect(c.catalog_url).toBeUndefined();
    expect(c.left).toEqual(DEFAULT_LEFT);
    expect(c.right).toEqual(DEFAULT_RIGHT);
  });

  it('lehnt eine catalog_url ab, die keine Zeichenkette ist', () => {
    expect(() => parseConfig({ catalog_url: 5 })).toThrow(/catalog_url/);
  });

  it('nimmt die Standardaufteilung nicht, wenn eine eigene Seite oder ein eigener Katalog genannt ist', () => {
    expect(parseConfig({ left: ['a'] }).right).toEqual([]);
    expect(parseConfig({ catalog_url: '/x' }).left).toEqual([]);
  });

  it('setzt Vorgaben für Titel, Untertitel und Listen', () => {
    expect(parseConfig({ catalog_url: '/x', left: ['a'], right: [] })).toEqual({
      catalog_url: '/x', title: 'Lagebild', subtitle: '', left: ['a'], right: [], routes: [], map: [], toggles: [],
      theme: 'auto', info: true, roads: ['A59', 'A565', 'A562', 'A555'], location: { lat: 50.74, lon: 7.13 }, stops: [], nina: '053140000000', link_close_s: 45,
    });
    expect(parseConfig({ catalog_url: '/x' }).left).toEqual([]);
  });

  it('lehnt left ab, wenn es keine Liste von Zeichenketten ist', () => {
    expect(() => parseConfig({ catalog_url: '/x', left: 'a', right: [] })).toThrow(/left/);
    expect(() => parseConfig({ catalog_url: '/x', left: [1], right: [] })).toThrow(/left/);
  });

  it('lehnt right ab, wenn es keine Liste von Zeichenketten ist', () => {
    expect(() => parseConfig({ catalog_url: '/x', left: [], right: {} })).toThrow(/right/);
  });

  it('lehnt eine Konfiguration ab, die kein Objekt ist', () => {
    expect(() => parseConfig(null)).toThrow(/Konfiguration/);
  });
});

describe('Strecken und Karte', () => {
  it('hat ohne Angabe keine Strecken', () => {
    expect(parseConfig({}).routes).toEqual([]);
  });

  it('liest Strecken mit Name, Weg und Sensoren', () => {
    const c = parseConfig({ routes: [{ name: 'Beuel → Köln', via: 'A59', entities: ['sensor.a', 'sensor.b'] }, { name: 'X', entities: ['sensor.c'] }] });
    expect(c.routes).toEqual([
      { name: 'Beuel → Köln', via: 'A59', entities: ['sensor.a', 'sensor.b'], arrive: '' },
      { name: 'X', via: '', entities: ['sensor.c'], arrive: '' },
    ]);
  });

  it('liest eine Ankunftszeit je Strecke und lehnt unlesbare ab', () => {
    expect(parseConfig({ routes: [{ name: 'X', entities: ['sensor.c'], arrive: '08:00' }] }).routes[0].arrive).toBe('08:00');
    expect(() => parseConfig({ routes: [{ name: 'X', entities: ['sensor.c'], arrive: '8 Uhr' }] })).toThrow(/arrive/);
  });

  it('lehnt fehlerhafte Strecken mit einem Hinweis auf routes ab', () => {
    expect(() => parseConfig({ routes: 'x' })).toThrow(/routes/);
    expect(() => parseConfig({ routes: [{ name: 'X' }] })).toThrow(/routes/);
    expect(() => parseConfig({ routes: [{ entities: ['sensor.a'] }] })).toThrow(/routes/);
  });

  it('nimmt beim mitgelieferten Katalog die Standardkarten, sonst keine', () => {
    expect(parseConfig({}).map).toEqual(DEFAULT_MAPS);
    expect(parseConfig({ catalog_url: '/x' }).map).toEqual([]);
  });

  it('nimmt eine oder mehrere Karten aus der Konfiguration', () => {
    expect(parseConfig({ map: 'a' }).map).toEqual(['a']);
    expect(parseConfig({ map: ['a', 'b'] }).map).toEqual(['a', 'b']);
    expect(() => parseConfig({ map: 5 })).toThrow(/map/);
  });
});

describe('Umschalter', () => {
  it('bietet beim mitgelieferten Katalog einen Umschalter für Köln, sonst keinen', () => {
    expect(parseConfig({}).toggles).toEqual(DEFAULT_TOGGLES);
    expect(parseConfig({ catalog_url: '/x' }).toggles).toEqual([]);
    expect(parseConfig({ toggles: [] }).toggles).toEqual([]);
  });

  it('liest eigene Umschalter mit Name und mindestens einer Seite', () => {
    expect(parseConfig({ toggles: [{ name: 'Köln', right: ['a'] }, { name: 'X', left: ['b'], right: ['c'] }] }).toggles).toEqual([
      { name: 'Köln', right: ['a'] },
      { name: 'X', left: ['b'], right: ['c'] },
    ]);
  });

  it('lehnt fehlerhafte Umschalter mit einem Hinweis auf toggles ab', () => {
    expect(() => parseConfig({ toggles: 'x' })).toThrow(/toggles/);
    expect(() => parseConfig({ toggles: [{ name: 'X' }] })).toThrow(/toggles/);
    expect(() => parseConfig({ toggles: [{ right: ['a'] }] })).toThrow(/toggles/);
    expect(() => parseConfig({ toggles: [{ name: 'X', right: 'a' }] })).toThrow(/toggles/);
  });
});

describe('Haltestellen', () => {
  it('nimmt beim mitgelieferten Katalog die Haltestellen rund um Vilich, sonst keine', () => {
    expect(parseConfig({}).stops).toEqual(DEFAULT_STOPS);
    expect(parseConfig({ catalog_url: '/x' }).stops).toEqual([]);
    expect(parseConfig({ stops: [] }).stops).toEqual([]);
  });

  it('liest eigene Haltestellen mit Name und Kennung und lehnt unvollständige ab', () => {
    expect(parseConfig({ stops: [{ name: 'X', id: 'de:1:2' }] }).stops).toEqual([{ name: 'X', id: 'de:1:2' }]);
    expect(parseConfig({ stops: [{ name: 'X', entity: 'sensor.x' }] }).stops).toEqual([{ name: 'X', entity: 'sensor.x' }]);
    expect(() => parseConfig({ stops: [{ name: 'X' }] })).toThrow(/stops/);
    expect(() => parseConfig({ stops: 'x' })).toThrow(/stops/);
  });
});

describe('Verknüpfungen', () => {
  it('schließt geöffnete Seiten nach 45 Sekunden, wenn nichts anderes genannt ist', () => {
    expect(parseConfig({}).link_close_s).toBe(45);
    expect(parseConfig({ link_close_s: 120 }).link_close_s).toBe(120);
  });
  it('lehnt unbrauchbare Zeiten ab', () => {
    expect(() => parseConfig({ link_close_s: 0 })).toThrow(/link_close_s/);
    expect(() => parseConfig({ link_close_s: 'x' })).toThrow(/link_close_s/);
  });
});

describe('sideGrid', () => {
  it('nimmt bis vier Kacheln eine Spalte, darüber zwei', () => {
    expect(sideGrid(0)).toEqual({ cols: 1, rows: 3 });
    expect(sideGrid(2)).toEqual({ cols: 1, rows: 3 });
    expect(sideGrid(4)).toEqual({ cols: 1, rows: 4 });
    expect(sideGrid(5)).toEqual({ cols: 2, rows: 3 });
    expect(sideGrid(6)).toEqual({ cols: 2, rows: 3 });
    expect(sideGrid(8)).toEqual({ cols: 2, rows: 4 });
  });
});

describe('fitScale', () => {
  it('passt die Entwurfsgröße 1280 × 1024 in den Behälter ein', () => {
    expect(fitScale(640, 512)).toBe(0.5);
    expect(fitScale(1280, 800)).toBe(0.78125);
    expect(fitScale(1280, 1024)).toBe(1);
  });

  it('bleibt bei 1, solange der Behälter keine Größe hat', () => {
    expect(fitScale(0, 0)).toBe(1);
    expect(fitScale(1280, 0)).toBe(1);
  });
});

describe('mitgelieferter Katalog', () => {
  it('ist fehlerfrei und enthält jede Kennung der Standardaufteilung', () => {
    const { catalog, errors } = builtinCatalog();
    expect(errors).toEqual([]);
    const ids = new Set(catalog.sources.map((s) => s.id));
    const usable = new Set(catalog.sources.filter((s) => s.access !== 'blocked').map((s) => s.id));
    expect(DEFAULT_LEFT.length).toBeLessThanOrEqual(8);
    expect(DEFAULT_RIGHT.length).toBeLessThanOrEqual(8);
    const toggled = DEFAULT_TOGGLES.flatMap((t) => [...(t.left ?? []), ...(t.right ?? [])]);
    for (const id of [...DEFAULT_LEFT, ...DEFAULT_RIGHT, ...DEFAULT_MAPS, ...toggled]) {
      expect(ids.has(id), id).toBe(true);
      expect(usable.has(id), `${id} ist gesperrt`).toBe(true);
    }
  });
});
