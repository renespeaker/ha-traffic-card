import type { FetchFn } from './info';

/** Abfahrten aus der offenen Fahrplanauskunft (EFA) des VRR; sie kennt auch die Haltestellen im VRS-Gebiet. */

export interface StopConfig {
  name: string;
  /** Kennung der Haltestelle für den direkten Abruf, z. B. de:05314:65343. */
  id?: string;
  /** Sensor in Home Assistant, dessen Attribut stopEvents die Abfahrten enthält; hat Vorrang vor id. */
  entity?: string;
}
export interface Departure {
  line: string;
  destination: string;
  /** Erwartete Abfahrt (Echtzeit, sonst Fahrplan) in Millisekunden. */
  timeMs: number;
  delayMin: number;
  cancelled: boolean;
}
export interface StopDepartures {
  name: string;
  /** null, wenn die Haltestelle nicht abgefragt werden konnte. */
  items: Departure[] | null;
  /** Hinweis statt „nicht erreichbar“, z. B. wenn der Sensor in Home Assistant fehlt. */
  hint?: string;
}

const EFA_URL = 'https://openservice-test.vrr.de/static03/XML_DM_REQUEST';

function record(raw: unknown): Record<string, unknown> {
  return typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
}
const text = (raw: unknown): string => (typeof raw === 'string' ? raw.trim() : '');

export function parseDepartures(raw: unknown, nowMs: number): Departure[] {
  const events = record(raw).stopEvents;
  if (!Array.isArray(events)) return [];
  const departures: Departure[] = [];
  for (const entry of events) {
    const e = record(entry);
    const transport = record(e.transportation);
    const line = text(transport.number) || text(transport.disassembledName);
    const planned = Date.parse(text(e.departureTimePlanned));
    if (line === '' || !Number.isFinite(planned)) continue;
    const estimated = Date.parse(text(e.departureTimeEstimated));
    const timeMs = Number.isFinite(estimated) ? estimated : planned;
    if (timeMs < nowMs) continue;
    departures.push({
      line,
      destination: text(record(transport.destination).name).replace(/^Bonn\s+/, ''),
      timeMs,
      delayMin: Math.max(0, Math.round((timeMs - planned) / 60_000)),
      cancelled: Array.isArray(e.realtimeStatus) && e.realtimeStatus.includes('CANCELLED'),
    });
  }
  return departures.sort((a, b) => a.timeMs - b.timeMs);
}

/** Fragt jede Haltestelle einzeln ab; ein gescheiterter Abruf leert nur diese Haltestelle. */
export async function loadDepartures(fetchFn: FetchFn, stops: StopConfig[], nowMs: number): Promise<StopDepartures[]> {
  return Promise.all(
    stops.map(async (stop) => {
      if (stop.id === undefined) return { name: stop.name, items: null };
      const url = `${EFA_URL}?outputFormat=rapidJSON&type_dm=stop&name_dm=${encodeURIComponent(stop.id)}&mode=direct&useRealtime=1&limit=8&depType=stopEvents`;
      try {
        const response = await fetchFn(url);
        if (!response.ok) throw new Error(`Status ${response.status}`);
        return { name: stop.name, items: parseDepartures(await response.json(), nowMs) };
      } catch {
        return { name: stop.name, items: null };
      }
    }),
  );
}
