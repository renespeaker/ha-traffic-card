# Verkehrskarte fürs Wall Panel

Eine Home-Assistant-Dashboard-Karte, die ein Wall Panel (1280 × 1024, quer) mit einem Verkehrs-Lagebild füllt.

![Vorschau mit Beispieldaten, hell](docs/vorschau.png)

![Vorschau mit Beispieldaten, dunkel](docs/vorschau-dunkel.png)

*Vorschau mit ausgedachten Fahrzeiten und Meldungen; Kamerabilder und Verkehrskarte sind hier Platzhalter.*

Die Karte zeigt oben die Gesamtlage und Fahrzeiten aus Home-Assistant-Sensoren, in der Mitte eine Verkehrskarte und links und rechts bis zu 16 Kamerabilder, eingebettete Seiten und Videos aus einem Katalog (mitgeliefert: Raum Bonn/Köln). Unten zeigt ein Band jede Autobahn in der Nähe mit ihrer Lage (frei, Meldung, zähfließend, Stau, gesperrt), dazu geplante Baustellen. Gleiches Aussehen wie die anderen Wall-Panel-Karten, hell und dunkel, siehe [docs/design-system.md](docs/design-system.md).

- Entwurf: [docs/superpowers/specs/2026-12-07-traffic-card-design.md](docs/superpowers/specs/2026-12-07-traffic-card-design.md)
- Bauplan dieses Abschnitts: [docs/superpowers/plans/2026-12-07-probetest-und-bilderwand.md](docs/superpowers/plans/2026-12-07-probetest-und-bilderwand.md)

`catalog/catalog.json` ist der Katalog für Bonn, Hangelar, den Flughafen Köln/Bonn und Köln, dazu Verkehrskarten von Verkehr.NRW (Standard) und Waze. `catalog/catalog.example.json` zeigt nur das Format. Die Verkehrskameras der Stadt Bonn stehen als gesperrt im Katalog: Die Stadt verbietet das Einbetten in fremde Seiten und weist den direkten Bildabruf ab (getestet am 07.12.2026).

## 1. Probetest am Wandpanel

Der Probetest zeigt, welche Quellen sich am Wandpanel überhaupt einbinden lassen. Er ist freiwillig; die Karte zeigt dasselbe je Kachel.

1. `probe/index.html` und `catalog/catalog.json` nach `/config/www/traffic-card/` kopieren.
2. Am Wandpanel `http://ADRESSE-VON-HOME-ASSISTANT:8123/local/traffic-card/index.html` öffnen.
3. Die Zusammenfassung oben notieren („N geladen, M Fehler, K bitte ansehen“) und bei eingebetteten Seiten und Videos selbst hinsehen, ob ein Bild erscheint.

Quellen mit Fehler bekommen im Katalog `access: blocked` oder fliegen aus der Aufteilung.

## 2. Einbindung über HACS

1. In Home Assistant HACS öffnen, oben rechts das Menü → „Benutzerdefinierte Repositories“.
2. `https://github.com/renespeaker/ha-traffic-card` eintragen, Typ „Dashboard“, hinzufügen.
3. „ha-traffic-card“ in HACS suchen und herunterladen. HACS trägt die Ressource `/hacsfiles/ha-traffic-card/ha-traffic-card.js` selbst ein.
4. Browser neu laden, dann eine Ansicht vom Typ `panel` anlegen, mit dieser Karte als einziger Karte:

```yaml
type: custom:traffic-card
```

Ohne weitere Angaben zeigt die Karte den mitgelieferten Katalog (Bonn, Hangelar, Flughafen) in der Standardaufteilung. Alles Weitere ist freiwillig:

```yaml
type: custom:traffic-card
title: Lagebild
subtitle: Bonn
left: [kennedybruecke-bild, kennedybruecke-schwenk, nordbruecke, brassertufer, bonn-stadtkameras]
right: [hangelar-11, hangelar-29, hangelar-vorfeld, flughafen-t1c, flughafen-t2, flughafen-cargo]
left_name: Bonn                        # Überschrift der Kamerabereiche
right_name: Flughafen
toggles:                               # Knöpfe in der Überschrift der Kameras, blenden andere Kacheln ein
  - name: Köln
    right: [koeln-08, koeln-20, koeln-09, koeln-10, koeln-13, koeln-19, koeln-07, koeln-21]
map: [verkehr-nrw-bonn, verkehr-nrw-koeln-bonn]   # Antippen wechselt die Karte; waze-bonn und waze-koeln-bonn gibt es auch
# catalog_url: /local/traffic-card/catalog.json   # nur für einen eigenen Katalog
```

`left` und `right` nennen Kennungen aus dem Katalog, je Seite werden höchstens acht gezeigt. Bis vier Kacheln stehen groß in einer Spalte, ab fünf in zwei Spalten. Die Karte ist für 1280 × 1024 entworfen und verkleinert sich bei anderen Bildschirmen als Ganzes.

Ohne HACS: `dist/ha-traffic-card.js` nach `/config/www/traffic-card/` kopieren und `/local/traffic-card/ha-traffic-card.js` als JavaScript-Modul unter Einstellungen → Dashboards → Ressourcen eintragen.

Nach einer neuen Version den Browser am Wandpanel neu laden, sonst läuft die alte Fassung weiter.

## 3. Fahrzeiten

Die Karte rechnet nicht selbst, sie liest Fahrzeit-Sensoren aus Home Assistant (Zustand in Minuten). Nennt eine Strecke mehrere Sensoren, zeigt die Karte den Median und die Spanne; ein einzelner Ausreißer verschiebt den Wert dann nicht. Werte, die seit mehr als 20 Minuten nicht gemeldet wurden, zählen nicht mit.

Ohne `routes:` findet die Karte alle Sensoren von „Waze Travel Time“ von selbst und zeigt sie mit ihrem Namen aus Home Assistant und dem Weg, den Waze nennt. Den Namen kürzt sie: „Waze“, „Home“ und „Travel Time“ fallen weg, eine doppelte Hälfte steht nur einmal da, „BN Hbf“ wird „Bonn Hauptbahnhof“ (aus „Waze Home Büro Home Büro“ wird „Büro“). Welche Strecken die Karte zeigt und in welcher Reihenfolge von links nach rechts, legt `route_order` mit den Kachelnamen fest. Nicht genannte Strecken blendet sie aus, die Sensoren bleiben in Home Assistant (gut für Strecken auf Vorrat). Ohne `route_order` zeigt sie alle nach Namen:

```yaml
route_order: [Büro, Hauptbahnhof, Innenstadt, Flughafen]
```

Eigene `routes:` braucht nur, wer Strecken umbenennen, mehrere Quellen je Strecke zusammenfassen oder eine Ankunftszeit setzen will.

Sensoren anlegen, ohne Schlüssel: Einstellungen → Geräte & Dienste → Integration hinzufügen → „Waze Travel Time“. Je Strecke ein Eintrag mit Start, Ziel und Region „Europa“. Als Start oder Ziel geht auch `zone.home`. Über „Konfigurieren“ lässt sich ein Weg erzwingen (Feld „Straße muss enthalten sein“, z. B. `A59`). Weitere Quellen wie „HERE Travel Time“ (mit kostenlosem Schlüssel) kommen einfach als zweiter Sensor in dieselbe Strecke.

```yaml
type: custom:traffic-card
subtitle: Bonn → Köln
routes:
  - name: Zuhause → Bonn Zentrum
    via: Kennedybrücke
    entities: [sensor.zuhause_bonn_zentrum]
  - name: Zuhause → Köln Deutz
    via: A59
    arrive: '08:00'
    entities: [sensor.zuhause_koeln_deutz, sensor.here_zuhause_koeln_deutz]
  - name: Zuhause → Flughafen
    via: A59
    entities: [sensor.zuhause_flughafen]
  - name: Köln Deutz → Zuhause
    via: A59
    entities: [sensor.koeln_deutz_zuhause]
  - name: Bonn Zentrum → Zuhause
    via: Kennedybrücke
    entities: [sensor.bonn_zentrum_zuhause]
```

Vergleich mit dem Üblichen: Die Karte liest aus dem Verlauf von Home Assistant die stündlichen Mittelwerte der letzten vier Wochen und zeigt, wie die aktuelle Fahrzeit gegenüber derselben Stunde am selben Wochentag liegt („+8 min“, „wie üblich“). Das erscheint von selbst, sobald ein Sensor für diese Stunde mindestens zwei Vorwochen Verlauf hat.

Abfahrtsempfehlung: Mit `arrive: '08:00'` an einer Strecke zeigt die Karte die späteste Abfahrt („los bis 07:22“), in den letzten zehn Minuten in Orange, danach „zu spät für 08:00“.

Gesamtlage: In der Kopfzeile steht „Lage ruhig“, „angespannt“ oder „kritisch“ mit dem Auslöser. Gelb machen erhöhte Fahrzeiten und Autobahnwarnungen, Rot stark erhöhte Fahrzeiten. Dauerhafte Sperrungen zählen nicht.

Losfahren: Mit `arrive` nennst du je Strecke die Uhrzeit, zu der du ankommen willst. Die Kachel zeigt dann „los bis 07:43“ (Ankunft minus aktuelle Fahrzeit). Bei selbst gefundenen Waze-Strecken gilt das nur montags bis freitags, bei eigenen `routes:` mit `weekdays: true` ebenso.

```yaml
arrive:
  Büro: '07:50'
  Hauptbahnhof: '08:15'
```

Wann ist es frei? Antippen einer Fahrzeit-Kachel zeigt in der Mitte für diese Strecke eine Wochenübersicht (Mo–So, 5–21 Uhr): die übliche Fahrzeit aus den letzten vier Wochen der Langzeitstatistik, von frei (grün) bis zäh (rot), dazu die ruhigste Stunde werktags und die zäheste. Erneut antippen oder 30 Sekunden warten schließt sie.

Gezeigt werden höchstens sechs Strecken. Die Sensornamen sind Beispiele; die echten stehen nach dem Anlegen unter Einstellungen → Geräte & Dienste → Entitäten.

## 4. Meldungen und Erscheinungsbild

Unten steht ein Band mit den Autobahnen aus `roads:` und ihrer Lage aus den Meldungen der Autobahn GmbH (`verkehr.autobahn.de`): „frei“, „Meldung“, „zähfließend“, „Stau“ oder „gesperrt“, darunter die Meldungen selbst, alle fünf Minuten neu, ohne Schlüssel. Es zählen nur Meldungen im Umkreis von `radius_km` um den Standort aus Home Assistant (Einstellungen → System → Allgemein). Bundesstraßen liefert diese Schnittstelle nicht. Antwortet die Quelle nicht, steht dort „nicht erreichbar“.

Darunter stehen bis zu zwei geplante Baustellen oder Sperrungen, die in den nächsten sieben Tagen beginnen, mit Beginn und Ende (einmal je halbe Stunde neu).

Ticker „Bonn überbrückt“: In Home Assistant unter Einstellungen → Geräte & Dienste → Integration hinzufügen → „Feedreader“ die Adresse `https://www.xn--bonn-berbrckt-0obf.de/nordbruecke/aktueller-stand/feed/` eintragen. Die Karte findet die neue `event.…`-Entität von selbst und zeigt die neueste Meldung der letzten drei Tage unten im Band.

Rechts im Kopf steht der Rheinpegel aus PEGELONLINE (`pegelonline.wsv.de`, ohne Schlüssel, alle 15 Minuten neu) mit Pfeil, wenn er in drei Stunden um mehr als 5 cm steigt oder fällt. Über dem mittleren Hochwasser wird er blau.

```yaml
type: custom:traffic-card
theme: auto            # auto folgt Home Assistant, sonst light oder dark
info: true             # false blendet das Meldungsband aus und ruft nichts ab
roads: [A59, A565, A562, A555, A3, A560, A61, A4]
radius_km: 25          # Umkreis um den Standort aus Home Assistant
link_close_s: 45       # so lange bleibt eine über eine Kachel geöffnete Seite offen
river: BONN            # Pegel aus PEGELONLINE, false blendet ihn aus
river_name: Rhein · Bonn
ticker: auto           # neueste Meldung von „Bonn überbrückt“ (Feedreader), eine event.…-Entität oder false
note: Nordbrücke für Autos voraussichtlich ab Q2 2028   # fester Hinweis oben rechts im Band, false blendet ihn aus
```

## 5. Katalogformat

```json
{ "version": 1, "sources": [ { "id": "…", "name": "…", "group": "…", "kind": "image", "url": "https://…", "access": "direct", "interval_s": 60 } ] }
```

| Feld | Pflicht | Bedeutung |
|---|---|---|
| `id` | ja | stabile Kennung, im Katalog eindeutig |
| `name` | ja | Anzeigename |
| `group` | ja | z. B. Stadt Bonn, Hangelar, Flughafen |
| `kind` | ja | `image` (Bild, wird nachgeladen), `embed` (eingebettete Seite), `hls` (Video), `link` (Kachel öffnet die Seite in einem neuen Tab und schließt ihn nach `link_close_s` Sekunden von selbst) |
| `url` | ja | Adresse der Quelle, `http://` oder `https://` |
| `access` | ja | `direct`, `embed_only` oder `blocked` (wird nicht abgefragt) |
| `interval_s` | nein | Takt der Quelle in Sekunden, bei Bildern zugleich das Nachladeintervall |
| `lat`, `lon`, `heading` | nein | Standort und Blickrichtung, für RegioRadar |
| `operator`, `license`, `attribution` | nein | Betreiber, Lizenz, Betreiberangabe (wird nicht mehr angezeigt) |
| `notes` | nein | Eigenheiten, z. B. Zeitstempel in UTC |
| `interactive` | nein | `true` bei eingebetteten Seiten, die bedient werden müssen (Player mit Startknopf): Antippen geht an die Seite, vergrößert wird über den Knopf oben rechts |
| `live` | nein | Kennung einer Live-Quelle: Antippen vergrößert die Kachel und zeigt dort die Live-Quelle (z. B. Standbild der Kennedybrücke → Live-Player). Vergrößert bleibt sie fünf Minuten offen |
| `page` | nein | Seite des Betreibers mit dem Livevideo: Vergrößert zeigt die Kachel den Knopf „Live ansehen“, der die Seite in einem neuen Tab öffnet und nach `link_close_s` Sekunden wieder schließt (z. B. Schwenkkamera an der Kennedybrücke) |

Fehlerhafte Einträge werden übersprungen und in der Browserkonsole genannt.

## 6. Verhalten

- Bilder mit Takt werden im Takt neu geladen. Das alte Bild bleibt stehen, bis das neue fertig ist.
- Ist ein Bild älter als das Doppelte seines Takts, wird es abgedunkelt.
- Eingebettete Seiten mit Takt werden im Takt verdeckt neu geladen und erst getauscht, wenn sie fertig sind. Sie laufen eingesperrt (`sandbox`), können das Wandpanel also nicht auf eine andere Seite umleiten.
- Lädt eine Quelle nicht, steht dort „keine Verbindung“. Bilder erholen sich beim nächsten Takt, spätestens nach 60 Sekunden; Videos werden alle 30 Sekunden neu versucht.
- Ein Umschalter in der Kopfzeile (z. B. „Köln“) ersetzt eine Seite durch andere Kacheln; nochmal antippen stellt sie wieder her. Die Wahl bleibt nach dem Neuladen erhalten.
- Antippen der Karte in der Mitte wechselt zur nächsten Karte (Bonn, Bonn–Köln).
- Antippen vergrößert eine Kachel über den Mittelteil. Nochmal antippen oder 30 Sekunden warten schließt sie.
- Ist der Katalog nicht ladbar, steht die Adresse mit dem Grund auf dem Bildschirm; alle 60 Sekunden folgt ein neuer Versuch.

## 7. Prüfliste am Wandpanel

- [ ] Alle Kacheln zeigen ein Bild oder „keine Verbindung“.
- [ ] Nichts ist abgeschnitten, es gibt keine Rollbalken.
- [ ] Eine Stadtkamera wechselt binnen 20 Sekunden das Bild.
- [ ] Eine Kachel lässt sich vergrößern und schließt nach 30 Sekunden von selbst.
- [ ] Bei gezogenem Netzwerkkabel erscheinen Fehlerzustände und verschwinden nach dem Einstecken wieder.
- [ ] Eine Quelle unter `http://` zeigt „keine Verbindung“, wenn Home Assistant über `https://` geöffnet ist.

## Entwicklung

```
npm install
npm test
npm run typecheck
npm run build
node test/preview.mjs   # Vorschaubilder in docs/ (braucht Playwright, nach dem Build)
```

`dist/ha-traffic-card.js` ist eingecheckt, damit die Datei ohne Build kopiert werden kann.
