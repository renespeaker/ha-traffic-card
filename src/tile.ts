import { LitElement, css, html, nothing, type PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { Source } from './catalog';
import { attachHls } from './hls';
import { intervalLabel, isStale, withCacheBuster } from './time';

const STALE_CHECK_MS = 10_000;
const VIDEO_RETRY_MS = 30_000;

@customElement('tc-tile')
export class TcTile extends LitElement {
  @property({ attribute: false }) source?: Source;
  @property({ attribute: false }) missingId?: string;
  @property({ type: Boolean, reflect: true }) expanded = false;

  @state() private loaderSrc = '';
  @state() private shownSrc = '';
  @state() private failed = false;

  private lastOk: number | null = null;
  private reloadTimer?: ReturnType<typeof setInterval>;
  private staleTimer?: ReturnType<typeof setInterval>;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private detachVideo?: () => void;

  static override styles = css`
    :host {
      display: block;
      position: relative;
      overflow: hidden;
      background: #14171a;
      color: #e8eaed;
      border-radius: 6px;
      font: 11px/1.2 system-ui, sans-serif;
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
      padding: 4px;
      background: #14171a;
      color: #9aa0a6;
    }
    .bar {
      position: absolute;
      left: 0;
      right: 0;
      bottom: 0;
      display: flex;
      gap: 6px;
      padding: 2px 5px;
      background: rgba(0, 0, 0, 0.6);
      white-space: nowrap;
    }
    .name {
      flex: 1;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .live {
      color: #ff6b6b;
      font-weight: 600;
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

  protected override updated(): void {
    const video = this.shadowRoot?.querySelector('video');
    if (video && !this.detachVideo && !this.retryTimer && this.isConnected) this.startVideo(video);
  }

  private get usable(): Source | undefined {
    return this.source && this.source.access !== 'blocked' ? this.source : undefined;
  }

  private start(): void {
    const src = this.usable;
    if (!src || src.kind !== 'image') return;
    const interval = src.interval_s;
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

  private stop(): void {
    clearInterval(this.reloadTimer);
    clearInterval(this.staleTimer);
    clearTimeout(this.retryTimer);
    this.reloadTimer = this.staleTimer = this.retryTimer = undefined;
    this.detachVideo?.();
    this.detachVideo = undefined;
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
    this.toggleAttribute('stale', isStale(this.lastOk, this.source?.interval_s, Date.now()));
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
      return html`<iframe src=${src.url} title=${src.name} loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe>`;
    }
    if (src.kind === 'hls') {
      return html`<video .muted=${true} autoplay playsinline @playing=${() => (this.failed = false)}></video>`;
    }
    return html`
      ${this.shownSrc ? html`<img class="shown" src=${this.shownSrc} alt=${src.name} />` : nothing}
      <img class="loader" src=${this.loaderSrc} alt="" @load=${this.onImageLoad} @error=${() => (this.failed = true)} />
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
        ${src.kind === 'hls' ? html`<span class="live">LIVE</span>` : html`<span>${intervalLabel(src.interval_s)}</span>`}
      </div>
      <div class="hit" @click=${this.toggle}></div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'tc-tile': TcTile;
  }
}
