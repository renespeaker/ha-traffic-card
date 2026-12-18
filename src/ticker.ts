/** Neueste Meldung eines Feeds aus der Feedreader-Integration von Home Assistant (Ereignis-Entität). */
import type { EntityStates } from './travel';

export interface TickerItem {
  entity: string;
  title: string;
  link: string;
  /** Zeitpunkt der Meldung in ms, falls bekannt. */
  at: number | null;
}

/** So lange bleibt eine Meldung sichtbar. */
export const TICKER_DAYS = 3;
const BONN_UEBERBRUECKT = /bonn-?(berbrckt|überbrückt|ueberbrueckt)|xn--bonn-berbrckt/i;

/** Sucht die Ereignis-Entität: genannt, oder von selbst der Feed von „Bonn überbrückt“. */
export function findTicker(states: EntityStates | undefined, entity: string): TickerItem | null {
  if (!states || entity === '') return null;
  let id = entity;
  if (entity === 'auto') {
    id =
      Object.keys(states)
        .filter((k) => k.startsWith('event.'))
        .find((k) => {
          const a = (states[k]?.attributes ?? {}) as Record<string, unknown>;
          return typeof a.link === 'string' && BONN_UEBERBRUECKT.test(a.link);
        }) ?? '';
  }
  const s = id === '' ? undefined : states[id];
  if (!s) return null;
  const a = (s.attributes ?? {}) as Record<string, unknown>;
  const title = typeof a.title === 'string' ? a.title.trim() : '';
  if (title === '') return null;
  const at = Date.parse(String(s.state));
  return { entity: id, title, link: typeof a.link === 'string' ? a.link : '', at: Number.isFinite(at) ? at : null };
}

/** Ist die Meldung noch aktuell genug für die Karte? */
export function tickerFresh(item: TickerItem, now: number): boolean {
  return item.at === null || now - item.at <= TICKER_DAYS * 86_400_000;
}

/** „vor 3 Std.“, „vor 2 Tagen“ */
export function tickerAge(at: number | null, now: number): string {
  if (at === null) return '';
  const min = Math.max(0, Math.round((now - at) / 60_000));
  if (min < 60) return `vor ${min} Min.`;
  const h = Math.round(min / 60);
  if (h < 24) return `vor ${h} Std.`;
  const d = Math.round(h / 24);
  return d === 1 ? 'vor 1 Tag' : `vor ${d} Tagen`;
}
