/** Meldungen der Autobahn GmbH (offene Schnittstelle verkehr.autobahn.de). */

export interface Notice {
  road: string;
  kind: 'warning' | 'closure';
  title: string;
  detail: string;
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

/** Warnungen: alle laufenden. Sperrungen: nur laufende Sperrungen der Fahrbahn, keine einzelnen Auf- und Abfahrten. */
export function parseAutobahn(raw: unknown, road: string, kind: 'warning' | 'closure'): Notice[] {
  const list = record(raw)[kind];
  if (!Array.isArray(list)) return [];
  const notices: Notice[] = [];
  for (const entry of list) {
    const n = record(entry);
    if (n.future === true || text(n.title) === '') continue;
    if (kind === 'closure' && n.display_type !== 'CLOSURE') continue;
    notices.push({ road, kind, title: text(n.title), detail: text(n.subtitle) });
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
