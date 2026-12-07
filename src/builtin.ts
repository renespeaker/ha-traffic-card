import raw from '../catalog/catalog.json';
import { parseCatalog, type CatalogResult } from './catalog';

/** Der mitgelieferte Katalog (Bonn/Beuel, Hangelar, Flughafen), fest in die Karte eingebaut. */
export function builtinCatalog(): CatalogResult {
  return parseCatalog(raw);
}

/** Aufteilung, wenn die Konfiguration weder Katalog noch Seiten nennt. */
export const DEFAULT_LEFT = ['kennedybruecke-live', 'kennedybruecke-bild', 'nordbruecke', 'brassertufer'];
export const DEFAULT_RIGHT = ['hangelar-11', 'hangelar-29', 'hangelar-vorfeld', 'flughafen-t1c', 'flughafen-t2', 'flughafen-cargo'];
