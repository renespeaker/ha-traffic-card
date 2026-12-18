/** Wasserstand eines Pegels aus PEGELONLINE (Wasserstraßen- und Schifffahrtsverwaltung des Bundes). */
import type { FetchFn } from './info';

export interface River {
  /** Wasserstand in Zentimetern. */
  cm: number;
  trend: 'up' | 'down' | 'flat' | null;
  /** normal, low oder high gegenüber mittlerem Niedrig- und Hochwasser. */
  state: string;
}

const BASE = 'https://www.pegelonline.wsv.de/webservices/rest-api/v2/stations';
/** Ab so viel Änderung in drei Stunden steigt oder fällt der Pegel. */
const TREND_CM = 5;

export function riverTrend(series: unknown): River['trend'] {
  if (!Array.isArray(series) || series.length < 2) return null;
  const values = series.map((m) => Number((m as { value?: unknown })?.value)).filter((v) => Number.isFinite(v));
  if (values.length < 2) return null;
  const diff = values[values.length - 1] - values[0];
  return diff >= TREND_CM ? 'up' : diff <= -TREND_CM ? 'down' : 'flat';
}

export async function loadRiver(fetchFn: FetchFn, station: string): Promise<River | null> {
  const base = `${BASE}/${encodeURIComponent(station)}/W`;
  try {
    const [current, series] = await Promise.all([fetchFn(`${base}/currentmeasurement.json`), fetchFn(`${base}/measurements.json?start=PT3H`)]);
    if (!current.ok) return null;
    const c = (await current.json()) as { value?: unknown; stateMnwMhw?: unknown } | null;
    const cm = Number(c?.value);
    if (!Number.isFinite(cm)) return null;
    const trend = series.ok ? riverTrend(await series.json()) : null;
    return { cm, trend, state: typeof c?.stateMnwMhw === 'string' ? c.stateMnwMhw : 'unknown' };
  } catch {
    return null;
  }
}

/** 267 cm → „2,67 m“ */
export function riverLabel(cm: number): string {
  return `${(cm / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m`;
}
