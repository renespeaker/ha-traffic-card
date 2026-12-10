import raw from '../catalog/catalog.json';
import { parseCatalog, type CatalogResult } from './catalog';

/** Der mitgelieferte Katalog (Bonn/Beuel, Hangelar, Flughafen), fest in die Karte eingebaut. */
export function builtinCatalog(): CatalogResult {
  return parseCatalog(raw);
}

/** Aufteilung, wenn die Konfiguration weder Katalog noch Seiten nennt. */
export const DEFAULT_LEFT = ['kennedybruecke-bild', 'nordbruecke', 'brassertufer', 'bonn-stadtkameras'];
export const DEFAULT_RIGHT = ['hangelar-11', 'hangelar-29', 'hangelar-vorfeld', 'flughafen-t1c', 'flughafen-t2', 'flughafen-cargo'];
/** Karten für die Mitte; Antippen wechselt zur nächsten. */
export const DEFAULT_MAPS = ['verkehr-nrw-bonn', 'verkehr-nrw-koeln-bonn'];

/** Umschalter in der Kopfzeile: blendet statt der üblichen Seite andere Kacheln ein. */
export const DEFAULT_TOGGLES: { name: string; left?: string[]; right?: string[] }[] = [
  { name: 'Köln', right: ['koeln-08', 'koeln-20', 'koeln-09', 'koeln-10', 'koeln-13', 'koeln-19', 'koeln-07', 'koeln-21'] },
];

/** Haltestellen für das Feld „Abfahrten“ (Bonn-Vilich und Beuel). */
export const DEFAULT_STOPS: { name: string; id?: string; entity?: string }[] = [
  { name: 'Nonnenpfad', entity: 'sensor.abfahrten_nonnenpfad' },
  { name: 'Gerhardstr.', entity: 'sensor.abfahrten_gerhardstr' },
  { name: 'Konrad-Adenauer-Platz', entity: 'sensor.abfahrten_konrad_adenauer_platz' },
];
