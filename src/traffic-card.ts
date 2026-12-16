import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { builtinCatalog } from './builtin';
import { loadCatalog, type Source } from './catalog';
import { DESIGN_HEIGHT, MAX_ROUTES, TILES_PER_SIDE, fitScale, parseConfig, sideGrid, type CardConfig, type RouteConfig } from './config';
import { loadNotices, nearNotices, roadStates, type Notice } from './info';
import { compareToUsual, usualMinutes, type StatisticRow, type UsualComparison } from './usual';
import { leaveBy, overallStatus } from './status';
import { discoverRoutes, median, summarizeRoute, type EntityStates, type RouteSummary } from './travel';
import './tile';

const RETRY_MS = 60_000;
const CLOCK_MS = 5_000;
const EXPAND_MS = 30_000;
/** Läuft vergrößert eine Live-Quelle, bleibt sie länger offen. */
const EXPAND_LIVE_MS = 300_000;
const INFO_MS = 300_000;
const USUAL_MS = 3_600_000;
const USUAL_DAYS = 29;
const MAX_NOTICES = 4;
const TOGGLE_KEY = 'traffic-card-toggle';

function readStoredToggle(): string | null {
  try {
    return localStorage.getItem(TOGGLE_KEY);
  } catch {
    return null;
  }
}

function storeToggle(name: string | null): void {
  try {
    if (name === null) localStorage.removeItem(TOGGLE_KEY);
    else localStorage.setItem(TOGGLE_KEY, name);
  } catch {
    // Ohne Speicher gilt die Wahl nur bis zum Neuladen.
  }
}
const clockFormat = new Intl.DateTimeFormat('de-DE', { weekday: 'long', hour: '2-digit', minute: '2-digit' });

@customElement('traffic-card')
export class TrafficCard extends LitElement {
  /** Kennung der vergrößert gezeigten Quelle, sonst null. */
  @property({ attribute: false }) expandedId: string | null = null;

  @state() private config?: CardConfig;
  @state() private sources?: Map<string, Source>;
  @state() private loadError = '';
  @state() private scale = 1;
  @state() private clock = clockFormat.format(new Date());
  @state() private mapIndex = 0;
  /** undefined, solange der erste Abruf läuft. */
  @state() private notices?: Notice[] | null;
  private infoTimer?: ReturnType<typeof setInterval>;
  /** Übliche Fahrzeit je Sensor für die laufende Stunde, aus dem Verlauf von Home Assistant. */
  @state() private usual = new Map<string, number>();
  private usualTimer?: ReturnType<typeof setInterval>;
  private usualState: 'idle' | 'loading' | 'done' = 'idle';
  private infoRun = 0;
  @state() private activeToggle: string | null = readStoredToggle();
  /** Wird nur ersetzt, wenn sich eine angezeigte Fahrzeit ändert; spart Neuzeichnen bei jedem Zustandswechsel in HA. */
  @state() private travel: RouteSummary[] = [];
  private travelKey = '';
  /** Eingetragene Strecken, sonst die in Home Assistant gefundenen Waze-Sensoren. */
  private routes: RouteConfig[] = [];
  private routeKey = '';

  private _hass: unknown;
  private loadRun = 0;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private expandTimer?: ReturnType<typeof setTimeout>;
  private clockTimer?: ReturnType<typeof setInterval>;
  private resizeObserver?: ResizeObserver;
  private readonly onResize = () => this.measure();

  static override styles = css`
    :host {
      --tc-bg: #0b0e11;
      --tc-panel: #14171a;
      --tc-text: #e8eaed;
      --tc-muted: #9aa0a6;
      --tc-faint: #6b7280;
      --tc-line: #2f353c;
      --tc-soft-line: #22272d;
      --tc-accent: #2b6cb0;
      --tc-warn: #f59e0b;
      --tc-bad: #f87171;
      --tc-good: #4ade80;
      display: block;
      position: relative;
      overflow: hidden;
      background: var(--tc-bg);
    }
    :host([theme='light']) {
      --tc-bg: #eef0f3;
      --tc-panel: #ffffff;
      --tc-text: #111827;
      --tc-muted: #4b5563;
      --tc-faint: #6b7280;
      --tc-line: #c5cad1;
      --tc-soft-line: #d8dce1;
      --tc-accent: #1d4ed8;
      --tc-warn: #b45309;
      --tc-bad: #b91c1c;
      --tc-good: #15803d;
    }
    .stage.no-info {
      grid-template-rows: 26px 88px minmax(0, 1fr);
    }
    .info {
      display: grid;
      min-height: 0;
    }
    .flines {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      column-gap: 24px;
    }
    .field {
      display: flex;
      flex-direction: column;
      gap: 3px;
      padding: 8px 10px;
      background: var(--tc-panel);
      border-radius: 6px;
      min-width: 0;
      overflow: hidden;
    }
    .flabel {
      font-size: 11px;
      color: var(--tc-muted);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .fsub,
    .fline {
      font-size: 12px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .fsub,
    .fnone {
      color: var(--tc-muted);
    }
    .roads {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin: 2px 0 4px;
    }
    .road {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 3px 10px;
      border-radius: 12px;
      font-size: 12px;
      border: 1px solid var(--tc-good);
      color: var(--tc-text);
    }
    .road b {
      font-weight: 600;
    }
    .road .rl {
      color: var(--tc-good);
    }
    .road.meldung,
    .road.zaeh {
      border-color: var(--tc-warn);
    }
    .road.meldung .rl,
    .road.zaeh .rl {
      color: var(--tc-warn);
    }
    .road.stau,
    .road.gesperrt {
      border-color: var(--tc-bad);
    }
    .road.stau .rl,
    .road.gesperrt .rl {
      color: var(--tc-bad);
    }
    .fline::before {
      content: '●';
      margin-right: 6px;
      color: var(--tc-warn);
    }
    .fline.warning::before {
      color: var(--tc-bad);
    }
    .stage {
      position: absolute;
      left: 0;
      top: 0;
      width: 1280px;
      height: 1024px;
      box-sizing: border-box;
      padding: 14px;
      transform-origin: 0 0;
      display: grid;
      grid-template-rows: 26px 88px minmax(0, 1fr) 108px;
      gap: 10px;
      color: var(--tc-text);
      font: 13px/1.25 system-ui, sans-serif;
    }
    header {
      display: flex;
      align-items: baseline;
      gap: 10px;
    }
    header .title {
      font-size: 19px;
      font-weight: 600;
    }
    header .subtitle {
      color: var(--tc-muted);
    }
    .status {
      flex: 1;
      min-width: 0;
      display: flex;
      align-items: center;
      align-self: center;
      gap: 6px;
      font-weight: 600;
      white-space: nowrap;
      overflow: hidden;
    }
    .status .dot {
      flex: none;
      width: 11px;
      height: 11px;
      border-radius: 50%;
      background: var(--tc-good);
    }
    .status.warn .dot {
      background: var(--tc-warn);
    }
    .status.bad .dot {
      background: var(--tc-bad);
    }
    .sreason {
      font-weight: 400;
      color: var(--tc-muted);
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .rhead {
      display: flex;
      gap: 6px;
      min-width: 0;
    }
    .rhead .rname {
      flex: 1;
      min-width: 0;
    }
    .rleave {
      flex: none;
      font-size: 11px;
      color: var(--tc-muted);
    }
    .rleave.soon {
      color: var(--tc-warn);
      font-weight: 600;
    }
    .rleave.late {
      color: var(--tc-bad);
      font-weight: 600;
    }
    button.toggle {
      align-self: center;
      padding: 3px 12px;
      border: 1px solid var(--tc-line);
      border-radius: 12px;
      background: transparent;
      color: var(--tc-muted);
      font: inherit;
      font-size: 12px;
      cursor: pointer;
    }
    button.toggle[aria-pressed='true'] {
      background: var(--tc-accent);
      border-color: var(--tc-accent);
      color: #fff;
    }
    header .clock {
      font-variant-numeric: tabular-nums;
    }
    .frame {
      display: flex;
      align-items: center;
      justify-content: center;
      border: 1px dashed var(--tc-line);
      border-radius: 6px;
      color: var(--tc-faint);
      min-height: 0;
    }
    .mid {
      display: grid;
      grid-template-columns: 388px minmax(0, 1fr) 388px;
      gap: 10px;
      min-height: 0;
    }
    .side {
      display: grid;
      grid-template-columns: repeat(var(--cols, 2), minmax(0, 1fr));
      grid-template-rows: repeat(var(--rows, 4), minmax(0, 1fr));
      gap: 6px;
      min-height: 0;
    }
    .slot {
      min-width: 0;
      min-height: 0;
    }
    .slot.empty {
      border: 1px dashed var(--tc-soft-line);
      border-radius: 6px;
    }
    .mid {
      position: relative;
    }
    tc-tile {
      width: 100%;
      height: 100%;
    }
    tc-tile[expanded] {
      position: absolute;
      inset: 0;
      width: auto;
      height: auto;
      z-index: 2;
      font-size: 15px;
    }
    .travel {
      display: grid;
      grid-auto-flow: column;
      grid-auto-columns: minmax(0, 1fr);
      gap: 10px;
      min-height: 0;
    }
    .route {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      padding: 7px 10px;
      background: var(--tc-panel);
      border-radius: 6px;
      min-width: 0;
    }
    .rname,
    .rsub {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .rname {
      font-weight: 600;
    }
    .rtime {
      font-size: 30px;
      line-height: 1;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
    .rtime span {
      font-size: 13px;
      font-weight: 400;
      color: var(--tc-muted);
    }
    .rtime span.rdiff {
      margin-left: 6px;
      padding: 1px 6px;
      border-radius: 9px;
      font-size: 12px;
      font-weight: 600;
      color: var(--tc-muted);
      border: 1px solid var(--tc-line);
    }
    .rtime span.rdiff.warn {
      color: var(--tc-warn);
      border-color: var(--tc-warn);
    }
    .rtime span.rdiff.bad {
      color: #fff;
      background: var(--tc-bad);
      border-color: var(--tc-bad);
    }
    .rtime span.rdiff.good {
      color: var(--tc-good);
      border-color: var(--tc-good);
    }
    .rsub {
      font-size: 11px;
      color: var(--tc-muted);
    }
    .center {
      position: relative;
      min-width: 0;
      min-height: 0;
    }
    .maphint {
      position: absolute;
      top: 6px;
      right: 8px;
      padding: 2px 6px;
      border-radius: 4px;
      background: rgba(0, 0, 0, 0.6);
      font-size: 10px;
      color: #cfd3d7;
      pointer-events: none;
    }
  `;

  set hass(value: unknown) {
    this._hass = value;
    this.applyTheme();
    this.updateTravel();
    if (this.usualState === 'idle' && this.isConnected) void this.loadUsual();
  }
  get hass(): unknown {
    return this._hass;
  }

  setConfig(raw: unknown): void {
    this.config = parseConfig(raw);
    this.mapIndex = 0;
    this.usualState = 'idle';
    this.usual = new Map();
    this.applyTheme();
    this.updateTravel();
    if (this.isConnected) this.startInfo();
    this.setExpanded(null);
    if (this.isConnected) this.load();
  }

  static getStubConfig(): Record<string, unknown> {
    return { title: 'Lagebild' };
  }

  getCardSize(): number {
    return 12;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.clockTimer = setInterval(() => {
      this.clock = clockFormat.format(new Date());
      this.updateTravel();
    }, CLOCK_MS);
    window.addEventListener('resize', this.onResize);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(this.onResize);
      this.resizeObserver.observe(this);
    }
    this.usualTimer = setInterval(() => void this.loadUsual(), USUAL_MS);
    void this.loadUsual();
    this.measure();
    if (this.config) this.load();
    this.startInfo();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.loadRun++;
    this.expandedId = null;
    clearTimeout(this.retryTimer);
    clearTimeout(this.expandTimer);
    clearInterval(this.clockTimer);
    clearInterval(this.infoTimer);
    clearInterval(this.usualTimer);
    this.infoTimer = this.usualTimer = undefined;
    this.usualState = 'idle';
    this.infoRun++;
    this.retryTimer = this.expandTimer = this.clockTimer = undefined;
    window.removeEventListener('resize', this.onResize);
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
  }

  /** Breite der Karte und die Höhe bis zum unteren Fensterrand bestimmen den Maßstab. */
  private measure(): void {
    const top = this.getBoundingClientRect().top;
    this.scale = fitScale(this.clientWidth, window.innerHeight - Math.max(top, 0));
    this.style.height = `${DESIGN_HEIGHT * this.scale}px`;
  }

  private async load(): Promise<void> {
    if (!this.config) return;
    const url = this.config.catalog_url;
    const run = ++this.loadRun;
    clearTimeout(this.retryTimer);
    this.retryTimer = undefined;
    try {
      const { catalog, errors } = url === undefined ? builtinCatalog() : await loadCatalog(url);
      if (run !== this.loadRun) return;
      if (errors.length > 0) console.warn(`traffic-card: ${errors.length} Katalogeinträge übersprungen`, errors);
      this.sources = new Map(catalog.sources.map((s) => [s.id, s]));
      this.loadError = '';
    } catch (err) {
      if (run !== this.loadRun) return;
      const message = err instanceof Error ? err.message : String(err);
      const where = url ?? 'mitgelieferter Katalog';
      const reason = message.startsWith(`${where}: `) ? message.slice(where.length + 2) : message;
      this.loadError = `Katalog nicht ladbar: ${where} (${reason})`;
      this.retryTimer = setTimeout(() => void this.load(), RETRY_MS);
    }
  }

  /** Holt die stündlichen Mittelwerte der letzten vier Wochen; ohne Verlauf bleibt der Vergleich einfach weg. */
  private async loadUsual(): Promise<void> {
    const config = this.config;
    const hass = this._hass as { callWS?: (message: Record<string, unknown>) => Promise<unknown> } | undefined;
    const ids = [...new Set(this.routes.flatMap((r) => r.entities))];
    if (!config || typeof hass?.callWS !== 'function' || ids.length === 0 || this.usualState === 'loading') return;
    this.usualState = 'loading';
    const now = new Date();
    try {
      const result = (await hass.callWS({
        type: 'recorder/statistics_during_period',
        start_time: new Date(now.getTime() - USUAL_DAYS * 86_400_000).toISOString(),
        end_time: now.toISOString(),
        statistic_ids: ids,
        period: 'hour',
        types: ['mean'],
      })) as Record<string, StatisticRow[] | undefined> | null;
      if (config !== this.config) return;
      const usual = new Map<string, number>();
      for (const id of ids) {
        const value = usualMinutes(result?.[id], now);
        if (value !== null) usual.set(id, value);
      }
      this.usual = usual;
    } catch {
      this.usual = new Map();
    } finally {
      if (config === this.config && this.isConnected) this.usualState = 'done';
    }
  }

  private applyTheme(): void {
    const wanted = this.config?.theme ?? 'auto';
    const haDark = (this._hass as { themes?: { darkMode?: boolean } } | undefined)?.themes?.darkMode;
    this.setAttribute('theme', wanted === 'auto' ? (haDark === false ? 'light' : 'dark') : wanted);
  }

  private startInfo(): void {
    clearInterval(this.infoTimer);
    this.infoTimer = undefined;
    if (!this.config?.info) return;
    void this.refreshInfo();
    this.infoTimer = setInterval(() => void this.refreshInfo(), INFO_MS);
  }

  private async refreshInfo(): Promise<void> {
    const config = this.config;
    if (!config) return;
    const run = ++this.infoRun;
    const notices = await loadNotices((url) => fetch(url, { cache: 'no-store' }), config.roads);
    if (run === this.infoRun) this.notices = notices;
  }

  /** Standort aus Home Assistant (Einstellungen → System → Allgemein). */
  private home(): { lat: number; lon: number } | null {
    const c = (this._hass as { config?: { latitude?: unknown; longitude?: unknown } } | undefined)?.config;
    const lat = Number(c?.latitude);
    const lon = Number(c?.longitude);
    return c?.latitude !== undefined && Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null;
  }

  /** Meldungen im Umkreis des Standorts; undefined beim Laden, null ohne Verbindung. */
  private nearby(): Notice[] | null | undefined {
    const notices = this.notices;
    if (!notices || !this.config) return notices;
    return nearNotices(notices, this.home(), this.config.radius_km);
  }

  private renderInfo(config: CardConfig) {
    const notices = this.nearby();
    const roads = notices
      ? html`<div class="roads">
          ${roadStates(config.roads, notices).map((r) => html`<span class="road ${r.level}"><b>${r.road}</b><span class="rl">${r.label}</span></span>`)}
        </div>`
      : nothing;
    const body =
      notices === undefined
        ? html`<div class="fnone">lädt</div>`
        : notices === null
          ? html`<div class="fnone">nicht erreichbar</div>`
          : notices.length === 0
            ? html`<div class="fnone">keine Meldungen im Umkreis von ${config.radius_km} km</div>`
            : html`<div class="flines">
                ${notices.slice(0, MAX_NOTICES).map((n) => html`<div class="fline ${n.kind}">${[n.title, n.detail].filter((t) => t !== '').join(' · ')}</div>`)}
              </div>
              ${notices.length > MAX_NOTICES ? html`<div class="fsub">+${notices.length - MAX_NOTICES} weitere</div>` : nothing}`;
    return html`<div class="info"><div class="field meldungen"><div class="flabel">Autobahnen in der Nähe</div>${roads}${body}</div></div>`;
  }

  private updateTravel(): void {
    const states = (this._hass as { states?: EntityStates } | undefined)?.states;
    const configured = this.config?.routes ?? [];
    const routes = (configured.length > 0 ? configured : this.config ? discoverRoutes(states, this.config.route_order, this.config.route_hide) : []).slice(0, MAX_ROUTES);
    const routeKey = JSON.stringify(routes);
    if (routeKey !== this.routeKey) {
      this.routeKey = routeKey;
      this.routes = routes;
      this.travelKey = '';
    }
    const travel = routes.map((r) => summarizeRoute(states, r.entities, Date.now()));
    const key = JSON.stringify(travel);
    if (key === this.travelKey) return;
    this.travelKey = key;
    this.travel = travel;
  }

  /** Die gerade gezeigten Kennungen je Seite; ein aktiver Umschalter ersetzt seine Seiten. */
  private sides(config: CardConfig): { left: string[]; right: string[] } {
    const toggle = config.toggles.find((t) => t.name === this.activeToggle);
    return { left: this.shown(toggle?.left ?? config.left), right: this.shown(toggle?.right ?? config.right) };
  }

  private onToggleButton(name: string): void {
    this.activeToggle = this.activeToggle === name ? null : name;
    storeToggle(this.activeToggle);
    this.setExpanded(null);
  }

  private onMapToggle(event: Event): void {
    event.stopPropagation();
    const count = this.config?.map.length ?? 0;
    if (count > 1) this.mapIndex = (this.mapIndex + 1) % count;
  }

  /** Übliche Fahrzeit der Strecke (Median über ihre Sensoren) und die Einordnung der aktuellen dagegen. */
  private compareRoute(route: RouteConfig, summary: RouteSummary | undefined): { usual: number | null; compared: UsualComparison | null } {
    const usual = median(route.entities.map((id) => this.usual.get(id)).filter((v): v is number => v !== undefined));
    const minutes = summary?.minutes ?? null;
    return { usual, compared: minutes !== null && usual !== null ? compareToUsual(minutes, Math.round(usual)) : null };
  }

  private renderStatus() {
    const routes = this.routes.flatMap((route, index) => {
      const { compared } = this.compareRoute(route, this.travel[index]);
      return compared ? [{ name: route.name, level: compared.level, label: compared.label }] : [];
    });
    const status = overallStatus({
      routes,
      notices: this.nearby() ?? [],
    });
    const reasons = status.reasons.slice(0, 2).join(' · ');
    return html`<span class="status ${status.level}"><span class="dot"></span>${status.label}${reasons ? html`<span class="sreason"> · ${reasons}</span>` : nothing}</span>`;
  }

  private renderTravel() {
    const routes = this.routes;
    if (routes.length === 0) {
      return html`<div class="travel frame">Noch keine Strecken eingerichtet: In Home Assistant „Waze Travel Time“ hinzufügen, die Karte findet die Sensoren von selbst.</div>`;
    }
    return html`
      <div class="travel">
        ${routes.map((route, index) => {
          const s = this.travel[index];
          const has = s !== undefined && s.minutes !== null;
          const spread = has && s.count > 1 && s.min !== s.max ? `${s.min}–${s.max}` : '';
          const { usual, compared } = this.compareRoute(route, s);
          const leave = has && route.arrive !== '' ? leaveBy(route.arrive, s.minutes as number, new Date()) : null;
          return html`
            <div class="route">
              <div class="rhead">
                <div class="rname">${route.name}</div>
                ${leave ? html`<div class="rleave ${leave.state}">${leave.state === 'late' ? 'zu spät für' : 'los bis'} ${leave.state === 'late' ? route.arrive : leave.time}</div>` : nothing}
              </div>
              <div class="rtime">
                ${has ? html`${s.minutes} <span>min</span>` : html`<span>keine Daten</span>`}
                ${compared ? html`<span class="rdiff ${compared.level}">${compared.label}</span>` : nothing}
              </div>
              <div class="rsub">${[route.via, compared && usual !== null ? `üblich ${Math.round(usual)}` : '', spread].filter((t) => t !== '').join(' · ')}</div>
            </div>
          `;
        })}
      </div>
    `;
  }

  private renderCenter(config: CardConfig) {
    const id = config.map[this.mapIndex % Math.max(config.map.length, 1)];
    const source = id === undefined ? undefined : this.sources?.get(id);
    if (!source) return html`<div class="frame">Verkehrslage folgt</div>`;
    return html`
      <div class="center" @tc-toggle=${this.onMapToggle}>
        <tc-tile .source=${source}></tc-tile>
        ${config.map.length > 1 ? html`<div class="maphint">antippen: nächste Karte</div>` : nothing}
      </div>
    `;
  }

  private setExpanded(id: string | null): void {
    clearTimeout(this.expandTimer);
    this.expandTimer = undefined;
    this.expandedId = id;
    const live = id !== null && this.sources?.get(id)?.live !== undefined;
    if (id !== null) this.expandTimer = setTimeout(() => this.setExpanded(null), live ? EXPAND_LIVE_MS : EXPAND_MS);
  }

  private onToggle(event: Event): void {
    const raw = (event as CustomEvent<{ id: string }>).detail.id;
    // Die Live-Fassung meldet ihre eigene Kennung; gemeint ist die Kachel, zu der sie gehört.
    const id = [...(this.sources?.values() ?? [])].find((s) => s.live === raw && s.id === this.expandedId)?.id ?? raw;
    const source = this.sources?.get(id);
    if (!source || source.access === 'blocked') return;
    this.setExpanded(this.expandedId === id ? null : id);
  }

  private shown(ids: string[]): string[] {
    return ids.slice(0, TILES_PER_SIDE);
  }

  private renderSide(name: 'left' | 'right', ids: string[], expandable: boolean) {
    const shown = this.shown(ids);
    const expandedIndex = expandable && this.expandedId !== null ? shown.indexOf(this.expandedId) : -1;
    const grid = sideGrid(shown.length);
    const empty = Array.from({ length: grid.cols * grid.rows - shown.length });
    return html`
      <div class="side ${name}" style="--cols: ${grid.cols}; --rows: ${grid.rows}">
        ${shown.map((id, index) => {
          const own = this.sources?.get(id);
          const live = index === expandedIndex && own?.live !== undefined ? this.sources?.get(own.live) : undefined;
          const source = live ?? own;
          return html`<div class="slot">
            <tc-tile
              .source=${source}
              .missingId=${source ? undefined : id}
              .expanded=${index === expandedIndex}
              .linkCloseS=${this.config?.link_close_s ?? 45}
            ></tc-tile>
          </div>`;
        })}
        ${empty.map(() => html`<div class="slot empty"></div>`)}
      </div>
    `;
  }

  private renderMid(config: CardConfig) {
    if (this.loadError) return html`<div class="frame">${this.loadError}</div>`;
    if (!this.sources) return html`<div class="frame">Katalog wird geladen</div>`;
    const { left, right } = this.sides(config);
    const inLeft = this.expandedId !== null && left.includes(this.expandedId);
    return html`
      <div class="mid" @tc-toggle=${this.onToggle}>
        ${this.renderSide('left', left, true)}
        ${this.renderCenter(config)}
        ${this.renderSide('right', right, !inLeft)}
      </div>
    `;
  }

  protected override render() {
    const config = this.config;
    if (!config) return nothing;
    return html`
      <div class="stage ${config.info ? '' : 'no-info'}" style="transform: scale(${this.scale})">
        <header>
          <span class="title">${config.title}</span>
          <span class="subtitle">${config.subtitle}</span>
          ${this.renderStatus()}
          ${config.toggles.map(
            (t) => html`<button
              class="toggle"
              aria-pressed=${this.activeToggle === t.name ? 'true' : 'false'}
              @click=${() => this.onToggleButton(t.name)}
            >
              ${t.name}
            </button>`,
          )}
          <span class="clock">${this.clock}</span>
        </header>
        ${this.renderTravel()}
        ${this.renderMid(config)}
        ${config.info ? this.renderInfo(config) : nothing}
      </div>
    `;
  }
}

interface CustomCardEntry {
  type: string;
  name: string;
  description?: string;
}
const registry = window as unknown as { customCards?: CustomCardEntry[] };
registry.customCards = registry.customCards ?? [];
if (!registry.customCards.some((c) => c.type === 'traffic-card')) {
  registry.customCards.push({
    type: 'traffic-card',
    name: 'Traffic Card',
    description: 'Verkehrs-Lagebild aus Webcams und Streams für das Wandpanel',
  });
}

declare global {
  interface HTMLElementTagNameMap {
    'traffic-card': TrafficCard;
  }
}
