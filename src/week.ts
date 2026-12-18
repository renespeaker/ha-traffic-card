/** Wochenübersicht „Wann ist es frei?“ aus der Langzeitstatistik von Home Assistant. */
import { median } from './travel';
import type { StatisticRow } from './usual';

/** Gezeigte Stunden: 5 bis 21 Uhr. */
export const WEEK_HOURS = Array.from({ length: 17 }, (_, i) => i + 5);
/** Montag zuerst. */
export const WEEK_DAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

export interface WeekGrid {
  /** [Wochentag Mo..So][Stunde aus WEEK_HOURS], Minuten oder null. */
  cells: (number | null)[][];
  min: number;
  max: number;
  /** Ruhigste Stunde Mo–Fr zwischen 6 und 20 Uhr. */
  best: { day: number; hour: number; minutes: number } | null;
  /** Zäheste Stunde der Woche. */
  worst: { day: number; hour: number; minutes: number } | null;
}

/** Median je Wochentag und Stunde über alle Sensoren einer Strecke. Null, wenn es zu wenig Werte gibt. */
export function weekGrid(series: (StatisticRow[] | undefined)[]): WeekGrid | null {
  const buckets = WEEK_DAYS.map(() => WEEK_HOURS.map(() => [] as number[]));
  for (const rows of series) {
    for (const row of rows ?? []) {
      if (typeof row.mean !== 'number' || !Number.isFinite(row.mean)) continue;
      const ms = typeof row.start === 'number' ? row.start : Date.parse(row.start);
      if (!Number.isFinite(ms)) continue;
      const d = new Date(ms);
      const h = WEEK_HOURS.indexOf(d.getHours());
      if (h >= 0) buckets[(d.getDay() + 6) % 7][h].push(row.mean);
    }
  }
  const cells = buckets.map((day) => day.map((v) => (v.length > 0 ? Math.round(median(v) as number) : null)));
  const all = cells.flatMap((day, di) => day.map((m, hi) => ({ day: di, hour: WEEK_HOURS[hi], minutes: m })));
  const known = all.filter((c): c is { day: number; hour: number; minutes: number } => c.minutes !== null);
  if (known.length < 12) return null;
  const min = Math.min(...known.map((c) => c.minutes));
  const max = Math.max(...known.map((c) => c.minutes));
  const work = known.filter((c) => c.day < 5 && c.hour >= 6 && c.hour <= 20);
  const best = work.reduce<WeekGrid['best']>((a, c) => (a === null || c.minutes < a.minutes ? c : a), null);
  const worst = known.reduce<WeekGrid['worst']>((a, c) => (a === null || c.minutes > a.minutes ? c : a), null);
  return { cells, min, max, best, worst };
}

/** 0 (frei) bis 1 (am zähesten) für die Einfärbung. */
export function weekShade(minutes: number, grid: WeekGrid): number {
  return grid.max > grid.min ? (minutes - grid.min) / (grid.max - grid.min) : 0;
}
