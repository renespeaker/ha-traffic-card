/** Geplante Baustellen und Sperrungen der nächsten Tage (Autobahn GmbH, verkehr.autobahn.de). */
import { distanceKm, type FetchFn } from './info';

export interface Planned {
  road: string;
  title: string;
  detail: string;
  start: number;
  end: number | null;
  lat?: number;
  lon?: number;
}

const DAY_MS = 86_400_000;
/** So weit voraus zeigt die Karte geplante Sperrungen. */
export const PLANNED_DAYS = 7;
const KINDS = ['roadworks', 'closure'] as const;
const TYPES = new Set(['ROADWORKS', 'CLOSURE']);

function record(raw: unknown): Record<string, unknown> {
  return typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
}
const text = (raw: unknown): string => (typeof raw === 'string' ? raw.trim() : '');

/** „Ende: 14.01.27 um 15:00 Uhr“ aus der Beschreibung. */
export function endOf(description: unknown): number | null {
  if (!Array.isArray(description)) return null;
  for (const line of description) {
    const m = /^Ende:\s*(\d{1,2})\.(\d{1,2})\.(\d{2,4})(?:\s*um\s*(\d{1,2}):(\d{2}))?/.exec(text(line));
    if (!m) continue;
    const year = Number(m[3]) < 100 ? 2000 + Number(m[3]) : Number(m[3]);
    return new Date(year, Number(m[2]) - 1, Number(m[1]), Number(m[4] ?? 0), Number(m[5] ?? 0)).getTime();
  }
  return null;
}

/** Künftige Baustellen und Sperrungen der Fahrbahn, die in den nächsten Tagen beginnen. */
export function parsePlanned(raw: unknown, road: string, now: number): Planned[] {
  const out: Planned[] = [];
  for (const list of Object.values(record(raw))) {
    if (!Array.isArray(list)) continue;
    for (const entry of list) {
      const n = record(entry);
      if (n.future !== true || !TYPES.has(text(n.display_type)) || text(n.title) === '') continue;
      const start = Date.parse(text(n.startTimestamp));
      if (!Number.isFinite(start) || start < now || start - now > PLANNED_DAYS * DAY_MS) continue;
      const item: Planned = { road, title: text(n.title), detail: text(n.subtitle), start, end: endOf(n.description) };
      const c = record(n.coordinate);
      const lat = Number(c.lat);
      const lon = Number(c.long);
      if (c.lat !== undefined && Number.isFinite(lat) && Number.isFinite(lon)) {
        item.lat = lat;
        item.lon = lon;
      }
      out.push(item);
    }
  }
  return out;
}

/** Holt je Autobahn Baustellen und Sperrungen; null, wenn keine Abfrage geklappt hat. Früheste zuerst. */
export async function loadPlanned(fetchFn: FetchFn, roads: string[], now: number): Promise<Planned[] | null> {
  const results = await Promise.all(
    KINDS.flatMap((kind) =>
      roads.map(async (road) => {
        try {
          const response = await fetchFn(`https://verkehr.autobahn.de/o/autobahn/${encodeURIComponent(road)}/services/${kind}`);
          return response.ok ? parsePlanned(await response.json(), road, now) : null;
        } catch {
          return null;
        }
      }),
    ),
  );
  if (results.length > 0 && results.every((r) => r === null)) return null;
  const seen = new Set<string>();
  return results
    .flatMap((r) => r ?? [])
    .filter((p) => {
      const key = `${p.title}|${p.detail}|${p.start}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => a.start - b.start);
}

export function nearPlanned(list: Planned[], home: { lat: number; lon: number } | null, radiusKm: number): Planned[] {
  if (!home) return list;
  return list.filter((p) => p.lat === undefined || p.lon === undefined || distanceKm(home.lat, home.lon, p.lat, p.lon) <= radiusKm);
}

const dayFormat = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' });
const timeFormat = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });
const shortDate = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit' });

/** „Mo., 22.12. 06:00 · A565 | Bonn-Lengsdorf - Meckenheim-Nord · bis 14.01.“ */
export function plannedLabel(p: Planned): string {
  const start = new Date(p.start);
  const parts = [`${dayFormat.format(start)} ${timeFormat.format(start)}`, p.title];
  if (p.end !== null) parts.push(`bis ${shortDate.format(new Date(p.end))}`);
  return parts.join(' · ');
}
