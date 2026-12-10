# ha-traffic-card

Eine Home-Assistant-Dashboard-Karte, die ein Wandpanel mit einem Verkehrs-Lagebild füllt.

Stand: Die Karte zeigt Fahrzeiten aus Home-Assistant-Sensoren, in der Mitte eine Verkehrskarte und links und rechts bis zu 16 Kamerabilder, eingebettete Seiten und Videos entlang Beuel → Bonn → Köln. Unten steht ein Infoband mit Autobahnmeldungen, Rheinpegel Bonn, Wetter und Wetterwarnungen. Die Karte gibt es hell und dunkel.

- Entwurf: [docs/superpowers/specs/2026-12-07-traffic-card-design.md](docs/superpowers/specs/2026-12-07-traffic-card-design.md)
- Bauplan dieses Abschnitts: [docs/superpowers/plans/2026-12-07-probetest-und-bilderwand.md](docs/superpowers/plans/2026-12-07-probetest-und-bilderwand.md)

`catalog/catalog.json` ist der Katalog für Bonn/Beuel, Hangelar, den Flughafen Köln/Bonn und Köln, dazu Verkehrskarten von Verkehr.NRW (Standard) und Waze. `catalog/catalog.example.json` zeigt nur das Format. Die Verkehrskameras der Stadt Bonn stehen als gesperrt im Katalog: Die Stadt verbietet das Einbetten in fremde Seiten und weist den direkten Bildabruf ab (getestet am 07.12.2026).

## 1. Probetest am Wandpanel

Der Probetest zeigt, welche Quellen sich am Wandpanel überhaupt einbinden lassen. Er ist freiwillig; die Karte zeigt dasselbe je Kachel.

1. `probe/index.html` und `catalog/catalog.json` nach `/config/www/traffic-card/` kopieren.
2. Am Wandpanel `http://ADRESSE-VON-HOME-ASSISTANT:8123/local/traffic-card/index.html` öffnen.
3. Die Zusammenfassung oben notieren („N geladen, M Fehler, K bitte ansehen“) und bei eingebetteten Seiten und Videos selbst hinsehen, ob ein Bild erscheint.

Quellen mit Fehler bekommen im Katalog `access: blocked` oder fliegen aus der Aufteilung.

## 2. Einbindung über HACS

1. In Home Assistant HACS öffnen, oben rechts das Menü → „Benutzerdefinierte Repositories“.
2. `https://github.com/renespeaker/ha-traffic-card` eintragen, Typ „Dashboard“, hinzufügen.
3. „Traffic Card“ in HACS suchen und herunterladen. HACS trägt die Ressource `/hacsfiles/ha-traffic-card/ha-traffic-card.js` selbst ein.
4. Browser neu laden, dann eine Ansicht vom Typ `panel` anlegen, mit dieser Karte als einziger Karte:

```yaml
type: custom:traffic-card
```

Ohne weitere Angaben zeigt die Karte den mitgelieferten Katalog (Bonn/Beuel, Hangelar, Flughafen) in der Standardaufteilung. Alles Weitere ist freiwillig:

```yaml
type: custom:traffic-card
title: Lagebild
subtitle: Bonn · Beuel
left: [kennedybruecke-bild, nordbruecke, brassertufer, bonn-stadtkameras]
right: [hangelar-11, hangelar-29, hangelar-vorfeld, flughafen-t1c, flughafen-t2, flughafen-cargo]
toggles:                               # Knöpfe in der Kopfzeile, blenden andere Kacheln ein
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

Ohne `routes:` findet die Karte alle Sensoren von „Waze Travel Time“ von selbst und zeigt sie mit ihrem Namen aus Home Assistant und dem Weg, den Waze nennt. Eigene `routes:` braucht nur, wer Strecken umbenennen, mehrere Quellen je Strecke zusammenfassen oder eine Ankunftszeit setzen will.

Sensoren anlegen, ohne Schlüssel: Einstellungen → Geräte & Dienste → Integration hinzufügen → „Waze Travel Time“. Je Strecke ein Eintrag mit Start, Ziel und Region „Europa“. Als Start oder Ziel geht auch `zone.home`. Über „Konfigurieren“ lässt sich ein Weg erzwingen (Feld „Straße muss enthalten sein“, z. B. `A59`). Weitere Quellen wie „HERE Travel Time“ (mit kostenlosem Schlüssel) kommen einfach als zweiter Sensor in dieselbe Strecke.

```yaml
type: custom:traffic-card
subtitle: Beuel → Bonn → Köln
routes:
  - name: Beuel → Bonn Zentrum
    via: Kennedybrücke
    entities: [sensor.beuel_bonn_zentrum]
  - name: Beuel → Köln Deutz
    via: A59
    arrive: '08:00'
    entities: [sensor.beuel_koeln_deutz, sensor.here_beuel_koeln_deutz]
  - name: Beuel → Flughafen
    via: A59
    entities: [sensor.beuel_flughafen]
  - name: Köln Deutz → Beuel
    via: A59
    entities: [sensor.koeln_deutz_beuel]
  - name: Bonn Zentrum → Beuel
    via: Kennedybrücke
    entities: [sensor.bonn_zentrum_beuel]
```

Vergleich mit dem Üblichen: Die Karte liest aus dem Verlauf von Home Assistant die stündlichen Mittelwerte der letzten vier Wochen und zeigt, wie die aktuelle Fahrzeit gegenüber derselben Stunde am selben Wochentag liegt („+8 min“, „wie üblich“). Das erscheint von selbst, sobald ein Sensor für diese Stunde mindestens zwei Vorwochen Verlauf hat.

Abfahrtsempfehlung: Mit `arrive: '08:00'` an einer Strecke zeigt die Karte die späteste Abfahrt („los bis 07:22“), in den letzten zehn Minuten in Orange, danach „zu spät für 08:00“.

Gesamtlage: In der Kopfzeile steht „Lage ruhig“, „angespannt“ oder „kritisch“ mit dem Auslöser. Gelb machen erhöhte Fahrzeiten, Autobahnwarnungen und mittlere Warnungen, Rot stark erhöhte Fahrzeiten und schwere Warnungen. Dauerhafte Sperrungen und leichte Warnungen zählen nicht.

Gezeigt werden höchstens sechs Strecken. Die Sensornamen sind Beispiele; die echten stehen nach dem Anlegen unter Einstellungen → Geräte & Dienste → Entitäten.

## 4. Infoband und Erscheinungsbild

Das Infoband holt seine Werte alle fünf Minuten direkt aus offenen Quellen, ohne Schlüssel:

| Feld | Quelle |
|---|---|
| Meldungen Autobahn | Autobahn GmbH (`verkehr.autobahn.de`): laufende Warnungen und Sperrungen der Fahrbahn |
| Abfahrten | offene Fahrplanauskunft (EFA) des VRR, mit Echtzeit; jede Minute neu |
| Pegel Bonn | PEGELONLINE der Wasserstraßen- und Schifffahrtsverwaltung |
| Wetter, Wetterwarnungen | Deutscher Wetterdienst über Bright Sky |
| Warnungen (NINA) | Warnmeldungen des Bundes für Bonn von `warnung.bund.de`, im selben Feld wie die Wetterwarnungen |

Fällt eine Quelle aus, steht nur in ihrem Feld „nicht erreichbar“.

```yaml
type: custom:traffic-card
theme: auto            # auto folgt Home Assistant, sonst light oder dark
info: true             # false blendet das Infoband aus und ruft nichts ab
roads: [A59, A565, A562, A555]
location: { lat: 50.74, lon: 7.13 }   # Ort für Wetter und Warnungen
nina: '053140000000'   # Regionalschlüssel für NINA (Bonn), false schaltet NINA ab
link_close_s: 45       # so lange bleibt eine über eine Kachel geöffnete Seite offen
stops:                 # höchstens drei Haltestellen; [] blendet das Feld aus
  - { name: Nonnenpfad, entity: sensor.abfahrten_nonnenpfad }
  - { name: Gerhardstr., entity: sensor.abfahrten_gerhardstr }
  - { name: Konrad-Adenauer-Platz, entity: sensor.abfahrten_konrad_adenauer_platz }
```

### Abfahrten einrichten

Die Fahrplanauskunft lässt sich nicht direkt aus dem Browser abrufen. Home Assistant holt die Abfahrten deshalb selbst und stellt sie als Sensor bereit; die Karte liest das Attribut `stopEvents`. In `configuration.yaml` eintragen und Home Assistant neu starten:

```yaml
rest:
  - resource: "https://openservice-test.vrr.de/static03/XML_DM_REQUEST?outputFormat=rapidJSON&type_dm=stop&name_dm=de:05314:65343&mode=direct&useRealtime=1&limit=6&depType=stopEvents"
    scan_interval: 60
    sensor:
      - name: Abfahrten Nonnenpfad
        unique_id: abfahrten_nonnenpfad
        value_template: "{{ value_json.stopEvents | count }}"
        json_attributes: [stopEvents]
  - resource: "https://openservice-test.vrr.de/static03/XML_DM_REQUEST?outputFormat=rapidJSON&type_dm=stop&name_dm=de:05314:65355&mode=direct&useRealtime=1&limit=6&depType=stopEvents"
    scan_interval: 60
    sensor:
      - name: Abfahrten Gerhardstr
        unique_id: abfahrten_gerhardstr
        value_template: "{{ value_json.stopEvents | count }}"
        json_attributes: [stopEvents]
  - resource: "https://openservice-test.vrr.de/static03/XML_DM_REQUEST?outputFormat=rapidJSON&type_dm=stop&name_dm=de:05314:65115&mode=direct&useRealtime=1&limit=6&depType=stopEvents"
    scan_interval: 60
    sensor:
      - name: Abfahrten Konrad Adenauer Platz
        unique_id: abfahrten_konrad_adenauer_platz
        value_template: "{{ value_json.stopEvents | count }}"
        json_attributes: [stopEvents]
```

Eine Haltestelle mit `id:` statt `entity:` ruft die Karte selbst ab; das klappt nur, wenn der Browser den Zugriff zulässt.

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
| `operator`, `license`, `attribution` | nein | Betreiber, Lizenz, Text für die Quellenzeile |
| `notes` | nein | Eigenheiten, z. B. Zeitstempel in UTC |

Fehlerhafte Einträge werden übersprungen und in der Browserkonsole genannt.

## 6. Verhalten

- Bilder mit Takt werden im Takt neu geladen. Das alte Bild bleibt stehen, bis das neue fertig ist.
- Ist ein Bild älter als das Doppelte seines Takts, wird es abgedunkelt.
- Eingebettete Seiten mit Takt werden im Takt verdeckt neu geladen und erst getauscht, wenn sie fertig sind. Sie laufen eingesperrt (`sandbox`), können das Wandpanel also nicht auf eine andere Seite umleiten.
- Lädt eine Quelle nicht, steht dort „keine Verbindung“. Bilder erholen sich beim nächsten Takt, spätestens nach 60 Sekunden; Videos werden alle 30 Sekunden neu versucht.
- Ein Umschalter in der Kopfzeile (z. B. „Köln“) ersetzt eine Seite durch andere Kacheln; nochmal antippen stellt sie wieder her. Die Wahl bleibt nach dem Neuladen erhalten.
- Antippen der Karte in der Mitte wechselt zur nächsten Karte (Bonn/Beuel, Bonn–Köln).
- Antippen vergrößert eine Kachel über den Mittelteil. Nochmal antippen oder 30 Sekunden warten schließt sie.
- Ist der Katalog nicht ladbar, steht die Adresse mit dem Grund auf dem Bildschirm; alle 60 Sekunden folgt ein neuer Versuch.

## 7. Prüfliste am Wandpanel

- [ ] Alle 16 Kacheln zeigen ein Bild oder „keine Verbindung“.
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
```

`dist/ha-traffic-card.js` ist eingecheckt, damit die Datei ohne Build kopiert werden kann.
