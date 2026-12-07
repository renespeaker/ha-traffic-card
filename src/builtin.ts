import raw from '../catalog/catalog.json';
import { parseCatalog, type CatalogResult } from './catalog';

/** Der mitgelieferte Katalog (Bonn/Beuel, Hangelar, Flughafen), fest in die Karte eingebaut. */
export function builtinCatalog(): CatalogResult {
  return parseCatalog(raw);
}

/** Aufteilung, wenn die Konfiguration weder Katalog noch Seiten nennt. */
export const DEFAULT_LEFT = ['bonn-45', 'bonn-123', 'bonn-125', 'bonn-156', 'bonn-68', 'bonn-70', 'nordbruecke', 'brassertufer'];
export const DEFAULT_RIGHT = [
  'kennedybruecke-live', 'siebengebirge', 'hangelar-11', 'hangelar-29',
  'hangelar-vorfeld', 'flughafen-t1c', 'flughafen-t2', 'flughafen-cargo',
];
