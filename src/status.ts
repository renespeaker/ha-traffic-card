import type { Alert, Notice } from './info';
import type { UsualComparison } from './usual';

export interface RouteStatus {
  name: string;
  level: UsualComparison['level'];
  label: string;
}
export interface StatusInput {
  routes: RouteStatus[];
  notices: Notice[];
  alerts: Alert[];
}
export interface OverallStatus {
  level: 'ok' | 'warn' | 'bad';
  label: string;
  /** Die Auslöser, das Schwerste zuerst. */
  reasons: string[];
}
export interface LeaveBy {
  /** Späteste Abfahrt als HH:MM. */
  time: string;
  state: 'later' | 'soon' | 'late';
}

const LABELS = { ok: 'Lage ruhig', warn: 'Lage angespannt', bad: 'Lage kritisch' } as const;
const SOON_MIN = 10;

/**
 * Gesamtlage aus Fahrzeiten, Autobahnwarnungen und amtlichen Warnungen.
 * Dauerhafte Sperrungen und leichte Warnungen zählen nicht, sonst stünde die Lage ständig auf Gelb.
 */
export function overallStatus(input: StatusInput): OverallStatus {
  const bad = [
    ...input.routes.filter((r) => r.level === 'bad').map((r) => `${r.name} ${r.label}`),
    ...input.alerts.filter((a) => a.severity === 'severe' || a.severity === 'extreme').map((a) => a.event),
  ];
  const warn = [
    ...input.routes.filter((r) => r.level === 'warn').map((r) => `${r.name} ${r.label}`),
    ...input.notices.filter((n) => n.kind === 'warning').map((n) => n.title),
    ...input.alerts.filter((a) => a.severity === 'moderate').map((a) => a.event),
  ];
  const level = bad.length > 0 ? 'bad' : warn.length > 0 ? 'warn' : 'ok';
  return { level, label: LABELS[level], reasons: [...bad, ...warn] };
}

/** Späteste Abfahrt, um zur Ankunftszeit (HH:MM, heute) da zu sein; null nach der Ankunftszeit oder bei unlesbarer Zeit. */
export function leaveBy(arrive: string, minutes: number, now: Date): LeaveBy | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(arrive.trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  const arrival = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute);
  if (arrival.getTime() < now.getTime()) return null;
  const leave = new Date(arrival.getTime() - minutes * 60_000);
  const untilMin = (leave.getTime() - now.getTime()) / 60_000;
  const pad = (n: number) => String(n).padStart(2, '0');
  return { time: `${pad(leave.getHours())}:${pad(leave.getMinutes())}`, state: untilMin < 0 ? 'late' : untilMin <= SOON_MIN ? 'soon' : 'later' };
}
