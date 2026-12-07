import type { Source } from '../src/catalog';
import { intervalLabel } from '../src/time';
import '../src/tile';
import type { TcTile } from '../src/tile';

const hls = vi.hoisted(() => ({
  attach: vi.fn(),
  detach: vi.fn(),
  onError: undefined as undefined | (() => void),
}));
vi.mock('../src/hls', () => ({
  attachHls: (video: HTMLVideoElement, url: string, onError: () => void) => {
    hls.attach(video, url);
    hls.onError = onError;
    return hls.detach;
  },
}));

function source(over: Partial<Source> = {}): Source {
  return { id: 'a', name: 'Testkamera', group: 'G', kind: 'image', url: 'https://example.org/a.jpg', access: 'direct', ...over };
}

async function mount(props: Partial<TcTile>): Promise<TcTile> {
  const el = document.createElement('tc-tile') as TcTile;
  Object.assign(el, props);
  document.body.appendChild(el);
  await el.updateComplete;
  return el;
}

const q = <T extends Element>(el: TcTile, sel: string) => el.shadowRoot!.querySelector<T>(sel);
const text = (el: TcTile) => el.shadowRoot!.textContent ?? '';

describe('intervalLabel', () => {
  it('nennt Sekunden, Minuten und stündlich', () => {
    expect(intervalLabel(20)).toBe('20 s');
    expect(intervalLabel(60)).toBe('1 min');
    expect(intervalLabel(600)).toBe('10 min');
    expect(intervalLabel(3600)).toBe('stündlich');
    expect(intervalLabel(undefined)).toBe('');
  });
});

describe('tc-tile', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    hls.attach.mockClear();
    hls.detach.mockClear();
  });
  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  it('lädt ein Bild und fordert es im Takt mit neuem Zeitwert neu an', async () => {
    const el = await mount({ source: source({ interval_s: 20 }) });
    expect(el.shadowRoot!.querySelectorAll('img')).toHaveLength(1);
    const first = q<HTMLImageElement>(el, 'img.loader')!.src;
    expect(first).toContain('t=1000000');

    vi.advanceTimersByTime(20_000);
    await el.updateComplete;
    expect(q<HTMLImageElement>(el, 'img.loader')!.src).toContain('t=1020000');
  });

  it('zeigt ein Bild ohne Takt genau einmal und ohne Zeitwert', async () => {
    const el = await mount({ source: source() });
    expect(q<HTMLImageElement>(el, 'img.loader')!.src).toBe('https://example.org/a.jpg');
    vi.advanceTimersByTime(600_000);
    await el.updateComplete;
    expect(q<HTMLImageElement>(el, 'img.loader')!.src).toBe('https://example.org/a.jpg');
  });

  it('zeigt nach einem Bildfehler den Namen und „keine Verbindung“', async () => {
    const el = await mount({ source: source({ interval_s: 20 }) });
    q(el, 'img.loader')!.dispatchEvent(new Event('error'));
    await el.updateComplete;
    expect(text(el)).toContain('keine Verbindung');
    expect(text(el)).toContain('Testkamera');
  });

  it('verlässt den Fehlerzustand, sobald das Bild wieder lädt', async () => {
    const el = await mount({ source: source({ interval_s: 20 }) });
    q(el, 'img.loader')!.dispatchEvent(new Event('error'));
    await el.updateComplete;
    vi.advanceTimersByTime(20_000);
    await el.updateComplete;
    q(el, 'img.loader')!.dispatchEvent(new Event('load'));
    await el.updateComplete;
    expect(text(el)).not.toContain('keine Verbindung');
    expect(q<HTMLImageElement>(el, 'img.shown')!.src).toContain('t=1020000');
  });

  it('behält das zuletzt geladene Bild, bis das neue fertig ist', async () => {
    const el = await mount({ source: source({ interval_s: 20 }) });
    q(el, 'img.loader')!.dispatchEvent(new Event('load'));
    await el.updateComplete;
    vi.advanceTimersByTime(20_000);
    await el.updateComplete;
    expect(q<HTMLImageElement>(el, 'img.shown')!.src).toContain('t=1000000');
  });

  it('markiert ein Bild als veraltet, wenn es länger als das Doppelte des Takts nicht geladen hat', async () => {
    const el = await mount({ source: source({ interval_s: 60 }) });
    q(el, 'img.loader')!.dispatchEvent(new Event('load'));
    await el.updateComplete;
    vi.advanceTimersByTime(120_000);
    await el.updateComplete;
    expect(el.hasAttribute('stale')).toBe(false);
    vi.advanceTimersByTime(10_000);
    await el.updateComplete;
    expect(el.hasAttribute('stale')).toBe(true);
  });

  it('bettet eine Seite ein und lädt sie nicht nach', async () => {
    const el = await mount({ source: source({ kind: 'embed', url: 'https://example.org/view', access: 'embed_only', interval_s: 20 }) });
    expect(q<HTMLIFrameElement>(el, 'iframe')!.src).toBe('https://example.org/view');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('fragt eine gesperrte Quelle nicht an', async () => {
    const el = await mount({ source: source({ access: 'blocked' }) });
    expect(el.shadowRoot!.querySelector('img, iframe, video')).toBeNull();
    expect(text(el)).toContain('nicht einbindbar');
  });

  it('nennt eine unbekannte Kennung', async () => {
    const el = await mount({ missingId: 'x' });
    expect(text(el)).toContain('unbekannte Quelle: x');
  });

  it('spielt ein Video stumm und zeigt das Schild LIVE', async () => {
    const el = await mount({ source: source({ kind: 'hls', url: 'https://example.org/s.m3u8' }) });
    const video = q<HTMLVideoElement>(el, 'video')!;
    expect(video.muted).toBe(true);
    expect(hls.attach).toHaveBeenCalledWith(video, 'https://example.org/s.m3u8');
    expect(text(el)).toContain('LIVE');
  });

  it('zeigt „keine Verbindung“, wenn das Video einen Fehler meldet', async () => {
    const el = await mount({ source: source({ kind: 'hls', url: 'https://example.org/s.m3u8' }) });
    hls.onError!();
    await el.updateComplete;
    expect(text(el)).toContain('keine Verbindung');
  });

  it('versucht ein ausgefallenes Video nach 30 Sekunden erneut und erholt sich', async () => {
    const el = await mount({ source: source({ kind: 'hls', url: 'https://example.org/s.m3u8' }) });
    hls.onError!();
    await el.updateComplete;
    expect(hls.detach).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(30_000);
    await el.updateComplete;
    expect(hls.attach).toHaveBeenCalledTimes(2);
    q(el, 'video')!.dispatchEvent(new Event('playing'));
    await el.updateComplete;
    expect(text(el)).not.toContain('keine Verbindung');
  });

  it('zeigt den Takt in Klartext', async () => {
    const el = await mount({ source: source({ interval_s: 600 }) });
    expect(text(el)).toContain('10 min');
  });

  it('meldet Antippen mit der Kennung, auch über einer eingebetteten Seite', async () => {
    const el = await mount({ source: source({ kind: 'embed', url: 'https://example.org/view', access: 'embed_only' }) });
    const seen: string[] = [];
    document.body.addEventListener('tc-toggle', (e) => seen.push((e as CustomEvent<{ id: string }>).detail.id));
    q<HTMLElement>(el, '.hit')!.click();
    expect(seen).toEqual(['a']);
  });

  it('räumt alle Zeitgeber und das Video ab, wenn sie entfernt wird', async () => {
    const el = await mount({ source: source({ kind: 'hls', url: 'https://example.org/s.m3u8' }) });
    const img = await mount({ source: source({ id: 'b', interval_s: 20 }) });
    vi.advanceTimersByTime(0); // jsdom meldet das Stummschalten über einen eigenen Zeitgeber
    expect(vi.getTimerCount()).toBe(2);
    el.remove();
    img.remove();
    expect(vi.getTimerCount()).toBe(0);
    expect(hls.detach).toHaveBeenCalledTimes(1);
  });
});
