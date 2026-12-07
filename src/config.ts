export interface CardConfig {
  catalog_url: string;
  title: string;
  subtitle: string;
  left: string[];
  right: string[];
}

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

export function parseConfig(raw: unknown): CardConfig {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error('traffic-card: Konfiguration fehlt');
  }
  const c = raw as Record<string, unknown>;
  if (typeof c.catalog_url !== 'string' || c.catalog_url.trim() === '') {
    throw new Error('traffic-card: catalog_url fehlt (Adresse der Katalogdatei)');
  }
  return {
    catalog_url: c.catalog_url,
    title: typeof c.title === 'string' ? c.title : 'Lagebild',
    subtitle: typeof c.subtitle === 'string' ? c.subtitle : '',
    left: idList(c.left, 'left'),
    right: idList(c.right, 'right'),
  };
}

/** Maßstab, mit dem die Entwurfsgröße ganz in den Behälter passt. */
export function fitScale(w: number, h: number): number {
  if (!(w > 0) || !(h > 0)) return 1;
  return Math.min(w / DESIGN_WIDTH, h / DESIGN_HEIGHT);
}
