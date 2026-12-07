import { median } from './travel';

/** Eine Zeile der Langzeitstatistik von Home Assistant (stündlicher Mittelwert). */
export interface StatisticRow {
  start: number | string;
  mean?: number | null;
}
export interface UsualComparison {
  diff: number;
  level: 'good' | 'normal' | 'warn' | 'bad';
  label: string;
}

const HOUR_MS = 3_600_000;

/** Übliche Fahrzeit: Median derselben Stunde am selben Wochentag der Vorwochen, mindestens zwei Werte. */
export function usualMinutes(rows: StatisticRow[] | undefined, now: Date): number | null {
  if (!rows) return null;
  const currentHourStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours()).getTime();
  const values: number[] = [];
  for (const row of rows) {
    if (typeof row.mean !== 'number' || !Number.isFinite(row.mean)) continue;
    const startMs = typeof row.start === 'number' ? row.start : Date.parse(row.start);
    if (!Number.isFinite(startMs) || startMs > currentHourStart - HOUR_MS) continue;
    const start = new Date(startMs);
    if (start.getDay() === now.getDay() && start.getHours() === now.getHours()) values.push(row.mean);
  }
  const mid = values.length >= 2 ? median(values) : null;
  return mid === null ? null : Math.round(mid);
}

/** Ordnet die aktuelle Fahrzeit gegenüber der üblichen ein; kleine Abweichungen gelten als üblich. */
export function compareToUsual(minutes: number, usual: number): UsualComparison {
  const diff = minutes - usual;
  const noticeable = Math.max(3, usual * 0.2);
  if (diff >= Math.max(6, usual * 0.5)) return { diff, level: 'bad', label: `+${diff} min` };
  if (diff >= noticeable) return { diff, level: 'warn', label: `+${diff} min` };
  if (diff <= -noticeable) return { diff, level: 'good', label: `−${-diff} min` };
  return { diff, level: 'normal', label: 'wie üblich' };
}
