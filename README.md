# ha-traffic-card

Eine Home-Assistant-Dashboard-Karte, die ein Wandpanel mit einem Verkehrs-Lagebild füllt.

Stand: Abschnitt 1 von 5. Die Karte zeigt die Bilderwand (bis zu 16 Kamerabilder, eingebettete Seiten und Videos). Fahrzeiten, Verkehrskarte und Infofelder sind als Platzhalter angelegt und folgen in eigenen Abschnitten.

- Entwurf: [docs/superpowers/specs/2026-12-07-traffic-card-design.md](docs/superpowers/specs/2026-12-07-traffic-card-design.md)
- Bauplan dieses Abschnitts: [docs/superpowers/plans/2026-12-07-probetest-und-bilderwand.md](docs/superpowers/plans/2026-12-07-probetest-und-bilderwand.md)

`catalog/catalog.json` ist der Katalog für Bonn/Beuel, Hangelar und den Flughafen Köln/Bonn (17 öffentlich erreichbare Quellen). `catalog/catalog.example.json` zeigt nur das Format. Die Stadtkameras sind bewusst nur über die eingebettete Ansicht der Stadt Bonn eingetragen.

## 1. Probetest am Wandpanel

Der Probetest zeigt, welche Quellen sich am Wandpanel überhaupt einbinden lassen. Er braucht keinen Build.

1. `probe/index.html` und `catalog/catalog.json` nach `/config/www/traffic-card/` kopieren.
2. Am Wandpanel `http://ADRESSE-VON-HOME-ASSISTANT:8123/local/traffic-card/index.html` öffnen.
3. Die Zusammenfassung oben notieren („N geladen, M Fehler, K bitte ansehen“) und bei eingebetteten Seiten und Videos selbst hinsehen, ob ein Bild erscheint.

Quellen mit Fehler bekommen im Katalog `access: blocked` oder fliegen aus der Aufteilung.

## 2. Einbindung

1. `dist/traffic-card.js` nach `/config/www/traffic-card/` kopieren (neben die `catalog.json`).
2. In Home Assistant unter Einstellungen → Dashboards → Ressourcen `/local/traffic-card/traffic-card.js` als JavaScript-Modul eintragen.
3. Eine Ansicht vom Typ `panel` anlegen, mit dieser Karte als einziger Karte:

```yaml
type: custom:traffic-card
catalog_url: /local/traffic-card/catalog.json
title: Lagebild
subtitle: Bonn · Beuel
left:
  - kennung-1
  - kennung-2
  - kennung-3
  - kennung-4
  - kennung-5
  - kennung-6
  - kennung-7
  - kennung-8
right:
  - kennung-9
  - kennung-10
  - kennung-11
  - kennung-12
  - kennung-13
  - kennung-14
  - kennung-15
  - kennung-16
```

`left` und `right` nennen Kennungen aus dem Katalog, je Seite werden höchstens acht gezeigt. Die Karte ist für 1280 × 1024 entworfen und verkleinert sich bei anderen Bildschirmen als Ganzes.

Nach einer neuen Version der Datei oder einer Änderung am Katalog den Browser am Wandpanel neu laden, sonst läuft die alte Fassung weiter.

## 3. Katalogformat

```json
{ "version": 1, "sources": [ { "id": "…", "name": "…", "group": "…", "kind": "image", "url": "https://…", "access": "direct", "interval_s": 60 } ] }
```

| Feld | Pflicht | Bedeutung |
|---|---|---|
| `id` | ja | stabile Kennung, im Katalog eindeutig |
| `name` | ja | Anzeigename |
| `group` | ja | z. B. Stadt Bonn, Hangelar, Flughafen |
| `kind` | ja | `image` (Bild, wird nachgeladen), `embed` (eingebettete Seite), `hls` (Video) |
| `url` | ja | Adresse der Quelle, `http://` oder `https://` |
| `access` | ja | `direct`, `embed_only` oder `blocked` (wird nicht abgefragt) |
| `interval_s` | nein | Takt der Quelle in Sekunden, bei Bildern zugleich das Nachladeintervall |
| `lat`, `lon`, `heading` | nein | Standort und Blickrichtung, für RegioRadar |
| `operator`, `license`, `attribution` | nein | Betreiber, Lizenz, Text für die Quellenzeile |
| `notes` | nein | Eigenheiten, z. B. Zeitstempel in UTC |

Fehlerhafte Einträge werden übersprungen und in der Browserkonsole genannt.

## 4. Verhalten

- Bilder mit Takt werden im Takt neu geladen. Das alte Bild bleibt stehen, bis das neue fertig ist.
- Ist ein Bild älter als das Doppelte seines Takts, wird es abgedunkelt.
- Eingebettete Seiten mit Takt werden im Takt verdeckt neu geladen und erst getauscht, wenn sie fertig sind. Sie laufen eingesperrt (`sandbox`), können das Wandpanel also nicht auf eine andere Seite umleiten.
- Lädt eine Quelle nicht, steht dort „keine Verbindung“. Bilder erholen sich beim nächsten Takt, spätestens nach 60 Sekunden; Videos werden alle 30 Sekunden neu versucht.
- Antippen vergrößert eine Kachel über den Mittelteil. Nochmal antippen oder 30 Sekunden warten schließt sie.
- Ist der Katalog nicht ladbar, steht die Adresse mit dem Grund auf dem Bildschirm; alle 60 Sekunden folgt ein neuer Versuch.

## 5. Prüfliste am Wandpanel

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

`dist/traffic-card.js` ist eingecheckt, damit die Datei ohne Build kopiert werden kann.
