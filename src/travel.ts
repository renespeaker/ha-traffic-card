export interface EntityState {
  state: string;
  attributes?: Record<string, unknown>;
  last_reported?: string;
}
export type EntityStates = Record<string, EntityState | undefined>;

export interface RouteSummary {
  /** Median der Fahrzeit in ganzen Minuten, null ohne brauchbare Quelle. */
  minutes: number | null;
  min: number | null;
  max: number | null;
  /** Anzahl der Quellen, die in den Median eingegangen sind. */
  count: number;
}

const MAX_AGE_MS = 20 * 60_000;

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Fasst die Fahrzeit-Sensoren einer Strecke zusammen. Der Median dämpft einen einzelnen Ausreißer. */
export function summarizeRoute(states: EntityStates | undefined, entities: string[], nowMs: number): RouteSummary {
  const values: number[] = [];
  for (const id of entities) {
    const entity = states?.[id];
    if (!entity || entity.state.trim() === '') continue;
    const value = Number(entity.state);
    if (!Number.isFinite(value) || value < 0) continue;
    const reported = entity.last_reported === undefined ? NaN : Date.parse(entity.last_reported);
    if (Number.isFinite(reported) && nowMs - reported > MAX_AGE_MS) continue;
    values.push(value);
  }
  const mid = median(values);
  if (mid === null) return { minutes: null, min: null, max: null, count: 0 };
  return { minutes: Math.round(mid), min: Math.round(Math.min(...values)), max: Math.round(Math.max(...values)), count: values.length };
}

export interface DiscoveredRoute {
  name: string;
  via: string;
  entities: string[];
  arrive: string;
  /** Ankunftszeit gilt nur montags bis freitags. */
  weekdays?: boolean;
}

const SHORT_NAMES: Record<string, string> = { 'bn hbf': 'Bonn Hauptbahnhof', 'bonn hbf': 'Bonn Hauptbahnhof' };

/**
 * Macht aus dem Namen, den Home Assistant einem Waze-Sensor gibt (z. B. „Waze Home BN Hbf Home BN Hbf“),
 * einen kurzen Kachelnamen („Bonn Hauptbahnhof“): ohne „Waze“, „Home“ und „Travel Time“, doppelte Hälfte nur einmal.
 */
export function shortRouteName(name: string): string {
  let words = name
    .replace(/\btravel time\b/gi, ' ')
    .split(/\s+/)
    .filter((w) => w !== '' && !/^(waze|home)$/i.test(w));
  const half = words.length / 2;
  if (words.length > 1 && words.length % 2 === 0 && words.slice(0, half).join(' ').toLowerCase() === words.slice(half).join(' ').toLowerCase()) {
    words = words.slice(0, half);
  }
  const short = words.join(' ');
  if (short === '') return name.trim();
  return SHORT_NAMES[short.toLowerCase()] ?? short;
}

/**
 * Findet die Fahrzeit-Sensoren der Integration „Waze Travel Time“ in Home Assistant.
 * Ist order gesetzt, zeigt die Karte nur diese Strecken, in dieser Reihenfolge (Kachelname, Groß-/Kleinschreibung egal);
 * sonst alle, nach Namen sortiert.
 */
export function discoverRoutes(states: EntityStates | undefined, order: string[] = []): DiscoveredRoute[] {
  const routes: (DiscoveredRoute & { key: string })[] = [];
  for (const [id, entity] of Object.entries(states ?? {})) {
    const attributes = entity?.attributes ?? {};
    // Ist Waze gerade nicht erreichbar, fehlt der Hinweis „Powered by Waze“; dann am Namen des Sensors erkennen.
    const byAttribution = typeof attributes.attribution === 'string' && /waze/i.test(attributes.attribution);
    if (!id.startsWith('sensor.') || !(byAttribution || /waze/i.test(id))) continue;
    const name = typeof attributes.friendly_name === 'string' && attributes.friendly_name.trim() !== '' ? attributes.friendly_name.trim() : id;
    routes.push({ key: name, name: shortRouteName(name), via: typeof attributes.route === 'string' ? attributes.route : '', entities: [id], arrive: '' });
  }
  const wanted = order.map((n) => n.trim().toLowerCase());
  const rank = (r: DiscoveredRoute) => {
    const i = wanted.indexOf(r.name.toLowerCase());
    return i === -1 ? wanted.length : i;
  };
  // Sonst nach dem Namen aus Home Assistant, damit die Reihenfolge beim Kürzen gleich bleibt.
  return routes
    .filter((r) => wanted.length === 0 || wanted.includes(r.name.toLowerCase()))
    .sort((a, b) => rank(a) - rank(b) || a.key.localeCompare(b.key, 'de'))
    .map(({ key: _key, ...route }) => route);
}
