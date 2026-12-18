import { DEFAULT_LEFT, DEFAULT_MAPS, DEFAULT_RIGHT, DEFAULT_TOGGLES } from './builtin';

export interface ToggleConfig {
  name: string;
  left?: string[];
  right?: string[];
}

export interface RouteConfig {
  name: string;
  via: string;
  /** Fahrzeit-Sensoren in Minuten, z. B. aus Waze Travel Time und HERE. */
  entities: string[];
  /** Gewünschte Ankunftszeit als HH:MM; leer heißt keine Abfahrtsempfehlung. */
  arrive: string;
  /** Ankunftszeit gilt nur montags bis freitags. */
  weekdays?: boolean;
}

export interface CardConfig {
  /** Fehlt die Adresse, gilt der mitgelieferte Katalog. */
  catalog_url?: string;
  title: string;
  subtitle: string;
  left: string[];
  right: string[];
  routes: RouteConfig[];
  /** Selbst gefundene Strecken, die die Karte zeigt, nach Kachelnamen von links nach rechts; leer heißt alle. */
  route_order: string[];
  /** Ankunftszeiten für selbst gefundene Strecken nach Kachelnamen, gelten montags bis freitags. */
  arrive: Record<string, string>;
  /** Kennungen eingebetteter Karten für die Mitte. */
  map: string[];
  /** Namen der Kamerabereiche für ihre Überschrift, z. B. Bonn und Flughafen. */
  left_name: string;
  right_name: string;
  /** Knöpfe in der Überschrift der Kameras, die andere Kacheln einblenden. */
  toggles: ToggleConfig[];
  /** auto folgt dem Hell-/Dunkelmodus von Home Assistant. */
  theme: 'auto' | 'light' | 'dark';
  /** Pegel aus PEGELONLINE (Kurzname, z. B. BONN) für die Kopfkarte; leer heißt keiner. */
  river: string;
  river_name: string;
  /** Ereignis-Entität des Feedreaders, 'auto' sucht „Bonn überbrückt“, '' aus. */
  ticker: string;
  /** Fester Hinweis im Autobahn-Band, '' aus. */
  note: string;
  /** Band mit den Meldungen der Autobahnen. */
  info: boolean;
  /** Autobahnen, deren Meldungen gezeigt werden. */
  roads: string[];
  /** Umkreis um den Standort aus Home Assistant, in dem Meldungen zählen. */
  radius_km: number;
  /** Sekunden, nach denen ein über eine Verknüpfungs-Kachel geöffneter Tab von selbst schließt. */
  link_close_s: number;
}

const DEFAULT_ROADS = ['A59', 'A565', 'A562', 'A555', 'A3', 'A560', 'A61', 'A4'];


export const MAX_ROUTES = 6;

export const DESIGN_WIDTH = 1280;
export const DESIGN_HEIGHT = 1024;
export const TILES_PER_SIDE = 8;

function idList(raw: unknown, field: 'left' | 'right'): string[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.some((v) => typeof v !== 'string')) {
    throw new Error(`traffic-card: ${field} muss eine Liste von Kennungen sein`);
  }
  return raw as string[];
}

function isStringList(raw: unknown): raw is string[] {
  return Array.isArray(raw) && raw.every((v) => typeof v === 'string');
}

function routeList(raw: unknown): RouteConfig[] {
  if (raw === undefined) return [];
  const hint = 'traffic-card: routes muss eine Liste von Strecken mit name und entities sein';
  if (!Array.isArray(raw)) throw new Error(hint);
  return raw.map((entry) => {
    const r = (typeof entry === 'object' && entry !== null ? entry : {}) as Record<string, unknown>;
    if (typeof r.name !== 'string' || !isStringList(r.entities) || r.entities.length === 0) throw new Error(hint);
    if (r.arrive !== undefined && (typeof r.arrive !== 'string' || !/^([01]?\d|2[0-3]):[0-5]\d$/.test(r.arrive))) {
      throw new Error('traffic-card: arrive muss eine Uhrzeit wie 08:00 sein');
    }
    return { name: r.name, via: typeof r.via === 'string' ? r.via : '', entities: r.entities, arrive: r.arrive ?? '' };
  });
}

function routeOrderOf(raw: unknown): string[] {
  if (raw === undefined) return [];
  if (!isStringList(raw)) throw new Error('traffic-card: route_order muss eine Liste von Kachelnamen sein, z. B. [Büro, Sportplatz]');
  return raw;
}

const TIME_RE = /^([01]?\d|2[0-3]):[0-5]\d$/;

function arriveMap(raw: unknown): Record<string, string> {
  if (raw === undefined) return {};
  const hint = 'traffic-card: arrive muss Kachelnamen mit Uhrzeiten nennen, z. B. Büro: "07:55"';
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new Error(hint);
  const out: Record<string, string> = {};
  for (const [name, time] of Object.entries(raw)) {
    if (typeof time !== 'string' || !TIME_RE.test(time.trim())) throw new Error(hint);
    out[name] = time.trim();
  }
  return out;
}

function toggleList(raw: unknown, builtin: boolean): ToggleConfig[] {
  if (raw === undefined) return builtin ? DEFAULT_TOGGLES.map((t) => ({ ...t })) : [];
  const hint = 'traffic-card: toggles muss eine Liste von Umschaltern mit name und left und/oder right sein';
  if (!Array.isArray(raw)) throw new Error(hint);
  return raw.map((entry) => {
    const t = (typeof entry === 'object' && entry !== null ? entry : {}) as Record<string, unknown>;
    const sidesOk = (t.left === undefined || isStringList(t.left)) && (t.right === undefined || isStringList(t.right));
    if (typeof t.name !== 'string' || !sidesOk || (t.left === undefined && t.right === undefined)) throw new Error(hint);
    const toggle: ToggleConfig = { name: t.name };
    if (isStringList(t.left)) toggle.left = t.left;
    if (isStringList(t.right)) toggle.right = t.right;
    return toggle;
  });
}

function linkCloseOf(raw: unknown): number {
  if (raw === undefined) return 45;
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 5 || raw > 3600) {
    throw new Error('traffic-card: link_close_s muss eine Zahl zwischen 5 und 3600 sein');
  }
  return raw;
}

function themeOf(raw: unknown): CardConfig['theme'] {
  if (raw === undefined) return 'auto';
  if (raw === 'auto' || raw === 'light' || raw === 'dark') return raw;
  throw new Error('traffic-card: theme muss auto, light oder dark sein');
}

function riverOf(raw: unknown): string {
  if (raw === undefined) return 'BONN';
  if (raw === false) return '';
  if (typeof raw !== 'string' || !/^[\wÄÖÜäöüß .-]{1,40}$/.test(raw)) throw new Error('traffic-card: river muss ein Pegelname wie BONN sein oder false');
  return raw.trim().toUpperCase();
}

export const DEFAULT_NOTE = 'Nordbrücke für Autos voraussichtlich ab Q2 2028';

function tickerOf(raw: unknown): string {
  if (raw === undefined || raw === true) return 'auto';
  if (raw === false) return '';
  if (typeof raw !== 'string' || !/^(auto|event\.\w+)$/.test(raw.trim())) throw new Error('traffic-card: ticker muss eine Entität wie event.bonn_uberbruckt sein, auto oder false');
  return raw.trim();
}

function noteOf(raw: unknown): string {
  if (raw === undefined) return DEFAULT_NOTE;
  if (raw === false) return '';
  if (typeof raw !== 'string') throw new Error('traffic-card: note muss ein Text sein oder false');
  return raw.trim();
}

function roadList(raw: unknown): string[] {
  if (raw === undefined) return [...DEFAULT_ROADS];
  if (!isStringList(raw) || raw.some((r) => !/^[AB]\d{1,3}$/.test(r))) {
    throw new Error('traffic-card: roads muss eine Liste von Autobahnen sein, z. B. [A59, A565]');
  }
  return raw;
}

function radiusOf(raw: unknown): number {
  if (raw === undefined) return 25;
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 1 || raw > 500) {
    throw new Error('traffic-card: radius_km muss eine Zahl zwischen 1 und 500 sein');
  }
  return raw;
}

function mapList(raw: unknown, builtin: boolean): string[] {
  if (raw === undefined) return builtin ? [...DEFAULT_MAPS] : [];
  if (typeof raw === 'string') return [raw];
  if (!isStringList(raw)) throw new Error('traffic-card: map muss eine Kennung oder eine Liste von Kennungen sein');
  return raw;
}

export function parseConfig(raw: unknown): CardConfig {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error('traffic-card: Konfiguration fehlt');
  }
  const c = raw as Record<string, unknown>;
  if (c.catalog_url !== undefined && (typeof c.catalog_url !== 'string' || c.catalog_url.trim() === '')) {
    throw new Error('traffic-card: catalog_url muss die Adresse einer Katalogdatei sein');
  }
  const useDefaults = c.catalog_url === undefined && c.left === undefined && c.right === undefined;
  return {
    catalog_url: c.catalog_url as string | undefined,
    title: typeof c.title === 'string' ? c.title : 'Lagebild',
    subtitle: typeof c.subtitle === 'string' ? c.subtitle : '',
    left: useDefaults ? [...DEFAULT_LEFT] : idList(c.left, 'left'),
    right: useDefaults ? [...DEFAULT_RIGHT] : idList(c.right, 'right'),
    routes: routeList(c.routes),
    route_order: routeOrderOf(c.route_order),
    arrive: arriveMap(c.arrive),
    map: mapList(c.map, c.catalog_url === undefined),
    toggles: toggleList(c.toggles, useDefaults),
    left_name: typeof c.left_name === 'string' ? c.left_name : useDefaults ? 'Bonn' : '',
    right_name: typeof c.right_name === 'string' ? c.right_name : useDefaults ? 'Flughafen' : '',
    theme: themeOf(c.theme),
    info: c.info !== false,
    river: riverOf(c.river),
    river_name: typeof c.river_name === 'string' ? c.river_name : 'Rhein · Bonn',
    ticker: tickerOf(c.ticker),
    note: noteOf(c.note),
    roads: roadList(c.roads),
    radius_km: radiusOf(c.radius_km),
    link_close_s: linkCloseOf(c.link_close_s),
  };
}

/** Aufteilung einer Seite: wenige Kacheln groß in einer Spalte, mehr als vier in zwei Spalten. */
export function sideGrid(count: number): { cols: number; rows: number } {
  if (count <= 4) return { cols: 1, rows: Math.max(count, 3) };
  return { cols: 2, rows: count <= 6 ? 3 : 4 };
}

/** Maßstab, mit dem die Entwurfsgröße ganz in den Behälter passt. */
export function fitScale(w: number, h: number): number {
  if (!(w > 0) || !(h > 0)) return 1;
  return Math.min(w / DESIGN_WIDTH, h / DESIGN_HEIGHT);
}
