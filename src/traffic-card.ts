import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { builtinCatalog } from './builtin';
import { loadCatalog, type Source } from './catalog';
import { DESIGN_HEIGHT, MAX_ROUTES, TILES_PER_SIDE, fitScale, parseConfig, sideGrid, type CardConfig, type RouteConfig } from './config';
import { loadNotices, nearNotices, roadStates, type Notice } from './info';
import { compareToUsual, usualMinutes, type StatisticRow, type UsualComparison } from './usual';
import { leaveBy, overallStatus } from './status';
import { discoverRoutes, median, summarizeRoute, type EntityStates, type RouteSummary } from './travel';
import { loadPlanned, nearPlanned, plannedLabel, type Planned } from './planned';
import { loadRiver, riverLabel, type River } from './river';
import { findTicker, tickerAge, tickerFresh, type TickerItem } from './ticker';
import { WEEK_DAYS, WEEK_HOURS, weekGrid, weekShade } from './week';
import { KEEP_MS, addSample, laterHint, parseHistory, routeRoads, trendOf, type Sample } from './trend';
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
/** So lange bleibt eine Kachel ohne Bild ausgeblendet, danach versucht sie es neu. */
const HIDE_MS = 300_000;
const RIVER_MS = 900_000;
const PLANNED_EVERY = 6;
const MAX_PLANNED = 2;
const ROAD_RANK = ['frei', 'meldung', 'zaeh', 'stau', 'gesperrt'];
const TREND_ARROW = { up: '↗', down: '↘', flat: '→' } as const;
const TREND_TITLE = { up: 'wird länger', down: 'wird kürzer', flat: 'bleibt gleich' } as const;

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
const clockFormat = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });
const dayFormat = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'numeric' });
/** Auto von vorn (mdi:car), Zeichen der Kopfkarte. */
const CAR_PATH =
  'M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.21.42-1.42 1.01L3 12v8c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h12v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-8l-2.08-5.99zM6.5 16c-.83 0-1.5-.67-1.5-1.5S5.67 13 6.5 13s1.5.67 1.5 1.5S7.33 16 6.5 16zm11 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zM5 11l1.5-4.5h11L19 11H5z';

@customElement('traffic-card')
export class TrafficCard extends LitElement {
  /** Kennung der vergrößert gezeigten Quelle, sonst null. */
  @property({ attribute: false }) expandedId: string | null = null;

  @state() private config?: CardConfig;
  @state() private sources?: Map<string, Source>;
  @state() private loadError = '';
  @state() private scale = 1;
  @state() private clock = clockFormat.format(new Date());
  @state() private day = dayFormat.format(new Date());
  @state() private mapIndex = 0;
  /** undefined, solange der erste Abruf läuft. */
  @state() private notices?: Notice[] | null;
  private infoTimer?: ReturnType<typeof setInterval>;
  /** Geplante Sperrungen der nächsten Tage; undefined beim Laden, null ohne Verbindung. */
  @state() private planned?: Planned[] | null;
  private plannedRun = 0;
  @state() private river?: River | null;
  private riverTimer?: ReturnType<typeof setInterval>;
  @state() private ticker: TickerItem | null = null;
  /** Stündliche Mittelwerte der letzten Wochen je Sensor, für die Wochenübersicht. */
  private stats = new Map<string, StatisticRow[]>();
  @state() private weekIndex: number | null = null;
  private weekTimer?: ReturnType<typeof setTimeout>;
  /** Übliche Fahrzeit je Sensor für die laufende Stunde, aus dem Verlauf von Home Assistant. */
  @state() private usual = new Map<string, number>();
  private usualTimer?: ReturnType<typeof setInterval>;
  private usualState: 'idle' | 'loading' | 'done' = 'idle';
  /** Übliche Fahrzeit je Sensor für die nächste Stunde. */
  @state() private usualNext = new Map<string, number>();
  /** Letzte Messwerte je Sensor für die Tendenz. */
  private samples = new Map<string, Sample[]>();
  private historyKey = '';
  /** Kacheln ohne Bild seit diesem Zeitpunkt; sie machen eine Weile Platz. */
  @state() private failedAt = new Map<string, number>();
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
      --bg: #f2f4f6;
      --card: #ffffff;
      --inner: #eef1f4;
      --line: #d9dfe5;
      --text: #16202a;
      --muted: #55626e;
      --border: #b5c0ca;
      --accent: #f2b544;
      --good: #1e9e7a;
      --warn: #c98a00;
      --bad: #d64545;
      --rain: #3d8fe6;
      --cam: #0b1015;
      display: block;
      position: relative;
      overflow: hidden;
      background: var(--bg);
      font-family: Inter, Roboto, system-ui, sans-serif;
    }
    :host([theme='dark']) {
      --bg: #0f1418;
      --card: #182028;
      --inner: #1f2933;
      --line: #26313b;
      --text: #e8eef2;
      --muted: #9aa8b4;
      --border: #33414d;
      --good: #5fd4b1;
      --warn: #f2b544;
      --bad: #ff6b6b;
      --rain: #6cb6ff;
    }
    * {
      box-sizing: border-box;
    }
    .stage {
      position: absolute;
      left: 0;
      top: 0;
      width: 1280px;
      height: 1024px;
      padding: 16px;
      transform-origin: 0 0;
      display: grid;
      grid-template-rows: 112px 138px minmax(0, 1fr) 148px;
      gap: 12px;
      background: var(--bg);
      color: var(--text);
      font-size: 13px;
      line-height: 1.3;
    }
    .stage.no-info {
      grid-template-rows: 112px 138px minmax(0, 1fr);
    }
    .card {
      background: var(--card);
      border-radius: 12px;
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      min-width: 0;
      min-height: 0;
      overflow: hidden;
      position: relative;
    }
    h2 {
      margin: 0;
      font-size: 11.5px;
      font-weight: 700;
      letter-spacing: 1px;
      text-transform: uppercase;
      color: var(--muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .hd {
      display: flex;
      align-items: center;
      gap: 10px;
      min-height: 28px;
    }
    .hd .r {
      margin-left: auto;
      white-space: nowrap;
      font-size: 12.5px;
      color: var(--muted);
    }
    .tabs {
      display: flex;
      gap: 5px;
    }
    button.tab {
      height: 28px;
      padding: 0 11px;
      border-radius: 999px;
      border: 1.5px solid var(--border);
      background: transparent;
      font: inherit;
      font-size: 12px;
      font-weight: 600;
      color: var(--text);
      white-space: nowrap;
      cursor: pointer;
    }
    button.tab[aria-pressed='true'] {
      background: var(--text);
      color: var(--card);
      border-color: var(--text);
    }

    /* Kopf, gleich gebaut wie bei Kamera- und Wetterkarte */
    header.head {
      flex-direction: row;
      align-items: center;
      gap: 22px;
      padding: 18px 24px;
    }
    .badge {
      width: 64px;
      height: 64px;
      border-radius: 16px;
      display: grid;
      place-items: center;
      flex: none;
      background: color-mix(in srgb, var(--good) 15%, transparent);
      color: var(--good);
    }
    .badge svg {
      width: 38px;
      height: 38px;
      fill: currentColor;
    }
    header.head[data-level='warn'] .badge {
      background: color-mix(in srgb, var(--warn) 18%, transparent);
      color: var(--warn);
    }
    header.head[data-level='bad'] .badge {
      background: color-mix(in srgb, var(--bad) 16%, transparent);
      color: var(--bad);
    }
    .status {
      flex: 1;
      min-width: 0;
    }
    .ttl {
      font-size: 30px;
      font-weight: 800;
      letter-spacing: -0.5px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .status.bad .ttl {
      color: var(--bad);
    }
    .sub {
      font-size: 14px;
      color: var(--muted);
      margin-top: 4px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .now {
      flex: none;
      display: flex;
      align-items: center;
      gap: 18px;
      min-width: 300px;
      height: 76px;
      background: var(--inner);
      border-radius: 10px;
      padding: 8px 16px;
    }
    .now .when {
      flex: 1;
    }
    .river {
      padding-right: 18px;
      border-right: 1.5px solid var(--line);
    }
    .river .rv {
      display: flex;
      align-items: baseline;
      gap: 6px;
      font-size: 24px;
      font-weight: 800;
      line-height: 1.25;
      font-variant-numeric: tabular-nums;
    }
    .river .trend {
      font-size: 18px;
    }
    .river .trend.up,
    .river.high .rv {
      color: var(--rain);
    }
    .river .trend.down {
      color: var(--muted);
    }
    .now h2 {
      font-size: 11px;
    }
    .clock {
      font-size: 30px;
      font-weight: 800;
      line-height: 1.1;
      font-variant-numeric: tabular-nums;
    }
    .now .tabs {
      flex-direction: column;
      align-items: flex-end;
    }

    /* Fahrzeiten */
    .travel {
      display: grid;
      grid-auto-flow: column;
      grid-auto-columns: minmax(0, 1fr);
      gap: 10px;
      flex: 1;
      min-height: 0;
    }
    .route {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      padding: 8px 12px;
      background: var(--inner);
      border-radius: 10px;
      min-width: 0;
    }
    .rhead {
      display: flex;
      gap: 6px;
      min-width: 0;
    }
    .rname,
    .rsub {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .rname {
      flex: 1;
      min-width: 0;
      font-size: 13.5px;
      font-weight: 600;
    }
    .rleave {
      flex: none;
      font-size: 11.5px;
      color: var(--muted);
    }
    .rleave.soon {
      color: var(--warn);
      font-weight: 700;
    }
    .rleave.late {
      color: var(--bad);
      font-weight: 700;
    }
    .rtime {
      display: flex;
      align-items: baseline;
      gap: 4px;
      font-size: 28px;
      line-height: 1;
      font-weight: 800;
      font-variant-numeric: tabular-nums;
    }
    .rtime span {
      font-size: 13px;
      font-weight: 400;
      color: var(--muted);
    }
    .trend {
      font-style: normal;
      font-size: 20px;
      font-weight: 700;
      color: var(--muted);
    }
    .trend.up {
      color: var(--bad);
    }
    .trend.down {
      color: var(--good);
    }
    .rbetter {
      color: var(--good);
      font-weight: 700;
    }
    .route.hit {
      box-shadow: inset 0 0 0 2px var(--warn);
    }
    .route.hit.stau,
    .route.hit.gesperrt {
      box-shadow: inset 0 0 0 2px var(--bad);
    }
    .ralert {
      flex: none;
      padding: 1px 7px;
      border-radius: 20px;
      font-size: 11.5px;
      font-weight: 700;
      background: color-mix(in srgb, var(--warn) 20%, transparent);
      color: var(--warn);
    }
    .route.hit.stau .ralert,
    .route.hit.gesperrt .ralert {
      background: color-mix(in srgb, var(--bad) 16%, transparent);
      color: var(--bad);
    }
    .rtime span.rdiff {
      margin-left: auto;
      align-self: center;
      padding: 3px 9px;
      border-radius: 20px;
      font-size: 12px;
      font-weight: 600;
      background: var(--card);
      color: var(--muted);
    }
    .rtime span.rdiff.good {
      background: color-mix(in srgb, var(--good) 16%, transparent);
      color: var(--good);
    }
    .rtime span.rdiff.warn {
      background: color-mix(in srgb, var(--warn) 20%, transparent);
      color: var(--warn);
    }
    .rtime span.rdiff.bad {
      background: color-mix(in srgb, var(--bad) 16%, transparent);
      color: var(--bad);
    }
    .rsub {
      font-size: 12px;
      color: var(--muted);
    }
    .frame {
      display: flex;
      align-items: center;
      justify-content: center;
      text-align: center;
      border: 1.5px dashed var(--line);
      border-radius: 10px;
      color: var(--muted);
      min-height: 0;
      padding: 10px;
    }

    /* Kameras und Karte */
    .mid {
      position: relative;
      display: grid;
      grid-template-columns: 388px minmax(0, 1fr) 388px;
      gap: 12px;
      min-height: 0;
    }
    .side.card {
      /* Eine vergrößerte Kachel legt sich über die ganze Mitte, nicht nur über ihre Karte. */
      position: static;
    }
    .side tc-tile {
      border-radius: 10px;
    }
    .side .grid {
      flex: 1;
      min-height: 0;
      display: grid;
      grid-template-columns: repeat(var(--cols, 2), minmax(0, 1fr));
      grid-template-rows: repeat(var(--rows, 4), minmax(0, 1fr));
      gap: 10px;
      min-height: 0;
    }
    .hd .r {
      display: flex;
      align-items: center;
      gap: 5px;
    }
    .hd tc-tile[compact] {
      width: auto;
      height: 28px;
      border-radius: 999px;
    }
    .slot {
      min-width: 0;
      min-height: 0;
    }
    .slot.empty {
      border: 1.5px dashed var(--line);
      border-radius: 12px;
    }
    tc-tile {
      width: 100%;
      height: 100%;
      border-radius: 12px;
    }
    tc-tile[expanded] {
      position: absolute;
      inset: 0;
      width: auto;
      height: auto;
      z-index: 2;
      font-size: 15px;
      box-shadow: 0 8px 30px rgba(0, 0, 0, 0.35);
    }
    .mapcard {
      padding: 14px;
      position: relative;
    }
    .route {
      cursor: pointer;
    }
    .route.open {
      outline: 2px solid var(--text);
      outline-offset: -2px;
    }
    .week .hd h2 {
      flex: none;
    }
    .week {
      position: absolute;
      inset: 0;
      z-index: 3;
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding: 14px;
      background: var(--card);
      border-radius: 12px;
      cursor: pointer;
    }
    .wgrid {
      display: grid;
      grid-template-columns: 26px repeat(17, minmax(0, 1fr));
      gap: 3px;
      flex: 1;
      align-content: start;
    }
    .wh,
    .wd {
      font-size: 11px;
      color: var(--muted);
      text-align: center;
      align-self: center;
    }
    .wd {
      text-align: left;
      font-weight: 600;
    }
    .wd.today {
      color: var(--text);
    }
    .wc {
      height: 44px;
      display: grid;
      place-items: center;
      border-radius: 5px;
      font-size: 11.5px;
      font-weight: 600;
      color: var(--text);
      background: color-mix(in srgb, var(--bad) var(--s), color-mix(in srgb, var(--good) 22%, var(--inner)));
    }
    .wc.none {
      background: var(--inner);
    }
    .wc.wnow {
      outline: 2px solid var(--text);
      outline-offset: -2px;
    }
    .wsum {
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 14px;
      color: var(--muted);
    }
    .wsum .good {
      color: var(--good);
    }
    .wsum .bad {
      color: var(--bad);
    }
    .center {
      position: relative;
      flex: 1;
      min-width: 0;
      min-height: 0;
    }
    .center tc-tile {
      border-radius: 10px;
    }

    /* Autobahnen */
    .info {
      display: flex;
    }
    .field {
      display: flex;
      flex-direction: column;
      gap: 8px;
      min-width: 0;
      min-height: 0;
    }
    .roads {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .road {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 3px 10px;
      border-radius: 20px;
      font-size: 12px;
      font-weight: 600;
      background: color-mix(in srgb, var(--good) 16%, transparent);
      color: var(--text);
    }
    .road .rl {
      color: var(--good);
    }
    .road.meldung,
    .road.zaeh {
      background: color-mix(in srgb, var(--warn) 20%, transparent);
    }
    .road.meldung .rl,
    .road.zaeh .rl {
      color: var(--warn);
    }
    .road.stau,
    .road.gesperrt {
      background: color-mix(in srgb, var(--bad) 16%, transparent);
    }
    .road.stau .rl,
    .road.gesperrt .rl {
      color: var(--bad);
    }
    .flines {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      column-gap: 24px;
      row-gap: 3px;
    }
    .fline,
    .fsub {
      font-size: 13px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .fline::before {
      content: '●';
      margin-right: 6px;
      color: var(--warn);
    }
    .fline.warning::before {
      color: var(--bad);
    }
    .fline.plan {
      color: var(--muted);
    }
    .fline.tick::before {
      content: attr(data-src);
      font-size: 10.5px;
      font-weight: 700;
      letter-spacing: 0.5px;
      text-transform: uppercase;
      padding: 1px 6px;
      border-radius: 6px;
      background: color-mix(in srgb, var(--rain) 18%, transparent);
      color: var(--rain);
    }
    .note {
      font-weight: 600;
      color: var(--text);
    }
    .fline.plan::before {
      content: 'geplant';
      font-size: 10.5px;
      font-weight: 700;
      letter-spacing: 0.5px;
      text-transform: uppercase;
      padding: 1px 6px;
      border-radius: 6px;
      background: var(--inner);
      color: var(--muted);
    }
    .fsub,
    .fnone {
      color: var(--muted);
    }
  `;

  set hass(value: unknown) {
    this._hass = value;
    this.applyTheme();
    this.updateTravel();
    this.updateTicker();
    if (this.usualState === 'idle' && this.isConnected) void this.loadUsual();
  }

  private updateTicker(): void {
    const states = (this._hass as { states?: EntityStates } | undefined)?.states;
    const next = this.config ? findTicker(states, this.config.ticker) : null;
    if (next?.title !== this.ticker?.title || next?.at !== this.ticker?.at) this.ticker = next;
  }

  /** Antippen einer Strecke zeigt in der Mitte, wann sie üblicherweise frei ist. */
  private openWeek(index: number | null): void {
    clearTimeout(this.weekTimer);
    this.weekIndex = index === this.weekIndex ? null : index;
    if (this.weekIndex !== null) this.weekTimer = setTimeout(() => (this.weekIndex = null), EXPAND_MS);
  }
  get hass(): unknown {
    return this._hass;
  }

  setConfig(raw: unknown): void {
    this.config = parseConfig(raw);
    this.mapIndex = 0;
    this.usualState = 'idle';
    this.usual = new Map();
    this.plannedRun = 0;
    this.applyTheme();
    this.updateTravel();
    this.updateTicker();
    if (this.isConnected) {
      this.startInfo();
      this.startRiver();
    }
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
      const now = new Date();
      this.clock = clockFormat.format(now);
      this.day = dayFormat.format(now);
      this.updateTravel();
      this.expireFailed();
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
    this.startRiver();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.loadRun++;
    this.expandedId = null;
    clearTimeout(this.retryTimer);
    clearTimeout(this.expandTimer);
    clearTimeout(this.weekTimer);
    this.weekIndex = null;
    clearInterval(this.clockTimer);
    clearInterval(this.infoTimer);
    clearInterval(this.usualTimer);
    clearInterval(this.riverTimer);
    this.infoTimer = this.usualTimer = this.riverTimer = undefined;
    this.usualState = 'idle';
    this.infoRun++;
    this.plannedRun = 0;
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
      const usualNext = new Map<string, number>();
      this.stats = new Map(ids.map((id) => [id, result?.[id] ?? []]));
      const next = new Date(now.getTime() + 3_600_000);
      for (const id of ids) {
        const value = usualMinutes(result?.[id], now);
        if (value !== null) usual.set(id, value);
        const later = usualMinutes(result?.[id], next);
        if (later !== null) usualNext.set(id, later);
      }
      this.usual = usual;
      this.usualNext = usualNext;
    } catch {
      this.usual = new Map();
      this.usualNext = new Map();
      this.stats = new Map();
    } finally {
      if (config === this.config && this.isConnected) this.usualState = 'done';
    }
  }

  /** Holt einmal je Streckenauswahl den Verlauf der letzten 45 Minuten, damit die Tendenz gleich nach dem Laden steht. */
  private async loadHistory(): Promise<void> {
    const hass = this._hass as { callWS?: (message: Record<string, unknown>) => Promise<unknown> } | undefined;
    const ids = [...new Set(this.routes.flatMap((r) => r.entities))];
    const key = ids.join(',');
    if (typeof hass?.callWS !== 'function' || ids.length === 0 || key === this.historyKey) return;
    this.historyKey = key;
    const now = Date.now();
    try {
      const raw = await hass.callWS({
        type: 'history/history_during_period',
        start_time: new Date(now - KEEP_MS).toISOString(),
        end_time: new Date(now).toISOString(),
        entity_ids: ids,
        minimal_response: true,
        no_attributes: true,
        significant_changes_only: false,
      });
      for (const [id, list] of parseHistory(raw, ids)) {
        const merged = [...list, ...(this.samples.get(id) ?? [])].sort((a, b) => a.t - b.t);
        this.samples.set(id, merged.filter((s, i) => i === 0 || s.t !== merged[i - 1].t));
      }
      this.requestUpdate();
    } catch {
      // Ohne Verlauf baut sich die Tendenz aus den laufenden Werten auf.
    }
  }

  private onHealth(event: Event): void {
    const { id, ok } = (event as CustomEvent<{ id: string; ok: boolean }>).detail;
    if (ok === !this.failedAt.has(id)) return;
    const next = new Map(this.failedAt);
    if (ok) next.delete(id);
    else next.set(id, Date.now());
    this.failedAt = next;
  }

  private expireFailed(): void {
    const now = Date.now();
    if (![...this.failedAt.values()].some((t) => now - t > HIDE_MS)) return;
    this.failedAt = new Map([...this.failedAt].filter(([, t]) => now - t <= HIDE_MS));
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

  private startRiver(): void {
    clearInterval(this.riverTimer);
    this.riverTimer = undefined;
    const station = this.config?.river;
    if (!station) {
      this.river = undefined;
      return;
    }
    const refresh = async () => {
      const river = await loadRiver((url) => fetch(url, { cache: 'no-store' }), station);
      if (this.config?.river === station) this.river = river;
    };
    void refresh();
    this.riverTimer = setInterval(() => void refresh(), RIVER_MS);
  }

  private async refreshInfo(): Promise<void> {
    const config = this.config;
    if (!config) return;
    const run = ++this.infoRun;
    const fetchFn = (url: string) => fetch(url, { cache: 'no-store' });
    // Geplantes ändert sich selten: nur bei jedem sechsten Abruf, also halbstündlich.
    const withPlanned = this.plannedRun++ % PLANNED_EVERY === 0;
    const [notices, planned] = await Promise.all([
      loadNotices(fetchFn, config.roads),
      withPlanned ? loadPlanned(fetchFn, config.roads, Date.now()) : Promise.resolve(undefined),
    ]);
    if (run !== this.infoRun) return;
    this.notices = notices;
    if (planned !== undefined) this.planned = planned;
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
    const planned = this.planned ? nearPlanned(this.planned, this.home(), config.radius_km).slice(0, MAX_PLANNED) : [];
    const ticker = this.ticker && tickerFresh(this.ticker, Date.now()) ? this.ticker : null;
    const lower = [
      ...planned.slice(0, ticker ? MAX_PLANNED - 1 : MAX_PLANNED).map((p) => html`<div class="fline plan">${plannedLabel(p)}</div>`),
      ...(ticker
        ? [
            html`<div class="fline tick" data-src=${config.ticker === 'auto' ? 'Bonn überbrückt' : 'Meldung'}>
              ${[tickerAge(ticker.at, Date.now()), ticker.title].filter((t) => t !== '').join(' · ')}
            </div>`,
          ]
        : []),
    ];
    const next = lower.length > 0 ? html`<div class="flines planned">${lower}</div>` : nothing;
    return html`<section class="card info">
      <div class="field meldungen">
        <div class="hd"><h2>Autobahnen in der Nähe</h2><span class="r">${config.note ? html`<b class="note">${config.note}</b> · ` : nothing}Umkreis ${config.radius_km} km</span></div>
        ${roads}${body}${next}
      </div>
    </section>`;
  }

  private updateTravel(): void {
    const states = (this._hass as { states?: EntityStates } | undefined)?.states;
    const configured = this.config?.routes ?? [];
    const arrive = Object.fromEntries(Object.entries(this.config?.arrive ?? {}).map(([k, v]) => [k.trim().toLowerCase(), v]));
    const found = this.config ? discoverRoutes(states, this.config.route_order) : [];
    const withArrive = found.map((r) => {
      const time = arrive[r.name.toLowerCase()];
      return time ? { ...r, arrive: time, weekdays: true } : r;
    });
    const routes = (configured.length > 0 ? configured : withArrive).slice(0, MAX_ROUTES);
    const routeKey = JSON.stringify(routes);
    if (routeKey !== this.routeKey) {
      this.routeKey = routeKey;
      this.routes = routes;
      this.travelKey = '';
    }
    const now = Date.now();
    for (const id of new Set(routes.flatMap((r) => r.entities))) {
      const entity = states?.[id] as { state?: string; last_updated?: string } | undefined;
      const v = Number(entity?.state);
      if (entity?.state === undefined || entity.state.trim() === '' || !Number.isFinite(v) || v < 0) continue;
      const t = Date.parse(entity.last_updated ?? '');
      this.samples.set(id, addSample(this.samples.get(id) ?? [], { t: Number.isFinite(t) ? t : now, v }, now));
    }
    void this.loadHistory();
    const travel = routes.map((r) => summarizeRoute(states, r.entities, now));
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

  private renderHead(config: CardConfig) {
    const routes = this.routes.flatMap((route, index) => {
      const { compared } = this.compareRoute(route, this.travel[index]);
      return compared ? [{ name: route.name, level: compared.level, label: compared.label }] : [];
    });
    const status = overallStatus({
      routes,
      notices: this.nearby() ?? [],
    });
    const place = [config.title, config.subtitle].filter((t) => t !== '').join(' · ');
    const sub = [...status.reasons.slice(0, 2), ...(status.reasons.length === 0 ? [place] : [])].join(' · ');
    return html`
      <header class="card head" data-level=${status.level}>
        <div class="badge"><svg viewBox="0 0 24 24" aria-hidden="true"><path d=${CAR_PATH}></path></svg></div>
        <div class="status ${status.level}">
          <div class="ttl">${status.label}</div>
          <div class="sub">${sub}</div>
        </div>
        <div class="now">
          ${this.river
            ? html`<div class="river ${this.river.state === 'high' ? 'high' : ''}">
                <h2>${config.river_name}</h2>
                <div class="rv">
                  ${riverLabel(this.river.cm)}${this.river.trend
                    ? html`<i class="trend ${this.river.trend}">${TREND_ARROW[this.river.trend]}</i>`
                    : nothing}
                </div>
              </div>`
            : nothing}
          <div class="when">
            <h2>${this.day}</h2>
            <div class="clock">${this.clock}</div>
          </div>
        </div>
      </header>
    `;
  }

  private renderTravel() {
    const routes = this.routes;
    if (routes.length === 0) {
      return html`<section class="card">
        <div class="hd"><h2>Fahrzeiten</h2></div>
        <div class="travel frame">Noch keine Strecken eingerichtet: In Home Assistant „Waze Travel Time“ hinzufügen, die Karte findet die Sensoren von selbst.</div>
      </section>`;
    }
    const notices = this.nearby();
    const roads = this.config && notices ? roadStates(this.config.roads, notices) : [];
    const now = Date.now();
    return html`<section class="card">
      <div class="hd"><h2>Fahrzeiten</h2><span class="r">jetzt · im Vergleich zu üblich</span></div>
      <div class="travel">
        ${routes.map((route, index) => {
          const s = this.travel[index];
          const minutes = s?.minutes ?? null;
          const trend = trendOf(route.entities.map((id) => this.samples.get(id)), minutes, now);
          const usualNext = median(route.entities.map((id) => this.usualNext.get(id)).filter((v): v is number => v !== undefined));
          const hint = laterHint(minutes, usualNext === null ? null : Math.round(usualNext), new Date(now));
          const own = routeRoads(route.via);
          const hit = roads.filter((r) => r.level !== 'frei' && own.includes(r.road)).sort((a, b) => ROAD_RANK.indexOf(b.level) - ROAD_RANK.indexOf(a.level))[0];
          const has = s !== undefined && s.minutes !== null;
          const spread = has && s.count > 1 && s.min !== s.max ? `${s.min}–${s.max}` : '';
          const { usual, compared } = this.compareRoute(route, s);
          const today = new Date(now);
          const workday = today.getDay() >= 1 && today.getDay() <= 5;
          const leave =
            has && route.arrive !== '' && (!route.weekdays || workday) ? leaveBy(route.arrive, s.minutes as number, today) : null;
          return html`
            <div class="route ${hit ? `hit ${hit.level}` : ''} ${this.weekIndex === index ? 'open' : ''}" @click=${() => this.openWeek(index)}>
              <div class="rhead">
                <div class="rname">${route.name}</div>
                ${hit ? html`<div class="ralert">${hit.road} ${hit.label}</div>` : nothing}
                ${leave ? html`<div class="rleave ${leave.state}">${leave.state === 'late' ? 'zu spät für' : 'los bis'} ${leave.state === 'late' ? route.arrive : leave.time}</div>` : nothing}
              </div>
              <div class="rtime">
                ${has ? html`${s.minutes} <span>min</span>` : html`<span>keine Daten</span>`}
                ${trend ? html`<i class="trend ${trend}" title=${TREND_TITLE[trend]}>${TREND_ARROW[trend]}</i>` : nothing}
                ${compared ? html`<span class="rdiff ${compared.level}">${compared.label}</span>` : nothing}
              </div>
              <div class="rsub">
                ${hint ? html`<b class="rbetter">${hint}</b>` : nothing}${[hint ? '' : route.via, compared && usual !== null ? `üblich ${Math.round(usual)}` : '', spread]
                  .filter((t) => t !== '')
                  .map((t, i) => (i === 0 && !hint ? t : ` · ${t}`))}
              </div>
            </div>
          `;
        })}
      </div>
    </section>`;
  }

  private renderWeek() {
    const route = this.weekIndex === null ? undefined : this.routes[this.weekIndex];
    if (!route) return nothing;
    const grid = weekGrid(route.entities.map((id) => this.stats.get(id)));
    const now = new Date();
    const today = (now.getDay() + 6) % 7;
    const at = (c: { day: number; hour: number; minutes: number }) => `${WEEK_DAYS[c.day]} ${c.hour} Uhr (${c.minutes} min)`;
    return html`<div class="week" @click=${() => this.openWeek(null)}>
      <div class="hd"><h2>Wann ist es frei? · ${route.name}</h2><span class="r">letzte 4 Wochen</span></div>
      ${grid
        ? html`<div class="wgrid">
              <span></span>${WEEK_HOURS.map((h) => html`<span class="wh">${h}</span>`)}
              ${grid.cells.map(
                (day, di) => html`<span class="wd ${di === today ? 'today' : ''}">${WEEK_DAYS[di]}</span>${day.map((m, hi) =>
                    m === null
                      ? html`<span class="wc none"></span>`
                      : html`<span
                          class="wc ${di === today && WEEK_HOURS[hi] === now.getHours() ? 'wnow' : ''}"
                          style="--s: ${Math.round(weekShade(m, grid) * 100)}%"
                          >${m}</span
                        >`,
                  )}`,
              )}
            </div>
            <div class="wsum">
              ${grid.best ? html`<span>Werktags am ruhigsten: <b class="good">${at(grid.best)}</b></span>` : nothing}
              ${grid.worst ? html`<span>Am zähesten: <b class="bad">${at(grid.worst)}</b></span>` : nothing}
            </div>`
        : html`<div class="fnone">Noch zu wenig Verlauf in Home Assistant. Die Übersicht füllt sich in den nächsten Tagen.</div>`}
    </div>`;
  }

  private renderCenter(config: CardConfig) {
    const index = this.mapIndex % Math.max(config.map.length, 1);
    const id = config.map[index];
    const source = id === undefined ? undefined : this.sources?.get(id);
    const tabs =
      config.map.length > 1
        ? html`<span class="tabs">
            ${config.map.map(
              (m, i) => html`<button class="tab" aria-pressed=${i === index ? 'true' : 'false'} @click=${() => (this.mapIndex = i)}>
                ${mapLabel(this.sources?.get(m)?.name ?? m)}
              </button>`,
            )}
          </span>`
        : nothing;
    return html`
      <section class="card mapcard">
        <div class="hd"><h2>Verkehrslage</h2><span class="r">${tabs}</span></div>
        ${source
          ? html`<div class="center" @tc-toggle=${this.onMapToggle}><tc-tile .source=${source}></tc-tile></div>`
          : html`<div class="frame center">Verkehrslage folgt</div>`}
        ${this.renderWeek()}
      </section>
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
    const isLink = (id: string) => this.sources?.get(id)?.kind === 'link';
    const links = shown.filter(isLink);
    // Kacheln ohne Bild machen Platz, die vergrößerte bleibt.
    const media = shown.filter((id) => !isLink(id) && (!this.failedAt.has(id) || id === this.expandedId));
    const hidden = shown.length - links.length - media.length;
    const expandedIndex = expandable && this.expandedId !== null ? media.indexOf(this.expandedId) : -1;
    const base = sideGrid(media.length);
    const grid = hidden > 0 ? { cols: base.cols, rows: Math.max(1, Math.ceil(media.length / base.cols)) } : base;
    const empty = Array.from({ length: Math.max(0, grid.cols * grid.rows - media.length) });
    const linkClose = this.config?.link_close_s ?? 45;
    const config = this.config;
    const sideName = name === 'left' ? config?.left_name ?? '' : config?.right_name ?? '';
    const toggles = (config?.toggles ?? []).filter((t) => t[name] !== undefined);
    const active = toggles.some((t) => t.name === this.activeToggle) ? this.activeToggle : null;
    const title = toggles.length === 0 && sideName !== '' ? `Kameras · ${sideName}` : 'Kameras';
    const tabs =
      toggles.length > 0
        ? html`<span class="tabs">
            <button class="tab base" aria-pressed=${active === null ? 'true' : 'false'} @click=${() => active !== null && this.onToggleButton(active)}>
              ${sideName || 'Standard'}
            </button>
            ${toggles.map(
              (t) => html`<button class="tab toggle" aria-pressed=${active === t.name ? 'true' : 'false'} @click=${() => this.onToggleButton(t.name)}>
                ${t.name}
              </button>`,
            )}
          </span>`
        : nothing;
    return html`
      <section class="card side ${name}">
        <div class="hd">
          <h2>${title}</h2>
          <span class="r"
            >${links.map((id) => html`<tc-tile compact .source=${this.sources?.get(id)} .linkCloseS=${linkClose}></tc-tile>`)}${tabs}</span
          >
        </div>
        <div class="grid" style="--cols: ${grid.cols}; --rows: ${grid.rows}">
          ${media.map((id, index) => {
            const own = this.sources?.get(id);
            const live = index === expandedIndex && own?.live !== undefined ? this.sources?.get(own.live) : undefined;
            const source = live ?? own;
            return html`<div class="slot">
              <tc-tile
                .source=${source}
                .missingId=${source ? undefined : id}
                .expanded=${index === expandedIndex}
                .linkCloseS=${linkClose}
              ></tc-tile>
            </div>`;
          })}
          ${empty.map(() => html`<div class="slot empty"></div>`)}
        </div>
      </section>
    `;
  }

  private renderMid(config: CardConfig) {
    if (this.loadError) return html`<div class="frame">${this.loadError}</div>`;
    if (!this.sources) return html`<div class="frame">Katalog wird geladen</div>`;
    const { left, right } = this.sides(config);
    const inLeft = this.expandedId !== null && left.includes(this.expandedId);
    return html`
      <div class="mid" @tc-toggle=${this.onToggle} @tc-health=${this.onHealth}>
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
        ${this.renderHead(config)} ${this.renderTravel()} ${this.renderMid(config)}
        ${config.info ? this.renderInfo(config) : nothing}
      </div>
    `;
  }
}

/** Kurzer Name für den Kartenknopf: „Verkehr.NRW Bonn“ statt der ganzen Beschreibung. */
function mapLabel(name: string): string {
  return name.replace(/^Verkehrslage\s+/i, '').replace(/\s*\(.*\)$/, '');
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
    name: 'ha-traffic-card',
    description: 'Verkehrs-Lagebild aus Webcams und Streams für das Wandpanel',
  });
}

declare global {
  interface HTMLElementTagNameMap {
    'traffic-card': TrafficCard;
  }
}
