import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { buildAttribution } from './attribution';
import { version } from '../package.json';
import { builtinCatalog } from './builtin';
import { loadCatalog, type Source } from './catalog';
import { DESIGN_HEIGHT, MAX_ROUTES, TILES_PER_SIDE, fitScale, parseConfig, type CardConfig } from './config';
import { summarizeRoute, type EntityStates, type RouteSummary } from './travel';
import './tile';

const RETRY_MS = 60_000;
const CLOCK_MS = 5_000;
const EXPAND_MS = 30_000;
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
  @state() private activeToggle: string | null = readStoredToggle();
  /** Wird nur ersetzt, wenn sich eine angezeigte Fahrzeit ändert; spart Neuzeichnen bei jedem Zustandswechsel in HA. */
  @state() private travel: RouteSummary[] = [];
  private travelKey = '';

  private _hass: unknown;
  private loadRun = 0;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private expandTimer?: ReturnType<typeof setTimeout>;
  private clockTimer?: ReturnType<typeof setInterval>;
  private resizeObserver?: ResizeObserver;
  private readonly onResize = () => this.measure();

  static override styles = css`
    :host {
      display: block;
      position: relative;
      overflow: hidden;
      background: #0b0e11;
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
      grid-template-rows: 26px 88px minmax(0, 1fr) 132px 12px;
      gap: 10px;
      color: #e8eaed;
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
      color: #9aa0a6;
      flex: 1;
    }
    button.toggle {
      align-self: center;
      padding: 3px 12px;
      border: 1px solid #3a424b;
      border-radius: 12px;
      background: transparent;
      color: #9aa0a6;
      font: inherit;
      font-size: 12px;
      cursor: pointer;
    }
    button.toggle[aria-pressed='true'] {
      background: #2b6cb0;
      border-color: #2b6cb0;
      color: #fff;
    }
    header .clock {
      font-variant-numeric: tabular-nums;
    }
    .frame {
      display: flex;
      align-items: center;
      justify-content: center;
      border: 1px dashed #2f353c;
      border-radius: 6px;
      color: #6b7280;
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
      grid-template-columns: 1fr 1fr;
      grid-template-rows: repeat(4, minmax(0, 1fr));
      gap: 6px;
      min-height: 0;
    }
    .slot {
      min-width: 0;
      min-height: 0;
    }
    .slot.empty {
      border: 1px dashed #22272d;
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
      background: #14171a;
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
      color: #9aa0a6;
    }
    .rsub {
      font-size: 11px;
      color: #9aa0a6;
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
    .foot {
      display: flex;
      gap: 10px;
      min-width: 0;
      color: #6b7280;
      font-size: 10px;
    }
    .attribution {
      flex: 1;
      min-width: 0;
      color: #6b7280;
      font-size: 10px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  `;

  set hass(value: unknown) {
    this._hass = value;
    this.updateTravel();
  }
  get hass(): unknown {
    return this._hass;
  }

  setConfig(raw: unknown): void {
    this.config = parseConfig(raw);
    this.mapIndex = 0;
    this.updateTravel();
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
    this.measure();
    if (this.config) this.load();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.loadRun++;
    this.expandedId = null;
    clearTimeout(this.retryTimer);
    clearTimeout(this.expandTimer);
    clearInterval(this.clockTimer);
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

  private updateTravel(): void {
    const routes = this.config?.routes.slice(0, MAX_ROUTES) ?? [];
    const states = (this._hass as { states?: EntityStates } | undefined)?.states;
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

  private renderTravel(config: CardConfig) {
    const routes = config.routes.slice(0, MAX_ROUTES);
    if (routes.length === 0) {
      return html`<div class="travel frame">Noch keine Strecken eingerichtet. Die Anleitung steht im README unter „Fahrzeiten“.</div>`;
    }
    return html`
      <div class="travel">
        ${routes.map((route, index) => {
          const s = this.travel[index];
          const has = s !== undefined && s.minutes !== null;
          const sources = !has ? '' : s.count === 1 ? '1 Quelle' : `${s.min}–${s.max} · ${s.count} Quellen`;
          return html`
            <div class="route">
              <div class="rname">${route.name}</div>
              <div class="rtime">${has ? html`${s.minutes} <span>min</span>` : html`<span>keine Daten</span>`}</div>
              <div class="rsub">${[route.via, sources].filter((t) => t !== '').join(' · ')}</div>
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
    if (id !== null) this.expandTimer = setTimeout(() => this.setExpanded(null), EXPAND_MS);
  }

  private onToggle(event: Event): void {
    const id = (event as CustomEvent<{ id: string }>).detail.id;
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
    const empty = Array.from({ length: TILES_PER_SIDE - shown.length });
    return html`
      <div class="side ${name}">
        ${shown.map((id, index) => {
          const source = this.sources?.get(id);
          return html`<div class="slot">
            <tc-tile .source=${source} .missingId=${source ? undefined : id} .expanded=${index === expandedIndex}></tc-tile>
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
    const sides = this.sides(config);
    const visible = [...sides.left, ...sides.right]
      .map((id) => this.sources?.get(id))
      .filter((s): s is Source => s !== undefined);
    return html`
      <div class="stage" style="transform: scale(${this.scale})">
        <header>
          <span class="title">${config.title}</span>
          <span class="subtitle">${config.subtitle}</span>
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
        ${this.renderTravel(config)}
        ${this.renderMid(config)}
        <div class="frame">Meldungen, Abfahrten, Rhein und Wetter folgen</div>
        <div class="foot">
          <div class="attribution">${buildAttribution(visible)}</div>
          <div class="version">v${version}</div>
        </div>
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
