import { LitElement, css, html, nothing } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { buildAttribution } from './attribution';
import { loadCatalog, type Source } from './catalog';
import { DESIGN_HEIGHT, TILES_PER_SIDE, fitScale, parseConfig, type CardConfig } from './config';
import './tile';

const RETRY_MS = 60_000;
const CLOCK_MS = 5_000;
const clockFormat = new Intl.DateTimeFormat('de-DE', { weekday: 'long', hour: '2-digit', minute: '2-digit' });

@customElement('traffic-card')
export class TrafficCard extends LitElement {
  @state() private config?: CardConfig;
  @state() private sources?: Map<string, Source>;
  @state() private loadError = '';
  @state() private scale = 1;
  @state() private clock = clockFormat.format(new Date());

  private _hass: unknown;
  private loadRun = 0;
  private retryTimer?: ReturnType<typeof setTimeout>;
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
    tc-tile {
      width: 100%;
      height: 100%;
    }
    .attribution {
      color: #6b7280;
      font-size: 10px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  `;

  set hass(value: unknown) {
    this._hass = value;
  }
  get hass(): unknown {
    return this._hass;
  }

  setConfig(raw: unknown): void {
    this.config = parseConfig(raw);
    if (this.isConnected) this.load();
  }

  getCardSize(): number {
    return 12;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.clockTimer = setInterval(() => (this.clock = clockFormat.format(new Date())), CLOCK_MS);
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
    clearTimeout(this.retryTimer);
    clearInterval(this.clockTimer);
    this.retryTimer = this.clockTimer = undefined;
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
    const url = this.config?.catalog_url;
    if (url === undefined) return;
    const run = ++this.loadRun;
    clearTimeout(this.retryTimer);
    this.retryTimer = undefined;
    try {
      const { catalog, errors } = await loadCatalog(url);
      if (run !== this.loadRun) return;
      if (errors.length > 0) console.warn(`traffic-card: ${errors.length} Katalogeinträge übersprungen`, errors);
      this.sources = new Map(catalog.sources.map((s) => [s.id, s]));
      this.loadError = '';
    } catch (err) {
      if (run !== this.loadRun) return;
      const message = err instanceof Error ? err.message : String(err);
      const reason = message.startsWith(`${url}: `) ? message.slice(url.length + 2) : message;
      this.loadError = `Katalog nicht ladbar: ${url} (${reason})`;
      this.retryTimer = setTimeout(() => void this.load(), RETRY_MS);
    }
  }

  private shown(ids: string[]): string[] {
    return ids.slice(0, TILES_PER_SIDE);
  }

  private renderSide(name: 'left' | 'right', ids: string[]) {
    const shown = this.shown(ids);
    const empty = Array.from({ length: TILES_PER_SIDE - shown.length });
    return html`
      <div class="side ${name}">
        ${shown.map((id) => {
          const source = this.sources?.get(id);
          return html`<div class="slot"><tc-tile .source=${source} .missingId=${source ? undefined : id}></tc-tile></div>`;
        })}
        ${empty.map(() => html`<div class="slot empty"></div>`)}
      </div>
    `;
  }

  private renderMid(config: CardConfig) {
    if (this.loadError) return html`<div class="frame">${this.loadError}</div>`;
    if (!this.sources) return html`<div class="frame">Katalog wird geladen</div>`;
    return html`
      <div class="mid">
        ${this.renderSide('left', config.left)}
        <div class="frame">Verkehrslage folgt</div>
        ${this.renderSide('right', config.right)}
      </div>
    `;
  }

  protected override render() {
    const config = this.config;
    if (!config) return nothing;
    const visible = [...this.shown(config.left), ...this.shown(config.right)]
      .map((id) => this.sources?.get(id))
      .filter((s): s is Source => s !== undefined);
    return html`
      <div class="stage" style="transform: scale(${this.scale})">
        <header>
          <span class="title">${config.title}</span>
          <span class="subtitle">${config.subtitle}</span>
          <span class="clock">${this.clock}</span>
        </header>
        <div class="frame">Fahrzeiten folgen</div>
        ${this.renderMid(config)}
        <div class="frame">Meldungen, Abfahrten, Rhein und Wetter folgen</div>
        <div class="attribution">${buildAttribution(visible)}</div>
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
