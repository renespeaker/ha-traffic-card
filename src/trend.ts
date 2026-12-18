import { median } from './travel';

/** Ein Messwert eines Fahrzeit-Sensors: Zeitpunkt in ms und Minuten. */
export interface Sample {
  t: number;
  v: number;
}
export type Trend = 'up' | 'down' | 'flat';

const MIN = 60_000;
/** Verglichen wird mit dem Wert von vor einer Viertelstunde. */
export const TREND_BACK_MS = 15 * MIN;
/** So lange bleiben Messwerte im Speicher. */
export const KEEP_MS = 45 * MIN;
const TREND_STEP = 2;

/** Wert des Sensors zum Zeitpunkt at: die letzte Messung davor, höchstens eine halbe Stunde alt. */
export function valueAt(samples: Sample[] | undefined, at: number): number | null {
  let best: Sample | null = null;
  for (const s of samples ?? []) {
    if (s.t <= at && at - s.t <= 30 * MIN && (best === null || s.t > best.t)) best = s;
  }
  return best ? best.v : null;
}

/** Richtung der Fahrzeit gegenüber vor 15 Minuten; ab 2 Minuten Unterschied steigt oder fällt sie. */
export function trendOf(series: (Sample[] | undefined)[], current: number | null, now: number): Trend | null {
  if (current === null) return null;
  const before = median(series.map((s) => valueAt(s, now - TREND_BACK_MS)).filter((v): v is number => v !== null));
  if (before === null) return null;
  const diff = current - before;
  return diff >= TREND_STEP ? 'up' : diff <= -TREND_STEP ? 'down' : 'flat';
}

/** Messwerte aus history/history_during_period (minimal_response: s = Zustand, lu = Sekunden). */
export function parseHistory(raw: unknown, ids: string[]): Map<string, Sample[]> {
  const out = new Map<string, Sample[]>();
  const data = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  for (const id of ids) {
    const rows = data[id];
    if (!Array.isArray(rows)) continue;
    const samples: Sample[] = [];
    for (const row of rows) {
      const r = (typeof row === 'object' && row !== null ? row : {}) as Record<string, unknown>;
      const v = Number(r.s ?? r.state);
      const t = typeof r.lu === 'number' ? r.lu * 1000 : Date.parse(String(r.last_updated ?? r.last_changed ?? ''));
      if (Number.isFinite(v) && v >= 0 && Number.isFinite(t)) samples.push({ t, v });
    }
    out.set(id, samples);
  }
  return out;
}

/** Fügt einen Messwert an, wenn er neu ist, und wirft zu alte weg. */
export function addSample(samples: Sample[], sample: Sample, now: number): Sample[] {
  const last = samples[samples.length - 1];
  const next = last && last.t === sample.t ? samples : [...samples, sample];
  return next.filter((s) => now - s.t <= KEEP_MS || s === next[next.length - 1]);
}

/** Autobahnen und Bundesstraßen, die im Weg einer Strecke vorkommen, z. B. „A59 · A565“ → [A59, A565]. */
export function routeRoads(via: string): string[] {
  return [...new Set([...via.matchAll(/\b([AB])\s?(\d{1,3})\b/g)].map((m) => `${m[1]}${m[2]}`))];
}

/** Hinweis auf eine bessere Abfahrt in der nächsten Stunde: wenn es dann üblicherweise mindestens 3 Minuten schneller geht. */
export function laterHint(current: number | null, usualNextHour: number | null, now: Date): string | null {
  if (current === null || usualNextHour === null || current - usualNextHour < 3) return null;
  return `ab ${String((now.getHours() + 1) % 24).padStart(2, '0')}:00 meist ${usualNextHour} min`;
}
