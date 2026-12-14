import { loadCatalog, parseCatalog } from '../src/catalog';

const valid = {
  id: 'a',
  name: 'A',
  group: 'G',
  kind: 'image',
  url: 'https://example.org/a.jpg',
  access: 'direct',
  interval_s: 60,
};

it('liest das Merkmal interactive nur als Wahrheitswert', () => {
  const base = { id: 'e', name: 'E', group: 'G', kind: 'embed', url: 'https://example.org/', access: 'embed_only' };
  expect(parseCatalog({ version: 1, sources: [{ ...base, interactive: true }] }).catalog.sources[0].interactive).toBe(true);
  expect(parseCatalog({ version: 1, sources: [{ ...base, interactive: 'ja' }] }).catalog.sources[0].interactive).toBeUndefined();
});

it('kennt die Quellenart link', () => {
  const r = parseCatalog({ version: 1, sources: [{ id: 'l', name: 'L', group: 'G', kind: 'link', url: 'https://example.org/', access: 'direct' }] });
  expect(r.errors).toEqual([]);
  expect(r.catalog.sources[0].kind).toBe('link');
});

describe('parseCatalog', () => {
  it('liest einen gültigen Katalog', () => {
    const r = parseCatalog({ version: 1, sources: [valid] });
    expect(r.errors).toEqual([]);
    expect(r.catalog.sources[0].interval_s).toBe(60);
  });

  it('überspringt Einträge ohne Pflichtfeld und meldet sie', () => {
    const r = parseCatalog({
      version: 1,
      sources: [
        { id: 'a', name: 'A' },
        { id: 'b', name: 'B', group: 'G', kind: 'embed', url: 'https://example.org/b', access: 'embed_only' },
      ],
    });
    expect(r.catalog.sources.map((s) => s.id)).toEqual(['b']);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0]).toContain('a');
  });

  it('überspringt doppelte Kennungen', () => {
    const r = parseCatalog({ version: 1, sources: [valid, { ...valid, name: 'Zweiter' }] });
    expect(r.catalog.sources).toHaveLength(1);
    expect(r.catalog.sources[0].name).toBe('A');
    expect(r.errors).toHaveLength(1);
  });

  it('lehnt eine unbekannte Art ab und nennt das Feld', () => {
    const r = parseCatalog({ version: 1, sources: [{ ...valid, kind: 'mjpeg' }] });
    expect(r.catalog.sources).toEqual([]);
    expect(r.errors[0]).toContain('kind');
  });

  it('lehnt einen unbekannten Zugriff ab und nennt das Feld', () => {
    const r = parseCatalog({ version: 1, sources: [{ ...valid, access: 'open' }] });
    expect(r.catalog.sources).toEqual([]);
    expect(r.errors[0]).toContain('access');
  });

  it('wirft bei falscher Version', () => {
    expect(() => parseCatalog({ version: 2, sources: [] })).toThrow(/version/);
  });

  it('wirft bei fehlender Liste', () => {
    expect(() => parseCatalog({ version: 1 })).toThrow(/sources/);
  });

  it('wirft, wenn der Katalog kein Objekt ist', () => {
    expect(() => parseCatalog('x')).toThrow();
    expect(() => parseCatalog(null)).toThrow();
  });

  it('lehnt Adressen ab, die nicht mit http:// oder https:// beginnen', () => {
    const r = parseCatalog({ version: 1, sources: [{ ...valid, url: 'javascript:alert(1)' }] });
    expect(r.catalog.sources).toEqual([]);
    expect(r.errors[0]).toContain('url');
  });

  it('verwirft einen Takt, der keine positive Zahl ist', () => {
    const r = parseCatalog({ version: 1, sources: [{ ...valid, interval_s: -5 }] });
    expect(r.catalog.sources[0].interval_s).toBeUndefined();
  });
});

describe('loadCatalog', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('lädt und liest den Katalog', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ version: 1, sources: [valid] }))));
    const r = await loadCatalog('/local/catalog.json');
    expect(r.catalog.sources).toHaveLength(1);
  });

  it('wirft mit Adresse und Statuscode, wenn die Antwort nicht in Ordnung ist', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('nein', { status: 404 })));
    await expect(loadCatalog('/local/catalog.json')).rejects.toThrow(/\/local\/catalog\.json.*404/);
  });
});
