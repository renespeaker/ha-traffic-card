/** Meldungen der Autobahn GmbH (offene Schnittstelle verkehr.autobahn.de). */

export interface Notice {
  road: string;
  kind: 'warning' | 'closure';
  title: string;
  detail: string;
  /** Lage der Meldung, wenn die Schnittstelle sie nennt. */
  lat?: number;
  lon?: number;
  /** Stau oder zähfließender Verkehr laut Schnittstelle. */
  jam?: 'stau' | 'zaeh';
}
export interface FetchResponse {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}
export type FetchFn = (url: string) => Promise<FetchResponse>;

export const INFO_ATTRIBUTION = 'Autobahn GmbH';

function record(raw: unknown): Record<string, unknown> {
  return typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
}
const text = (raw: unknown): string => (typeof raw === 'string' ? raw.trim() : '');

function jamOf(n: Record<string, unknown>): Notice['jam'] {
  const type = text(n.abnormalTrafficType);
  if (type === 'QUEUING_TRAFFIC' || type === 'STATIONARY_TRAFFIC') return 'stau';
  if (type === 'SLOW_TRAFFIC') return 'zaeh';
  return /\bstau\b/i.test(`${text(n.title)} ${text(n.subtitle)}`) ? 'stau' : undefined;
}

/** Abstand zweier Punkte in Kilometern (Haversine). */
export function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Nur Meldungen im Umkreis; Meldungen ohne Lage bleiben drin. */
export function nearNotices(notices: Notice[], home: { lat: number; lon: number } | null, radiusKm: number): Notice[] {
  if (!home) return notices;
  return notices.filter((n) => n.lat === undefined || n.lon === undefined || distanceKm(home.lat, home.lon, n.lat, n.lon) <= radiusKm);
}

export type RoadLevel = 'frei' | 'meldung' | 'zaeh' | 'stau' | 'gesperrt';
export interface RoadState {
  road: string;
  level: RoadLevel;
  label: string;
}
const ROAD_LABELS: Record<RoadLevel, string> = { frei: 'frei', meldung: 'Meldung', zaeh: 'zähfließend', stau: 'Stau', gesperrt: 'gesperrt' };
const RANK: RoadLevel[] = ['frei', 'meldung', 'zaeh', 'stau', 'gesperrt'];

/** Lage je Autobahn aus den (schon auf den Umkreis gefilterten) Meldungen, die schwerste zählt. */
export function roadStates(roads: string[], notices: Notice[]): RoadState[] {
  return roads.map((road) => {
    let level: RoadLevel = 'frei';
    for (const n of notices) {
      if (n.road !== road) continue;
      const own: RoadLevel = n.kind === 'closure' ? 'gesperrt' : n.jam ?? 'meldung';
      if (RANK.indexOf(own) > RANK.indexOf(level)) level = own;
    }
    return { road, level, label: ROAD_LABELS[level] };
  });
}

/** Warnungen: alle laufenden. Sperrungen: nur laufende Sperrungen der Fahrbahn, keine einzelnen Auf- und Abfahrten. */
export function parseAutobahn(raw: unknown, road: string, kind: 'warning' | 'closure'): Notice[] {
  const list = record(raw)[kind];
  if (!Array.isArray(list)) return [];
  const notices: Notice[] = [];
  for (const entry of list) {
    const n = record(entry);
    if (n.future === true || text(n.title) === '') continue;
    if (kind === 'closure' && n.display_type !== 'CLOSURE') continue;
    const notice: Notice = { road, kind, title: text(n.title), detail: text(n.subtitle) };
    const c = record(n.coordinate);
    const lat = Number(c.lat);
    const lon = Number(c.long);
    if (typeof c.lat !== 'undefined' && Number.isFinite(lat) && Number.isFinite(lon)) {
      notice.lat = lat;
      notice.lon = lon;
    }
    const jam = jamOf(n);
    if (jam) notice.jam = jam;
    notices.push(notice);
  }
  return notices;
}

async function fetchNotices(fetchFn: FetchFn, road: string, kind: 'warning' | 'closure'): Promise<Notice[] | null> {
  try {
    const response = await fetchFn(`https://verkehr.autobahn.de/o/autobahn/${encodeURIComponent(road)}/services/${kind}`);
    if (!response.ok) return null;
    return parseAutobahn(await response.json(), road, kind);
  } catch {
    return null;
  }
}

/**
 * Holt je Autobahn Warnungen und Sperrungen, Warnungen zuerst, gleiche Meldungen nur einmal.
 * Gibt null zurück, wenn keine einzige Abfrage geklappt hat.
 */
export async function loadNotices(fetchFn: FetchFn, roads: string[]): Promise<Notice[] | null> {
  const kinds = ['warning', 'closure'] as const;
  const results = await Promise.all(kinds.flatMap((kind) => roads.map((road) => fetchNotices(fetchFn, road, kind))));
  if (results.length > 0 && results.every((r) => r === null)) return null;
  const seen = new Set<string>();
  return results.flatMap((r) => r ?? []).filter((n) => {
    const key = `${n.kind}|${n.title}|${n.detail}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
