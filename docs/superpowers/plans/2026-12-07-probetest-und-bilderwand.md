# Probetest und Bilderwand: Implementierungsplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eine Probeseite, mit der sich am Wandpanel prüfen lässt, welche Quellen laden, und die Karte `traffic-card`, die 16 Bilder und Videos aus einem getrennten Katalog als Raster zeigt.

**Architecture:** Der Katalog ist eine JSON-Datei, die Quellen unabhängig von der Anzeige beschreibt. Die Karte ist ein Lit-Element, das den Katalog per `fetch` lädt, die in der Konfiguration genannten Quellen als Kacheln zeichnet und Platz für die späteren Bänder freihält. Die Probeseite ist eine eigenständige HTML-Datei ohne Build, die denselben Katalog liest.

**Tech Stack:** TypeScript, Lit, Vite (Bibliotheks-Build nach `dist/traffic-card.js`), Vitest mit jsdom, hls.js.

**Spec:** `docs/superpowers/specs/2026-12-07-traffic-card-design.md` (Abschnitte 7.1 bis 7.3, Bauabschnitte 0 und 1)

## Global Constraints

- Zielbildschirm: 1280 × 1024, quer, ein Bildschirm ohne Scrollen.
- Kartenname `traffic-card`, Konfiguration `type: custom:traffic-card`.
- Stadtkameras Bonn werden ausschließlich als eingebettete Seite `view.html?cam=ID` gezeigt. Kein Direktabruf von Bild oder Kameraliste, keine nachgebauten Kopfzeilen.
- Das Repository ist öffentlich. Echte Kamera-Adressen kommen nicht ins Repository, bis René das entschieden hat. Im Repository liegt nur `catalog/catalog.example.json` mit Platzhaltern unter `https://example.org/`.
- Kein Zugriff auf Home Assistant aus der Bausitzung. Was nur am Wandpanel prüfbar ist, steht als Prüfliste in der README.
- Vor dem ersten Code: aktuelle Dokumentation zu Lit, Vite, Vitest, hls.js und zur Home-Assistant-Schnittstelle für eigene Karten nachschlagen (Context7) und die dort genannten Versionen und Aufrufe verwenden.
- Texte auf dem Bildschirm sind deutsch. Bezeichner im Code sind englisch.
- Commits enden mit den Zeilen `Co-Authored-By` und `Claude-Session` der Sitzung.

## Review Focus

1. Der Katalog lässt sich gar nicht laden (404, kein JSON): Die Karte zeigt eine lesbare Meldung mit der Adresse, kein leeres Feld. Test in Task 5.
2. Eine Quelle unter `http://` auf einer `https://`-Seite: Die Kachel zeigt „keine Verbindung“, der Rest läuft weiter. Test in Task 4 (Bildfehler) und Prüfliste in Task 8.
3. In der Konfiguration stehen weniger oder mehr als acht Kennungen je Seite, oder eine unbekannte Kennung: Fehlende Plätze bleiben leer, überzählige werden ignoriert, unbekannte zeigen „unbekannte Quelle: ID“. Test in Task 5.
4. Der Bildschirm hat nicht 1280 × 1024: Die Karte skaliert als Ganzes und bleibt vollständig sichtbar. Test in Task 5.
5. Ein Bild lädt nach einem Fehler wieder: Die Kachel verlässt den Fehlerzustand von selbst beim nächsten erfolgreichen Laden. Test in Task 4.

---

## Dateien

| Datei | Aufgabe |
|---|---|
| `probe/index.html` | Probeseite für Abschnitt 0, ohne Build |
| `catalog/catalog.example.json` | Beispielkatalog mit Platzhaltern |
| `src/catalog.ts` | Typen, `parseCatalog`, `loadCatalog` |
| `src/time.ts` | `withCacheBuster`, `isStale` |
| `src/attribution.ts` | `buildAttribution` |
| `src/tile.ts` | Element `tc-tile` |
| `src/traffic-card.ts` | Element `traffic-card`, Konfiguration, Raster, Vergrößern |
| `src/config.ts` | `parseConfig` |
| `test/*.test.ts` | Tests je Modul |
| `dist/traffic-card.js` | Build-Ergebnis, eingecheckt |
| `hacs.json`, `README.md` | Einbindung und Prüflisten |

---

### Task 1: Probeseite für den Test am Wandpanel

**Files:**
- Create: `probe/index.html`
- Create: `catalog/catalog.example.json`

**Interfaces:**
- Consumes: nichts.
- Produces: das Katalogformat, das Task 2 als Typ festschreibt:
  `{ "version": 1, "sources": [ { "id", "name", "group", "kind": "image"|"embed"|"hls", "url", "interval_s", "access": "direct"|"embed_only"|"blocked", "attribution" } ] }`

- [ ] **Step 1: `catalog/catalog.example.json` anlegen** mit drei Einträgen, je einem pro `kind`, alle unter `https://example.org/`, `version: 1`.

- [ ] **Step 2: `probe/index.html` schreiben.** Eine Datei, kein Build, kein Framework. Sie lädt `catalog.json` aus demselben Ordner (Adresse über `?catalog=` überschreibbar) und zeigt je Quelle eine Zeile mit Name, Art, einer Vorschau (320 px breit) und einem Status:
  - `image`: `<img>`, Status „lädt“, dann „geladen nach N ms“ oder „Fehler“.
  - `embed`: `<iframe>`, Status „eingebettet (Inhalt bitte ansehen)“, weil ein Rahmen keinen Fehler meldet.
  - `hls`: `<video muted autoplay playsinline>`; wenn `canPlayType('application/vnd.apple.mpegurl')` leer ist, hls.js von `https://cdn.jsdelivr.net/npm/hls.js` laden. Status „spielt“ beim Ereignis `playing`, „Fehler: TEXT“ bei `error`.
  - `access: "blocked"`: keine Anfrage, Status „laut Katalog gesperrt“.
  Oben steht eine Zusammenfassung „N geladen, M Fehler, K bitte ansehen“ und die Seitenadresse samt `location.protocol`, damit ein Problem mit gemischten Inhalten erkennbar ist.

- [ ] **Step 3: Von Hand prüfen.** `python3 -m http.server` im Repository, `http://localhost:8000/probe/?catalog=../catalog/catalog.example.json` öffnen. Erwartet: drei Zeilen, das Bild und das Video melden „Fehler“ (Platzhalter), die Zusammenfassung zählt richtig, keine Fehlermeldung der Seite selbst in der Konsole.

- [ ] **Step 4: Commit** `feat: Probeseite und Beispielkatalog`

---

### Task 2: Projektgerüst und Katalog lesen

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `.gitignore`
- Create: `src/catalog.ts`
- Test: `test/catalog.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type SourceKind = 'image' | 'embed' | 'hls';
  export type SourceAccess = 'direct' | 'embed_only' | 'blocked';
  export interface Source {
    id: string; name: string; group: string; kind: SourceKind; url: string;
    access: SourceAccess; interval_s?: number;
    lat?: number; lon?: number; heading?: number;
    operator?: string; license?: string; attribution?: string; notes?: string;
  }
  export interface Catalog { version: 1; sources: Source[] }
  export interface CatalogResult { catalog: Catalog; errors: string[] }
  export function parseCatalog(raw: unknown): CatalogResult;
  export async function loadCatalog(url: string): Promise<CatalogResult>;
  ```

- [ ] **Step 1: Gerüst anlegen.** Skripte `build` (Vite-Bibliotheks-Build, ein ES-Modul `dist/traffic-card.js`, Lit und hls.js eingebündelt), `test` (`vitest run`), `typecheck` (`tsc --noEmit`). `.gitignore` enthält `node_modules`, nicht `dist`.

- [ ] **Step 2: Fehlschlagende Tests schreiben** in `test/catalog.test.ts`:

  ```ts
  it('liest einen gültigen Katalog', () => {
    const r = parseCatalog({ version: 1, sources: [{ id: 'a', name: 'A', group: 'G', kind: 'image', url: 'https://example.org/a.jpg', access: 'direct', interval_s: 60 }] });
    expect(r.errors).toEqual([]);
    expect(r.catalog.sources[0].interval_s).toBe(60);
  });
  it('überspringt Einträge ohne Pflichtfeld und meldet sie', () => {
    const r = parseCatalog({ version: 1, sources: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B', group: 'G', kind: 'embed', url: 'https://example.org/b', access: 'embed_only' }] });
    expect(r.catalog.sources.map(s => s.id)).toEqual(['b']);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0]).toContain('a');
  });
  it('überspringt doppelte Kennungen', () => { /* zwei Einträge mit id 'a' → einer bleibt, ein Fehler */ });
  it('lehnt unbekannte Art und unbekannten Zugriff ab', () => { /* kind 'mjpeg' bzw. access 'open' → übersprungen, Fehler nennt das Feld */ });
  it('wirft bei falscher Version oder fehlender Liste', () => {
    expect(() => parseCatalog({ version: 2, sources: [] })).toThrow(/version/);
    expect(() => parseCatalog({ version: 1 })).toThrow(/sources/);
    expect(() => parseCatalog('x')).toThrow();
  });
  it('lehnt Adressen ab, die nicht mit http:// oder https:// beginnen', () => { /* url 'javascript:alert(1)' → übersprungen */ });
  ```

- [ ] **Step 3: Tests laufen lassen.** `npm test`. Erwartet: FAIL, `parseCatalog` fehlt.

- [ ] **Step 4: `parseCatalog` und `loadCatalog` in `src/catalog.ts` schreiben.** `loadCatalog` ruft `fetch(url, { cache: 'no-store' })`, wirft bei `!response.ok` einen Fehler, dessen Text die Adresse und den Statuscode enthält, und reicht das JSON an `parseCatalog`.

- [ ] **Step 5: Tests und Typprüfung.** `npm test && npm run typecheck`. Erwartet: PASS.

- [ ] **Step 6: Commit** `feat: Projektgerüst und Katalog-Parser`

---

### Task 3: Zeit- und Quellenhelfer

**Files:**
- Create: `src/time.ts`, `src/attribution.ts`
- Test: `test/time.test.ts`, `test/attribution.test.ts`

**Interfaces:**
- Consumes: `Source` aus Task 2.
- Produces:
  ```ts
  export function withCacheBuster(url: string, nowMs: number): string;
  export function isStale(lastOkMs: number | null, intervalS: number | undefined, nowMs: number): boolean;
  export function buildAttribution(sources: Source[]): string;
  ```

- [ ] **Step 1: Fehlschlagende Tests schreiben:**

  ```ts
  expect(withCacheBuster('https://example.org/a.jpg', 1000)).toBe('https://example.org/a.jpg?t=1000');
  expect(withCacheBuster('https://example.org/a.jpg?x=1', 1000)).toBe('https://example.org/a.jpg?x=1&t=1000');
  expect(isStale(null, 60, 0)).toBe(false);          // noch nie geladen ist „lädt“, nicht „veraltet“
  expect(isStale(0, 60, 120_000)).toBe(false);       // genau das Doppelte gilt noch
  expect(isStale(0, 60, 120_001)).toBe(true);        // älter als das Doppelte des Takts
  expect(isStale(0, undefined, 9e9)).toBe(false);    // ohne Takt nie veraltet
  expect(buildAttribution([a, b, a2])).toBe('Quelle A · Quelle B'); // a und a2 mit gleichem Text, Reihenfolge des ersten Auftretens
  expect(buildAttribution([ohne])).toBe('');
  ```

- [ ] **Step 2: Laufen lassen.** Erwartet: FAIL.
- [ ] **Step 3: Funktionen schreiben.** Trennzeichen in `buildAttribution` ist ` · `.
- [ ] **Step 4: Laufen lassen.** Erwartet: PASS.
- [ ] **Step 5: Commit** `feat: Helfer für Nachladen, Alter und Quellenzeile`

---

### Task 4: Kachel `tc-tile`

**Files:**
- Create: `src/tile.ts`
- Test: `test/tile.test.ts`

**Interfaces:**
- Consumes: `Source`, `withCacheBuster`, `isStale`.
- Produces: Element `tc-tile` mit den Eigenschaften `source: Source | undefined`, `missingId: string | undefined`, `expanded: boolean`. Es löst beim Antippen das Ereignis `tc-toggle` aus (`detail: { id: string }`, `bubbles` und `composed` gesetzt).

Verhalten je Art:
- `image`: `<img>`. Bei gesetztem `interval_s` wird alle `interval_s` Sekunden mit `withCacheBuster` neu geladen, sonst nur einmal. `load` setzt den Zeitpunkt des letzten Erfolgs und löscht den Fehlerzustand, `error` setzt den Fehlerzustand. Das neue Bild wird erst nach erfolgreichem Laden sichtbar, damit die Kachel nicht flackert.
- `embed`: `<iframe>` mit `loading="lazy"` und `referrerpolicy="no-referrer-when-downgrade"`. Kein Nachladen.
- `hls`: `<video muted autoplay playsinline>`, nativ wenn möglich, sonst hls.js. `error` setzt den Fehlerzustand.
- `access: 'blocked'`: keine Anfrage, Text „nicht einbindbar“.
- `missingId` gesetzt und `source` leer: Text „unbekannte Quelle: ID“.

Anzeige: unten der Name, rechts daneben der Takt in Klartext (`20 s`, `1 min`, `10 min`, `stündlich` ab 3600), bei `hls` das Schild „LIVE“. Im Fehlerzustand statt des Bildes der Name und „keine Verbindung“. Im veralteten Zustand (`isStale`) wird die Kachel mit `opacity: .5` gezeigt und trägt das Attribut `stale`. Die Altersprüfung läuft alle 10 Sekunden.

- [ ] **Step 1: Fehlschlagende Tests schreiben** (jsdom, `vi.useFakeTimers()`):
  - `image` mit `interval_s: 20`: nach dem ersten Rendern genau ein `<img>`; nach 20 s hat die angeforderte Adresse einen neuen `t`-Wert.
  - Ereignis `error` am Bild: Text enthält „keine Verbindung“ und den Namen.
  - Danach Ereignis `load` beim nächsten Nachladen: „keine Verbindung“ ist verschwunden. (Review Focus 5)
  - `image` mit `interval_s: 60`, ein `load`, dann 121 s ohne weiteres `load`: Attribut `stale` gesetzt.
  - `embed`: ein `<iframe>` mit der Adresse aus dem Katalog, kein Zeitgeber aktiv (`vi.getTimerCount()` zählt nur die Altersprüfung).
  - `access: 'blocked'`: weder `<img>` noch `<iframe>` noch `<video>`, Text „nicht einbindbar“.
  - `missingId: 'x'`: Text „unbekannte Quelle: x“.
  - Klick: Ereignis `tc-toggle` mit `detail.id`.
  - Nach `remove()` aus dem Dokument laufen keine Zeitgeber mehr.

- [ ] **Step 2: Laufen lassen.** Erwartet: FAIL.
- [ ] **Step 3: `tc-tile` schreiben.**
- [ ] **Step 4: Laufen lassen.** Erwartet: PASS.
- [ ] **Step 5: Commit** `feat: Kachel für Bild, Einbettung und Video`

---

### Task 5: Karte `traffic-card` mit Raster

**Files:**
- Create: `src/config.ts`, `src/traffic-card.ts`
- Test: `test/config.test.ts`, `test/traffic-card.test.ts`

**Interfaces:**
- Consumes: `loadCatalog`, `Source`, `tc-tile`, `buildAttribution`.
- Produces:
  ```ts
  export interface CardConfig {
    catalog_url: string;      // Pflicht
    title: string;            // Vorgabe 'Lagebild'
    subtitle: string;         // Vorgabe ''
    left: string[];           // Kennungen, höchstens 8 werden gezeigt
    right: string[];          // Kennungen, höchstens 8 werden gezeigt
  }
  export function parseConfig(raw: unknown): CardConfig;  // wirft mit deutschem Text, wenn catalog_url fehlt oder left/right keine Listen von Zeichenketten sind
  ```
  Element `traffic-card` mit `setConfig(config)`, Setter `hass` (wird gespeichert, in diesem Abschnitt nicht ausgewertet), `getCardSize()` gibt `12` zurück. Eintrag in `window.customCards` mit `type: 'traffic-card'`, `name: 'Traffic Card'`.

Aufbau des Bildschirms (Maße aus dem Mock, Entwurfsgröße 1280 × 1024, Innenabstand 14, Abstand zwischen Bändern 10):
- Kopfzeile 26 hoch: Titel, Untertitel, rechts Wochentag und Uhrzeit (jede Minute aktualisiert).
- Band „Fahrzeiten“ 88 hoch: in diesem Abschnitt ein leerer Rahmen mit dem Text „Fahrzeiten folgen“.
- Mittelteil, füllt den Rest: drei Spalten 388 / Rest / 388. Links und rechts je ein Raster 2 × 4 aus `tc-tile`, in der Mitte ein leerer Rahmen „Verkehrslage folgt“.
- Band „Infos“ 132 hoch: leerer Rahmen „Meldungen, Abfahrten, Rhein und Wetter folgen“.
- Quellenzeile: `buildAttribution` über alle gezeigten Quellen.

Die Karte zeichnet immer in 1280 × 1024 und skaliert das Ganze mit `transform: scale(min(Breite/1280, Höhe/1024))`, links oben verankert, neu berechnet über einen `ResizeObserver`.

Zustände: während des Ladens „Katalog wird geladen“. Schlägt `loadCatalog` fehl: „Katalog nicht ladbar: ADRESSE (GRUND)“ und alle 60 Sekunden ein neuer Versuch. Meldet `parseCatalog` übersprungene Einträge, stehen sie einmal in der Konsole (`console.warn`), nicht auf dem Bildschirm.

- [ ] **Step 1: Fehlschlagende Tests schreiben:**
  - `parseConfig({})` wirft, Text enthält `catalog_url`.
  - `parseConfig({ catalog_url: '/x', left: ['a'], right: [] })` setzt `title` auf `'Lagebild'`.
  - `parseConfig({ catalog_url: '/x', left: 'a', right: [] })` wirft, Text enthält `left`.
  - Karte mit gültigem Katalog (`fetch` gemockt) und `left: ['a','b']`: links acht Plätze, davon zwei `tc-tile` mit Quelle und sechs leere Plätze. (Review Focus 3)
  - `left` mit zehn Kennungen: genau acht `tc-tile`. (Review Focus 3)
  - `left: ['gibtsnicht']`: ein `tc-tile` mit `missingId === 'gibtsnicht'`. (Review Focus 3)
  - `fetch` antwortet mit 404: Text enthält „Katalog nicht ladbar“ und die Adresse; nach 60 s wird `fetch` ein zweites Mal aufgerufen. (Review Focus 1)
  - `fetch` liefert kein JSON: derselbe Zustand. (Review Focus 1)
  - Behälter 640 × 512: der berechnete Maßstab ist `0.5`; Behälter 1280 × 800: Maßstab `0.78125`. (Review Focus 4, Berechnung als eigene Funktion `fitScale(w: number, h: number): number` exportiert und getestet)
  - Die Quellenzeile enthält jede `attribution` der gezeigten Quellen genau einmal.
  - `hass` vor `setConfig` zu setzen wirft nicht.

- [ ] **Step 2: Laufen lassen.** Erwartet: FAIL.
- [ ] **Step 3: `parseConfig`, `fitScale` und `traffic-card` schreiben.**
- [ ] **Step 4: Laufen lassen.** `npm test && npm run typecheck`. Erwartet: PASS.
- [ ] **Step 5: Commit** `feat: Karte mit Raster, Katalogladen und Skalierung`

---

### Task 6: Kachel vergrößern

**Files:**
- Modify: `src/traffic-card.ts`
- Test: `test/traffic-card.test.ts`

**Interfaces:**
- Consumes: Ereignis `tc-toggle` aus Task 4.
- Produces: Eigenschaft `expandedId: string | null` an `traffic-card`.

Verhalten: `tc-toggle` einer Kachel setzt `expandedId` auf ihre Kennung. Die Kachel wird dann über dem Mittelteil in dessen voller Größe gezeigt, mit `expanded` gesetzt. Dasselbe Element wird umgehängt oder per CSS vergrößert, nicht neu erzeugt, damit ein Video nicht neu startet. `tc-toggle` derselben Kachel oder 30 Sekunden ohne weiteres Antippen setzen `expandedId` auf `null`. Antippen einer anderen Kachel wechselt direkt.

- [ ] **Step 1: Fehlschlagende Tests schreiben:**
  - `tc-toggle` mit `id: 'a'`: `expandedId === 'a'`, die Kachel hat `expanded`.
  - Zweites `tc-toggle` mit `'a'`: `expandedId === null`.
  - `tc-toggle` `'a'`, dann `'b'`: `expandedId === 'b'`.
  - `tc-toggle` `'a'`, dann 30 s: `expandedId === null`; nach 29 s noch `'a'`.
  - Das DOM-Element der Kachel ist vor und nach dem Vergrößern dasselbe Objekt.

- [ ] **Step 2: Laufen lassen.** Erwartet: FAIL.
- [ ] **Step 3: Umsetzen.**
- [ ] **Step 4: Laufen lassen.** Erwartet: PASS.
- [ ] **Step 5: Commit** `feat: Kachel durch Antippen vergrößern`

---

### Task 7: Build, Einbindung und Prüflisten

**Files:**
- Create: `hacs.json`, `dist/traffic-card.js`
- Modify: `README.md`

**Interfaces:**
- Consumes: alles Vorige.
- Produces: die Datei, die René nach Home Assistant kopiert.

- [ ] **Step 1: `npm run build`.** Erwartet: `dist/traffic-card.js` entsteht, eine Datei, ohne Warnungen über nicht aufgelöste Importe.
- [ ] **Step 2: `hacs.json`** mit `name: "Traffic Card"`, `filename: "traffic-card.js"`, `content_in_root: false`.
- [ ] **Step 3: README schreiben** mit diesen Teilen:
  - Probetest: `probe/index.html` und den eigenen `catalog.json` nach `/config/www/traffic-card/` kopieren, am Wandpanel `…/local/traffic-card/index.html` öffnen, Zusammenfassung notieren.
  - Einbindung: `dist/traffic-card.js` nach `/config/www/traffic-card/`, Ressource `/local/traffic-card/traffic-card.js` als JavaScript-Modul eintragen, Ansicht vom Typ `panel` mit der Karte anlegen. Beispielkonfiguration mit `catalog_url: /local/traffic-card/catalog.json` und je acht Platzhalter-Kennungen.
  - Katalogformat: Tabelle der Felder aus dem Entwurf, Abschnitt 7.2.
  - Prüfliste am Wandpanel: alle 16 Kacheln zeigen etwas oder „keine Verbindung“; nichts ist abgeschnitten; eine Stadtkamera wechselt binnen 20 Sekunden das Bild; eine Kachel lässt sich vergrößern und schließt nach 30 Sekunden; bei gezogenem Netzwerkkabel erscheinen Fehlerzustände und verschwinden nach dem Einstecken wieder; eine Quelle unter `http://` zeigt „keine Verbindung“ (Review Focus 2).
  - Hinweis: Das Repository enthält keinen echten Katalog.
- [ ] **Step 4: Gesamtlauf.** `npm test && npm run typecheck && npm run build`. Erwartet: alles grün, `git status` zeigt nur beabsichtigte Änderungen.
- [ ] **Step 5: Commit** `feat: Build, HACS-Datei und Anleitung`
