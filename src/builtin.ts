import raw from '../catalog/catalog.json';
import { parseCatalog, type CatalogResult } from './catalog';

/** Der mitgelieferte Katalog (Bonn/Beuel, Hangelar, Flughafen), fest in die Karte eingebaut. */
export function builtinCatalog(): CatalogResult {
  return parseCatalog(raw);
}

/** Aufteilung, wenn die Konfiguration weder Katalog noch Seiten nennt. */
export const DEFAULT_LEFT = [
  'kennedybruecke-live', 'kennedybruecke-bild', 'nordbruecke', 'brassertufer',
  'bonn-stadtkameras', 'hangelar-vorfeld', 'flughafen-t1c', 'flughafen-t2',
];
export const DEFAULT_RIGHT = ['koeln-08', 'koeln-20', 'koeln-09', 'koeln-10', 'koeln-13', 'koeln-19', 'koeln-07', 'koeln-21'];
/** Karten für die Mitte; Antippen wechselt zur nächsten. */
export const DEFAULT_MAPS = ['verkehr-nrw-bonn', 'verkehr-nrw-koeln-bonn'];
