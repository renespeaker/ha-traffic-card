/** Offene Datenquellen für das Infoband: PEGELONLINE (WSV), DWD über Bright Sky, Autobahn GmbH. */

export interface Pegel {
  cm: number;
  /** low, normal, high oder unknown, bezogen auf mittleres Niedrig- und Hochwasser. */
  state: string;
  time: string;
}
export interface Weather {
  temperature: number;
  label: string;
  wind_kmh: number;
  visibility_m: number | null;
}
export interface Alert {
  event: string;
  headline: string;
  severity: string;
  expires: string;
  /** Herausgeber bei NINA-Meldungen, z. B. MOWAS. */
  source?: string;
}
export interface Notice {
  road: string;
  kind: 'warning' | 'closure';
  title: string;
  detail: string;
}
/** Ein Feld ist null, wenn seine Quelle nicht erreichbar war. */
export interface InfoData {
  pegel: Pegel | null;
  weather: Weather | null;
  alerts: Alert[] | null;
  /** Warnmeldungen des Bundes (NINA) für das Gebiet. */
  nina: Alert[] | null;
  notices: Notice[] | null;
}
export interface InfoOptions {
  lat: number;
  lon: number;
  roads: string[];
  /** Amtlicher Regionalschlüssel für NINA, zwölf Stellen; ohne Angabe wird NINA nicht abgefragt. */
  ars?: string;
}
export interface FetchResponse {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}
export type FetchFn = (url: string) => Promise<FetchResponse>;

export const INFO_ATTRIBUTION = 'Autobahn GmbH · PEGELONLINE (WSV) · DWD über Bright Sky · NINA (BBK) · Fahrplanauskunft VRR';

const PEGEL_URL = 'https://www.pegelonline.wsv.de/webservices/rest-api/v2/stations/BONN/W.json?includeCurrentMeasurement=true';
const SEVERITY = ['minor', 'moderate', 'severe', 'extreme'];

function record(raw: unknown): Record<string, unknown> {
  return typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
}
const text = (raw: unknown): string => (typeof raw === 'string' ? raw.trim() : '');
const num = (raw: unknown): number | null => (typeof raw === 'number' && Number.isFinite(raw) ? raw : null);

export function parsePegel(raw: unknown): Pegel | null {
  const m = record(record(raw).currentMeasurement);
  const cm = num(m.value);
  if (cm === null) return null;
  return { cm: Math.round(cm), state: text(m.stateMnwMhw) || 'unknown', time: text(m.timestamp) };
}

export function conditionLabel(condition: string, icon: string): string {
  const byCondition: Record<string, string> = {
    rain: 'Regen', snow: 'Schnee', sleet: 'Schneeregen', hail: 'Hagel', fog: 'Nebel', thunderstorm: 'Gewitter',
  };
  if (byCondition[condition]) return byCondition[condition];
  if (icon.startsWith('clear')) return 'klar';
  if (icon.startsWith('partly-cloudy')) return 'wolkig';
  if (icon === 'cloudy') return 'bewölkt';
  if (icon === 'wind') return 'windig';
  return condition === 'dry' ? 'trocken' : condition;
}

export function parseWeather(raw: unknown): Weather | null {
  const w = record(record(raw).weather);
  const temperature = num(w.temperature);
  if (temperature === null) return null;
  return {
    temperature,
    label: conditionLabel(text(w.condition), text(w.icon)),
    wind_kmh: Math.round(num(w.wind_speed_10) ?? 0),
    visibility_m: num(w.visibility),
  };
}

export function parseAlerts(raw: unknown): Alert[] {
  const list = record(raw).alerts;
  if (!Array.isArray(list)) return [];
  return list
    .map((entry) => {
      const a = record(entry);
      return { event: text(a.event_de), headline: text(a.headline_de), severity: text(a.severity), expires: text(a.expires) };
    })
    .filter((a) => a.event !== '')
    .sort((a, b) => SEVERITY.indexOf(b.severity) - SEVERITY.indexOf(a.severity));
}

export function parseNina(raw: unknown): Alert[] {
  if (!Array.isArray(raw)) return [];
  const alerts: Alert[] = [];
  for (const entry of raw) {
    const item = record(entry);
    const data = record(record(item.payload).data);
    const headline = text(data.headline);
    const title = text(record(item.i18nTitle).de) || headline;
    if (title === '') continue;
    alerts.push({ event: title, headline: headline || title, severity: text(data.severity).toLowerCase(), expires: '', source: text(data.provider) });
  }
  return alerts.sort((a, b) => SEVERITY.indexOf(b.severity) - SEVERITY.indexOf(a.severity));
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
    notices.push({ road, kind, title: text(n.title), detail: text(n.subtitle) });
  }
  return notices;
}

async function getJson(fetchFn: FetchFn, url: string): Promise<unknown> {
  const response = await fetchFn(url);
  if (!response.ok) throw new Error(`Status ${response.status}`);
  return response.json();
}

async function orNull<T>(work: Promise<T>): Promise<T | null> {
  try {
    return await work;
  } catch {
    return null;
  }
}

async function loadNotices(fetchFn: FetchFn, roads: string[]): Promise<Notice[] | null> {
  const kinds = ['warning', 'closure'] as const;
  const jobs = kinds.flatMap((kind) =>
    roads.map((road) =>
      orNull(getJson(fetchFn, `https://verkehr.autobahn.de/o/autobahn/${encodeURIComponent(road)}/services/${kind}`).then((raw) => parseAutobahn(raw, road, kind))),
    ),
  );
  const results = await Promise.all(jobs);
  if (results.length > 0 && results.every((r) => r === null)) return null;
  const seen = new Set<string>();
  return results.flatMap((r) => r ?? []).filter((n) => {
    const key = `${n.kind}|${n.title}|${n.detail}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Holt alle Felder unabhängig voneinander; eine ausgefallene Quelle leert nur ihr eigenes Feld. */
export async function loadInfo(fetchFn: FetchFn, options: InfoOptions): Promise<InfoData> {
  const place = `lat=${options.lat}&lon=${options.lon}`;
  const ninaJob = options.ars
    ? orNull(getJson(fetchFn, `https://warnung.bund.de/api31/dashboard/${encodeURIComponent(options.ars)}.json`).then(parseNina))
    : Promise.resolve<Alert[] | null>([]);
  const [pegel, weather, alerts, notices, nina] = await Promise.all([
    orNull(getJson(fetchFn, PEGEL_URL).then(parsePegel)),
    orNull(getJson(fetchFn, `https://api.brightsky.dev/current_weather?${place}`).then(parseWeather)),
    orNull(getJson(fetchFn, `https://api.brightsky.dev/alerts?${place}`).then(parseAlerts)),
    loadNotices(fetchFn, options.roads),
    ninaJob,
  ]);
  return { pegel, weather, alerts, nina, notices };
}
