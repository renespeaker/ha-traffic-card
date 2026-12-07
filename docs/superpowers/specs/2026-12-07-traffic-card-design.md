# Lagebild-Karte für das Wandpanel: Entwurf

Stand: 07.12.2026. Status: Arbeitsgrundlage. René hat das Repository am 07.12.2026 zum Arbeiten freigegeben; die offenen Fragen in Abschnitt 10 sind noch nicht beantwortet.

Mock: https://claude.ai/artifact/UGFdchv6NEbsFmjjGmPhB1#artboard-Lagebild
Hintergrund: „Verkehrs-Lagebild: Planungsstand“ und „Webcam-Katalog Bonn/Köln“ im Claude-Projekt „Home Assistent“.

## 1. Zweck

Das Wandpanel im Flur soll auf einen Blick zeigen, wie die Verkehrslage rund um Beuel ist: morgens vor der Abfahrt und zwischendurch am Tag. Es ist eine Anzeige. Auswertung, Verlauf und Sensorik gehören zu RegioRadar, einer eigenen Software, die später dieselben Quellen nutzt.

## 2. Ziele

- Ein Bildschirm ohne Scrollen auf dem ELO ET1939L (1280 × 1024, quer), dargestellt vom Raspberry Pi 5 im Browser.
- 16 Bilder und Videos gleichzeitig, eine Verkehrskarte, ein Band mit Fahrzeiten, vier Infofelder, eine Quellenzeile.
- Der Quellenkatalog liegt als eigene Datei vor, die RegioRadar unverändert mitlesen kann.
- Jede Quelle darf ausfallen, ohne dass der Rest leer bleibt.

## 3. Nicht-Ziele

- Keine Bildauswertung, keine Stauerkennung, keine Push-Meldungen.
- Keine Köln-Kameras im Panel (sie bleiben im Katalog).
- Keine Bedienung außer Antippen einer Kachel zum Vergrößern.
- Kein Layout für andere Bildschirmgrößen in der ersten Fassung.

## 4. Was es nicht werden darf

- Ein Panel, das falsche Sicherheit vermittelt: Ein veralteter Wert muss als veraltet erkennbar sein.
- Eine Lösung, die Sperren umgeht. Die Bonner Stadtkameras werden nur so eingebunden, wie die Stadt es vorsieht (eingebettete Ansicht).
- Ein Katalog, der nur in dieser Karte funktioniert.

## 5. Rahmenbedingungen

- Home Assistant läuft auf Proxmox, der Pi zeigt nur an. Von dieser Sitzung aus besteht kein Zugriff auf Home Assistant. Jeder Bauabschnitt endet mit einem Test durch René.
- Stadtkameras Bonn: Bild und Kameraliste sind für den Direktabruf gesperrt, nur `view.html?cam=ID` als eingebettete Seite.
- Offene Verkehrslage der Stadt Bonn: GeoJSON, Kodierung LATIN-9, Namensnennung „Datenquelle: Bundesstadt Bonn, Amt 66, https://opendata.bonn.de“. Am 07.12.2026 nicht erreichbar, Feldnamen ungeprüft.
- Ungeprüft: ob der Livespotting-Player und die Flughafen-Streams außerhalb ihrer eigenen Seiten laufen, und ob die Einzelbilder (Hangelar, Nordbrücke, Brassertufer, Siebengebirge) fremd eingebunden werden dürfen.
- Kontingente: HERE laut Drittquelle 30.000 freie Abfragen im Monat, TomTom 2.500 am Tag. Vor dem Einrichten auf den Preisseiten bestätigen.

## 6. Betrachtete Wege

| Weg | Beschreibung | Urteil |
|---|---|---|
| A | nur Standardkarten von Home Assistant | Das Raster mit 16 Kacheln ist so nicht bildschirmgenau baubar. Der Katalog bliebe in der Dashboard-Konfiguration eingeschlossen. |
| B | eine lose HTML-Seite im `www`-Ordner | Volle Kontrolle über das Bild, aber Sensorwerte nur über einen Zugangsschlüssel im Quelltext. |
| C | Mischform aus Standardkarten und kleinen eigenen Seiten | Die meisten Einzelteile, braucht trotzdem eine Zusatzkarte für das Raster. |
| D | eigene Dashboard-Karte mit getrenntem Katalog | **gewählt** |

René hat Weg D am 07.12.2026 zugestimmt und legt dafür ein eigenes Repository an. Gründe: volle Kontrolle über das Bild, direkter Zugriff auf Sensoren, Katalog bleibt eigenständig, und die Technik ist von der Family-Board-Karte bekannt.

## 7. Aufbau

### 7.1 Bestandteile

1. **Katalog** (`catalog.json`): beschreibt jede Quelle unabhängig von der Anzeige.
2. **Aufteilung** (Konfiguration der Karte in der Ansicht): legt fest, welche Quelle in welcher Kachel erscheint und welche Sensoren die Bänder speisen.
3. **Karte** (`traffic-card`): zeichnet den Bildschirm aus Katalog, Aufteilung und Sensorwerten.
4. **Sensoren in Home Assistant**: Fahrzeiten je Quelle, Median, Spannweite, später die Verkehrslage der Stadt.

### 7.2 Katalog: Felder je Quelle

| Feld | Bedeutung |
|---|---|
| `id` | stabile Kennung |
| `name` | Anzeigename |
| `group` | z. B. Stadt Bonn, Hangelar, Flughafen |
| `kind` | `image`, `embed`, `hls` |
| `url` | Adresse der Quelle |
| `interval_s` | Takt der Quelle, bei Bildern zugleich das Nachladeintervall |
| `lat`, `lon`, `heading` | Standort und Blickrichtung, soweit bekannt |
| `access` | `direct`, `embed_only` oder `blocked` |
| `operator`, `license`, `attribution` | Betreiber, Lizenz, Nennungstext |
| `notes` | Eigenheiten, z. B. Zeitstempel in UTC |

Koordinaten und Blickrichtung dürfen anfangs leer sein. RegioRadar braucht sie, die Karte nicht.

### 7.3 Bildschirm

Entspricht dem Mock: Kopfzeile, Band mit fünf Fahrzeiten und der Nordbrücken-Kachel, darunter drei Spalten (acht Kacheln links, Karte, acht Kacheln rechts), unten vier Infofelder, ganz unten die Quellenzeile.

Verhalten:

- Bilder werden im Takt ihrer Quelle neu geladen. Eingebettete Seiten und Videos laufen selbst.
- Jede Kachel zeigt, wenn ihre Quelle nicht lädt, den Namen und „keine Verbindung“ statt einer leeren Fläche.
- Ein Wert, der älter ist als das Doppelte seines Takts, wird ausgegraut.
- Antippen einer Kachel zeigt sie groß, erneutes Antippen oder 30 Sekunden ohne Berührung schließt sie.
- Die Quellenzeile entsteht aus den `attribution`-Feldern der gezeigten Quellen.

### 7.4 Fahrzeiten

- Strecken: Kennedybrücke und Südbrücke je in beide Richtungen, dazu A59 Richtung Flughafen. Start und Ziel als feste Koordinaten, für alle Quellen gleich.
- Stimmen: Waze, HERE, Stadt Bonn. Waze und Google zählen als eine Stimme. TomTom ist ein möglicher späterer Ersatz oder Zusatz.
- Anzeige je Strecke: Median der Minutenwerte, Abweichung vom üblichen Wert, Anzahl übereinstimmender Quellen.
- Die Stadtdaten gehen nicht in den Median ein, sondern dienen als Gegenprobe und speisen die Karte.
- Werte, die länger als 20 Minuten nicht aktualisiert wurden, zählen nicht mit.

## 8. Bauabschnitte

| Nr. | Inhalt | Ergebnis |
|---|---|---|
| 0 | Probeseite am Wandpanel: ein Video je Art, je ein Bild je Quelle | Liste, was direkt lädt und was über den Server muss |
| 1 | Katalog, Kartengerüst, alle 16 Kacheln, Vergrößern, Ausfallanzeige, Quellenzeile | die Bilderwand |
| 2 | Fahrzeit-Sensoren, Median, Spannweite, oberes Band | echte Minuten |
| 3 | Verkehrslage der Stadt als Karte | farbige Abschnitte, Nordbrücke gesperrt |
| 4 | Infofelder: Abfahrten, Pegel, Wetter, Meldungen | unteres Band |
| 5 | Normalwerte aus der eigenen Messreihe | „wie üblich“, ruhigste Zeit |

Abschnitt 0 und 1 werden zuerst geplant. Die Abschnitte 2 bis 5 bekommen jeweils einen eigenen Plan, sobald der vorige läuft.

## 9. Festlegungen von Claude (von René noch nicht einzeln bestätigt)

- Technik wie bei der Family-Board-Karte: TypeScript und Lit, für HACS vorbereitet.
- Repository: `renespeaker/ha-traffic-card` (von René angelegt, öffentlich). Name der Karte: `traffic-card`, in der Konfiguration `type: custom:traffic-card`.
- Der Katalog ist JSON und liegt im Repository unter `catalog/catalog.json`. Home Assistant bekommt eine Kopie im `www`-Ordner.
- Die Karte wird als Panel-Ansicht eingebunden und füllt den Bildschirm.
- Flughafen-Videos im Browser über eine mitgelieferte HLS-Bibliothek. Falls Abschnitt 0 zeigt, dass das nicht geht, über go2rtc auf dem Server.
- Die Karte im Mittelteil wird aus dem GeoJSON der Stadt selbst gezeichnet, ohne Kartendienst, mit Rhein und Hauptachsen als feste Grundzeichnung.
- Für Abschnitt 4 bleiben die Meldungen zunächst ein Platzhalterfeld, bis eine offene Quelle gefunden ist.

## 10. Offene Fragen

1. Das Repository ist öffentlich. Soll der Katalog mit den Adressen fremder Kameras hier liegen, oder in einem privaten Repository bzw. nur in Home Assistant? Bis zur Antwort enthält das Repository nur ein Beispiel-Katalog mit Platzhaltern.
2. Welche Haltestelle gehört ins Feld „Abfahrten“? Vorhanden sind die Sensoren der bestehenden ÖPNV-Ansicht.
3. Zwei Zeilen im Mock haben noch keine Quelle: „Sicht Hangelar“ und „Ruhigste Zeit heute“. Bis dahin bleiben sie weg.
4. Gibt es nach Kamera 156 weitere Stadtkameras?

## 11. Dem Bauenden überlassen

- Aufteilung des Codes in Dateien und Komponenten.
- Genaue Abstände und Schriftgrößen, solange der Mock erkennbar umgesetzt ist und nichts abgeschnitten wird.
- Art der Tests. Erwartet werden mindestens Tests für das Lesen des Katalogs, die Ausfallanzeige und die Altersprüfung.
