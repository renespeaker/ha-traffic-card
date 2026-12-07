import { fitScale, parseConfig } from '../src/config';

describe('parseConfig', () => {
  it('verlangt catalog_url', () => {
    expect(() => parseConfig({})).toThrow(/catalog_url/);
  });

  it('setzt Vorgaben für Titel, Untertitel und Listen', () => {
    expect(parseConfig({ catalog_url: '/x', left: ['a'], right: [] })).toEqual({
      catalog_url: '/x', title: 'Lagebild', subtitle: '', left: ['a'], right: [],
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
