import { LitElement, css, html, nothing, type PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import type { Source } from './catalog';
import { attachHls } from './hls';
import { intervalLabel, isStale, withCacheBuster } from './time';

const STALE_CHECK_MS = 10_000;
const VIDEO_RETRY_MS = 30_000;
const IMAGE_RETRY_MS = 60_000;

interface Frame {
  key: number;
  ready: boolean;
}

@customElement('tc-tile')
export class TcTile extends LitElement {
  @property({ attribute: false }) source?: Source;
  @property({ attribute: false }) missingId?: string;
  @property({ type: Boolean, reflect: true }) expanded = false;
  /** Sekunden, nach denen ein über eine Verknüpfung geöffneter Tab von selbst schließt. */
  @property({ attribute: false }) linkCloseS = 45;
  /** Als schmaler Knopf statt als Bildkachel, für Verknüpfungen. */
  @property({ type: Boolean, reflect: true }) compact = false;

  @state() private loaderSrc = '';
  @state() private shownSrc = '';
  @state() private failed = false;
  @state() private linkState: 'idle' | 'open' | 'blocked' = 'idle';
  @state() private frames: Frame[] = [];
  /** Minuten seit dem letzten Bild, solange es veraltet ist. */
  @state() private staleMin: number | null = null;

  private lastOk: number | null = null;
  private frameKey = 0;
  private reloadTimer?: ReturnType<typeof setInterval>;
  private staleTimer?: ReturnType<typeof setInterval>;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private detachVideo?: () => void;
  private linkWindow?: { close(): void } | null;
  private linkTimer?: ReturnType<typeof setTimeout>;

  static override styles = css`
    :host {
      display: block;
      position: relative;
      overflow: hidden;
      background: var(--cam, #0b1015);
      color: #e8eef2;
      border-radius: inherit;
      font: 11.5px/1.25 Inter, Roboto, system-ui, sans-serif;
    }
    img.shown,
    iframe,
    video {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      border: 0;
      object-fit: cover;
    }
    :host([expanded]) img.shown,
    :host([expanded]) video {
      object-fit: contain;
    }
    :host([stale]) img.shown {
      opacity: 0.5;
    }
    iframe.pending {
      opacity: 0;
    }
    img.loader {
      display: none;
    }
    .note {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      text-align: center;
      padding: 10px;
      background: var(--cam, #0b1015);
      color: #9aa8b4;
      font-size: 12px;
    }
    .bar {
      position: absolute;
      left: 8px;
      right: 8px;
      bottom: 8px;
      display: flex;
      align-items: flex-end;
      gap: 8px;
      color: #fff;
      white-space: nowrap;
      pointer-events: none;
    }
    .bar > span {
      flex: none;
      padding: 3px 8px;
      border-radius: 6px;
      background: rgba(0, 0, 0, 0.45);
      font-weight: 600;
    }
    .bar > span.name {
      flex: 0 1 auto;
      min-width: 0;
      margin-right: auto;
      white-space: normal;
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      overflow: hidden;
      line-height: 1.25;
    }
    .bar > span.old {
      background: var(--warn, #c98a00);
      color: #16202a;
    }
    .bar > span.open {
      display: none;
    }
    :host([compact]) {
      display: inline-block;
      position: relative;
      height: 28px;
      background: transparent;
      color: var(--text, #16202a);
      border: 1.5px solid var(--border, #b5c0ca);
      border-radius: 999px;
    }
    :host([compact]) .note {
      display: none;
    }
    :host([compact]) .bar {
      position: static;
      height: 100%;
      padding: 0 11px;
      align-items: center;
      gap: 5px;
      color: inherit;
    }
    :host([compact]) .bar > span {
      background: none;
      padding: 0;
      font-size: 12px;
      font-weight: 600;
    }
    :host([compact]) .bar > span.open {
      display: inline;
      color: var(--muted, #55626e);
    }
    .bar > span:empty {
      display: none;
    }
    .bar > span.live {
      font-weight: 700;
      letter-spacing: 0.8px;
    }
    .live::before {
      content: '';
      display: inline-block;
      width: 8px;
      height: 8px;
      margin-right: 5px;
      border-radius: 50%;
      background: #ff4d4d;
    }
    button.zoom {
      position: absolute;
      top: 8px;
      right: 8px;
      width: 32px;
      height: 32px;
      border: 0;
      border-radius: 8px;
      background: rgba(0, 0, 0, 0.45);
      color: #fff;
      font-size: 17px;
      line-height: 1;
      cursor: pointer;
    }
    button.page {
      position: absolute;
      top: 12px;
      right: 12px;
      min-height: 44px;
      padding: 0 18px;
      border: 0;
      border-radius: 999px;
      background: rgba(0, 0, 0, 0.6);
      color: #fff;
      font: 600 15px/1 Inter, Roboto, system-ui, sans-serif;
      cursor: pointer;
    }
    .hit {
      position: absolute;
      inset: 0;
      cursor: pointer;
    }
  `;

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) {
      this.start();
      this.requestUpdate();
    }
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.stop();
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (changed.has('source')) {
      this.stop();
      this.shownSrc = '';
      this.failed = false;
      this.lastOk = null;
      this.toggleAttribute('stale', false);
      this.start();
    }
  }

  protected override updated(changed: PropertyValues): void {
    if (changed.has('failed') && (changed.get('failed') !== undefined || this.failed)) {
      const id = this.source?.id;
      if (id !== undefined) this.dispatchEvent(new CustomEvent('tc-health', { detail: { id, ok: !this.failed }, bubbles: true, composed: true }));
    }
    const video = this.shadowRoot?.querySelector('video');
    if (video && !this.detachVideo && !this.retryTimer && this.isConnected) this.startVideo(video);
  }

  private get usable(): Source | undefined {
    return this.source && this.source.access !== 'blocked' ? this.source : undefined;
  }

  private start(): void {
    const src = this.usable;
    if (!src) return;
    const interval = src.interval_s;
    if (src.kind === 'embed') {
      this.frames = [{ key: ++this.frameKey, ready: true }];
      if (interval !== undefined) this.reloadTimer = setInterval(() => this.reloadFrame(), interval * 1000);
      return;
    }
    if (src.kind !== 'image') return;
    if (interval === undefined) {
      this.loaderSrc = src.url;
      return;
    }
    this.loaderSrc = withCacheBuster(src.url, Date.now());
    this.reloadTimer = setInterval(() => {
      this.loaderSrc = withCacheBuster(src.url, Date.now());
    }, interval * 1000);
    this.staleTimer = setInterval(() => this.checkStale(), STALE_CHECK_MS);
  }

  /** Lädt die eingebettete Seite verdeckt neu; getauscht wird erst, wenn sie fertig ist. */
  private reloadFrame(): void {
    const shown = this.frames.filter((f) => f.ready).slice(-1);
    this.frames = [...shown, { key: ++this.frameKey, ready: false }];
  }

  private onFrameLoad(frame: Frame): void {
    if (!frame.ready) this.frames = [{ key: frame.key, ready: true }];
  }

  private onImageError(): void {
    this.failed = true;
    const src = this.usable;
    const interval = src?.interval_s;
    if (!src || (interval !== undefined && interval * 1000 <= IMAGE_RETRY_MS)) return;
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = undefined;
      this.loaderSrc = withCacheBuster(src.url, Date.now());
    }, IMAGE_RETRY_MS);
  }

  private stop(): void {
    clearInterval(this.reloadTimer);
    clearInterval(this.staleTimer);
    clearTimeout(this.retryTimer);
    this.reloadTimer = this.staleTimer = this.retryTimer = undefined;
    this.detachVideo?.();
    this.detachVideo = undefined;
    this.closeLink();
  }

  /** Öffnet die Seite in einem eigenen Tab und holt das Wandpanel nach Ablauf der Zeit von selbst zurück. */
  private openLink(): void {
    const src = this.usable;
    if (!src || this.linkState === 'open') return;
    this.linkWindow = window.open(src.page ?? src.url, '_blank');
    if (!this.linkWindow) {
      this.linkState = 'blocked';
      return;
    }
    this.linkState = 'open';
    this.linkTimer = setTimeout(() => this.closeLink(), this.linkCloseS * 1000);
  }

  private closeLink(): void {
    clearTimeout(this.linkTimer);
    this.linkTimer = undefined;
    this.linkWindow?.close();
    this.linkWindow = undefined;
    this.linkState = 'idle';
  }

  private startVideo(video: HTMLVideoElement): void {
    const src = this.usable;
    if (!src) return;
    this.detachVideo = attachHls(video, src.url, () => this.onVideoError());
  }

  private onVideoError(): void {
    this.failed = true;
    this.detachVideo?.();
    this.detachVideo = undefined;
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = undefined;
      const video = this.shadowRoot?.querySelector('video');
      if (video) this.startVideo(video);
    }, VIDEO_RETRY_MS);
  }

  private checkStale(): void {
    const now = Date.now();
    const stale = isStale(this.lastOk, this.source?.interval_s, now);
    this.toggleAttribute('stale', stale);
    this.staleMin = stale && this.lastOk !== null ? Math.round((now - this.lastOk) / 60_000) : null;
  }

  private onImageLoad(): void {
    this.shownSrc = this.loaderSrc;
    this.failed = false;
    this.lastOk = Date.now();
    this.checkStale();
  }

  private toggle(): void {
    const id = this.source?.id ?? this.missingId;
    if (id === undefined) return;
    this.dispatchEvent(new CustomEvent('tc-toggle', { detail: { id }, bubbles: true, composed: true }));
  }

  private renderMedia(src: Source) {
    if (src.kind === 'embed') {
      return repeat(
        this.frames,
        (frame) => frame.key,
        (frame) => html`<iframe
          class=${frame.ready ? 'shown' : 'pending'}
          src=${src.url}
          title=${src.name}
          sandbox="allow-scripts allow-same-origin"
          allow="autoplay; fullscreen"
          referrerpolicy="no-referrer-when-downgrade"
          @load=${() => this.onFrameLoad(frame)}
        ></iframe>`,
      );
    }
    if (src.kind === 'link') {
      const hint =
        this.linkState === 'open'
          ? `Seite ist geöffnet und schließt sich nach ${this.linkCloseS} s von selbst`
          : this.linkState === 'blocked'
            ? 'Der Browser blockiert Pop-ups für diese Seite'
            : 'antippen öffnet die Seite';
      return html`<div class="note">${hint}</div>`;
    }
    if (src.kind === 'hls') {
      return html`<video .muted=${true} autoplay playsinline @playing=${() => (this.failed = false)}></video>`;
    }
    return html`
      ${this.shownSrc ? html`<img class="shown" src=${this.shownSrc} alt=${src.name} />` : nothing}
      <img class="loader" src=${this.loaderSrc} alt="" @load=${this.onImageLoad} @error=${this.onImageError} />
    `;
  }

  protected override render() {
    if (!this.source) {
      return this.missingId === undefined ? nothing : html`<div class="note">unbekannte Quelle: ${this.missingId}</div>`;
    }
    const src = this.source;
    const blocked = src.access === 'blocked';
    return html`
      ${blocked ? html`<div class="note">nicht einbindbar</div>` : this.renderMedia(src)}
      ${this.failed ? html`<div class="note">keine Verbindung</div>` : nothing}
      <div class="bar">
        <span class="name">${src.name}</span>
        ${src.kind === 'hls'
          ? html`<span class="live">LIVE</span>`
          : this.staleMin !== null
            ? html`<span class="old">vor ${this.staleMin} min</span>`
            : html`<span>${intervalLabel(src.interval_s)}</span>`}
        ${src.kind === 'link' ? html`<span class="open">${this.linkState === 'open' ? 'geöffnet' : this.linkState === 'blocked' ? 'Pop-up blockiert' : '↗'}</span>` : nothing}
      </div>
      ${src.interactive && src.kind === 'embed' && !blocked
        ? html`<button class="zoom" aria-label="vergrößern oder verkleinern" @click=${this.toggle}>⤢</button>`
        : html`<div class="hit" @click=${src.kind === 'link' && !blocked ? this.openLink : this.toggle}></div>`}
      ${src.page !== undefined && this.expanded && !blocked
        ? html`<button class="page" @click=${this.openLink}>
            ${this.linkState === 'open' ? 'Live ist geöffnet' : this.linkState === 'blocked' ? 'Pop-up blockiert' : 'Live ansehen ↗'}
          </button>`
        : nothing}
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'tc-tile': TcTile;
  }
}
