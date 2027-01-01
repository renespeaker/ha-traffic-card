export type SourceKind = 'image' | 'embed' | 'hls' | 'link';
export type SourceAccess = 'direct' | 'embed_only' | 'blocked';

export interface Source {
  id: string;
  name: string;
  group: string;
  kind: SourceKind;
  url: string;
  access: SourceAccess;
  interval_s?: number;
  lat?: number;
  lon?: number;
  heading?: number;
  operator?: string;
  license?: string;
  attribution?: string;
  notes?: string;
  /** Eingebettete Seite, die bedient werden muss (z. B. ein Player mit Startknopf): Antippen geht an die Seite. */
  interactive?: boolean;
  /** Kennung einer Live-Quelle, die beim Antippen (vergrößert) statt dieser Kachel läuft. */
  live?: string;
  /** Seite des Betreibers mit dem Livevideo: vergrößert zeigt die Kachel einen Knopf, der sie in einem neuen Tab öffnet. */
  page?: string;
}

export interface Catalog {
  version: 1;
  sources: Source[];
}

export interface CatalogResult {
  catalog: Catalog;
  errors: string[];
}

const KINDS: readonly string[] = ['image', 'embed', 'hls', 'link'];
const ACCESS: readonly string[] = ['direct', 'embed_only', 'blocked'];
const REQUIRED_TEXT = ['id', 'name', 'group', 'kind', 'url', 'access'] as const;
const OPTIONAL_TEXT = ['operator', 'license', 'attribution', 'notes', 'live'] as const;
const OPTIONAL_NUMBER = ['lat', 'lon', 'heading'] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function label(entry: Record<string, unknown>, index: number): string {
  return typeof entry.id === 'string' && entry.id !== '' ? `„${entry.id}“` : `Nr. ${index + 1}`;
}

/** Prüft einen Eintrag. Gibt die Quelle zurück oder den Grund, warum er übersprungen wird. */
function parseSource(entry: unknown, index: number): Source | string {
  if (!isRecord(entry)) return `Eintrag Nr. ${index + 1}: kein Objekt`;
  const who = `Eintrag ${label(entry, index)}`;

  for (const field of REQUIRED_TEXT) {
    const value = entry[field];
    if (typeof value !== 'string' || value.trim() === '') return `${who}: Feld ${field} fehlt`;
  }
  if (!KINDS.includes(entry.kind as string)) return `${who}: Feld kind hat den unbekannten Wert „${String(entry.kind)}“`;
  if (!ACCESS.includes(entry.access as string)) return `${who}: Feld access hat den unbekannten Wert „${String(entry.access)}“`;
  if (!/^https?:\/\//i.test(entry.url as string)) return `${who}: Feld url beginnt nicht mit http:// oder https://`;

  const source: Source = {
    id: entry.id as string,
    name: entry.name as string,
    group: entry.group as string,
    kind: entry.kind as SourceKind,
    url: entry.url as string,
    access: entry.access as SourceAccess,
  };
  if (typeof entry.interval_s === 'number' && Number.isFinite(entry.interval_s) && entry.interval_s > 0) {
    source.interval_s = entry.interval_s;
  }
  for (const field of OPTIONAL_NUMBER) {
    const value = entry[field];
    if (typeof value === 'number' && Number.isFinite(value)) source[field] = value;
  }
  for (const field of OPTIONAL_TEXT) {
    const value = entry[field];
    if (typeof value === 'string' && value.trim() !== '') source[field] = value;
  }
  if (typeof entry.page === 'string' && /^https?:\/\//i.test(entry.page)) source.page = entry.page;
  if (entry.interactive === true) source.interactive = true;
  return source;
}

/**
 * Liest einen Katalog. Fehlerhafte Einträge werden übersprungen und in `errors` genannt.
 * Wirft nur, wenn der Katalog als Ganzes unbrauchbar ist.
 */
export function parseCatalog(raw: unknown): CatalogResult {
  if (!isRecord(raw)) throw new Error('Katalog ist kein Objekt');
  if (raw.version !== 1) throw new Error(`Katalog: Feld version muss 1 sein, ist ${JSON.stringify(raw.version)}`);
  if (!Array.isArray(raw.sources)) throw new Error('Katalog: Feld sources fehlt oder ist keine Liste');

  const sources: Source[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  raw.sources.forEach((entry, index) => {
    const result = parseSource(entry, index);
    if (typeof result === 'string') {
      errors.push(result);
    } else if (seen.has(result.id)) {
      errors.push(`Eintrag „${result.id}“: Kennung doppelt, zweiter Eintrag übersprungen`);
    } else {
      seen.add(result.id);
      sources.push(result);
    }
  });
  return { catalog: { version: 1, sources }, errors };
}

/** Lädt den Katalog von der Adresse. Wirft mit Adresse und Grund, wenn das nicht gelingt. */
export async function loadCatalog(url: string): Promise<CatalogResult> {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) throw new Error(`${url}: Status ${response.status}`);
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new Error(`${url}: kein gültiges JSON`);
  }
  return parseCatalog(data);
}
