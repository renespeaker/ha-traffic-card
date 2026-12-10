import { DEFAULT_LEFT, DEFAULT_MAPS, DEFAULT_RIGHT, DEFAULT_STOPS, DEFAULT_TOGGLES } from './builtin';
import type { StopConfig } from './departures';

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
}

export interface CardConfig {
  /** Fehlt die Adresse, gilt der mitgelieferte Katalog. */
  catalog_url?: string;
  title: string;
  subtitle: string;
  left: string[];
  right: string[];
  routes: RouteConfig[];
  /** Kennungen eingebetteter Karten für die Mitte. */
  map: string[];
  /** Knöpfe in der Kopfzeile, die andere Kacheln einblenden. */
  toggles: ToggleConfig[];
  /** auto folgt dem Hell-/Dunkelmodus von Home Assistant. */
  theme: 'auto' | 'light' | 'dark';
  /** Infoband mit Meldungen, Rheinpegel, Wetter und Warnungen. */
  info: boolean;
  /** Autobahnen, deren Meldungen gezeigt werden. */
  roads: string[];
  /** Ort für Wetter und Warnungen. */
  location: { lat: number; lon: number };
  /** Haltestellen für das Feld „Abfahrten“, höchstens drei werden gezeigt. */
  stops: StopConfig[];
  /** Amtlicher Regionalschlüssel für NINA-Warnungen (zwölf Stellen), leer schaltet sie ab. */
  nina: string;
  /** Sekunden, nach denen ein über eine Verknüpfungs-Kachel geöffneter Tab von selbst schließt. */
  link_close_s: number;
}

/** Kreisfreie Stadt Bonn. */
const DEFAULT_NINA = '053140000000';

const DEFAULT_ROADS = ['A59', 'A565', 'A562', 'A555'];
/** Bonn-Beuel, auf zwei Stellen gerundet. */
const DEFAULT_LOCATION = { lat: 50.74, lon: 7.13 };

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

function stopList(raw: unknown, builtin: boolean): StopConfig[] {
  if (raw === undefined) return builtin ? DEFAULT_STOPS.map((s) => ({ ...s })) : [];
  const hint = 'traffic-card: stops muss eine Liste von Haltestellen mit name und id oder entity sein';
  if (!Array.isArray(raw)) throw new Error(hint);
  return raw.map((entry) => {
    const s = (typeof entry === 'object' && entry !== null ? entry : {}) as Record<string, unknown>;
    const filled = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
    if (typeof s.name !== 'string' || (!filled(s.id) && !filled(s.entity))) throw new Error(hint);
    return filled(s.entity) ? { name: s.name, entity: s.entity } : { name: s.name, id: s.id as string };
  });
}

function linkCloseOf(raw: unknown): number {
  if (raw === undefined) return 45;
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 5 || raw > 3600) {
    throw new Error('traffic-card: link_close_s muss eine Zahl zwischen 5 und 3600 sein');
  }
  return raw;
}

function ninaOf(raw: unknown): string {
  if (raw === undefined) return DEFAULT_NINA;
  if (raw === false || raw === '') return '';
  if (typeof raw === 'string' && /^\d{12}$/.test(raw)) return raw;
  throw new Error('traffic-card: nina muss ein Regionalschlüssel mit zwölf Ziffern sein oder false');
}

function themeOf(raw: unknown): CardConfig['theme'] {
  if (raw === undefined) return 'auto';
  if (raw === 'auto' || raw === 'light' || raw === 'dark') return raw;
  throw new Error('traffic-card: theme muss auto, light oder dark sein');
}

function roadList(raw: unknown): string[] {
  if (raw === undefined) return [...DEFAULT_ROADS];
  if (!isStringList(raw) || raw.some((r) => !/^[AB]\d{1,3}$/.test(r))) {
    throw new Error('traffic-card: roads muss eine Liste von Autobahnen sein, z. B. [A59, A565]');
  }
  return raw;
}

function locationOf(raw: unknown): { lat: number; lon: number } {
  if (raw === undefined) return { ...DEFAULT_LOCATION };
  const l = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  if (typeof l.lat !== 'number' || typeof l.lon !== 'number' || Math.abs(l.lat) > 90 || Math.abs(l.lon) > 180) {
    throw new Error('traffic-card: location braucht lat und lon als Zahlen');
  }
  return { lat: l.lat, lon: l.lon };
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
    map: mapList(c.map, c.catalog_url === undefined),
    toggles: toggleList(c.toggles, useDefaults),
    theme: themeOf(c.theme),
    info: c.info !== false,
    roads: roadList(c.roads),
    location: locationOf(c.location),
    stops: stopList(c.stops, c.catalog_url === undefined),
    nina: ninaOf(c.nina),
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
