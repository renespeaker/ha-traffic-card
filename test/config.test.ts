import { builtinCatalog, DEFAULT_LEFT, DEFAULT_MAPS, DEFAULT_RIGHT } from '../src/builtin';
import { fitScale, parseConfig } from '../src/config';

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
      catalog_url: '/x', title: 'Lagebild', subtitle: '', left: ['a'], right: [], routes: [], map: [],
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
      { name: 'Beuel → Köln', via: 'A59', entities: ['sensor.a', 'sensor.b'] },
      { name: 'X', via: '', entities: ['sensor.c'] },
    ]);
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
    for (const id of [...DEFAULT_LEFT, ...DEFAULT_RIGHT, ...DEFAULT_MAPS]) {
      expect(ids.has(id), id).toBe(true);
      expect(usable.has(id), `${id} ist gesperrt`).toBe(true);
    }
  });
});
