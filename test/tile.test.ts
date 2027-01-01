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
    expect(q(el, '.old')!.textContent).toBe('vor 2 min');
  });

  const embed = (over: Partial<Source> = {}) => source({ kind: 'embed', url: 'https://example.org/view', access: 'embed_only', ...over });
  const frames = (el: TcTile) => [...el.shadowRoot!.querySelectorAll('iframe')];

  it('bettet eine Seite ohne Takt ein und lädt sie nicht nach', async () => {
    const el = await mount({ source: embed() });
    expect(q<HTMLIFrameElement>(el, 'iframe')!.src).toBe('https://example.org/view');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('sperrt eine eingebettete Seite ein, damit sie das Wandpanel nicht umleiten kann', async () => {
    const el = await mount({ source: embed() });
    expect(q(el, 'iframe')!.getAttribute('sandbox')).toBe('allow-scripts allow-same-origin');
  });

  it('erlaubt einem eingebetteten Player, von selbst zu starten', async () => {
    const el = await mount({ source: embed() });
    expect(q(el, 'iframe')!.getAttribute('allow')).toBe('autoplay; fullscreen');
  });

  it('lässt bei einer bedienbaren Einbettung das Antippen zum Player durch und vergrößert über einen eigenen Knopf', async () => {
    const el = await mount({ source: embed({ interactive: true }) });
    expect(q(el, '.hit')).toBeNull();
    const seen: string[] = [];
    document.body.addEventListener('tc-toggle', (e) => seen.push((e as CustomEvent<{ id: string }>).detail.id));
    q<HTMLElement>(el, 'button.zoom')!.click();
    expect(seen).toEqual(['a']);
  });

  it('lädt eine eingebettete Seite mit Takt verdeckt neu und tauscht erst nach dem Laden', async () => {
    const el = await mount({ source: embed({ interval_s: 20 }) });
    const first = frames(el)[0];
    vi.advanceTimersByTime(20_000);
    await el.updateComplete;
    expect(frames(el)).toHaveLength(2);
    expect(frames(el)[0]).toBe(first);
    expect(first.classList.contains('shown')).toBe(true);
    const next = frames(el)[1];
    expect(next.classList.contains('pending')).toBe(true);
    expect(next.src).toBe('https://example.org/view');

    next.dispatchEvent(new Event('load'));
    await el.updateComplete;
    expect(frames(el)).toEqual([next]);
    expect(next.classList.contains('shown')).toBe(true);
  });

  it('hält höchstens eine verdeckte Seite vor, wenn das Laden hängt', async () => {
    const el = await mount({ source: embed({ interval_s: 20 }) });
    vi.advanceTimersByTime(60_000);
    await el.updateComplete;
    expect(frames(el)).toHaveLength(2);
  });

  it('versucht ein Bild ohne Takt 60 Sekunden nach einem Fehler erneut', async () => {
    const el = await mount({ source: source() });
    q(el, 'img.loader')!.dispatchEvent(new Event('error'));
    vi.advanceTimersByTime(60_000);
    await el.updateComplete;
    expect(q<HTMLImageElement>(el, 'img.loader')!.src).toContain('t=1060000');
    q(el, 'img.loader')!.dispatchEvent(new Event('load'));
    await el.updateComplete;
    expect(text(el)).not.toContain('keine Verbindung');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('wartet bei einem stündlichen Bild nach einem Fehler nur 60 Sekunden', async () => {
    const el = await mount({ source: source({ interval_s: 3600 }) });
    q(el, 'img.loader')!.dispatchEvent(new Event('error'));
    vi.advanceTimersByTime(60_000);
    await el.updateComplete;
    expect(q<HTMLImageElement>(el, 'img.loader')!.src).toContain('t=1060000');
  });

  it('legt bei kurzem Takt keinen zusätzlichen Neuversuch an', async () => {
    const el = await mount({ source: source({ interval_s: 20 }) });
    q(el, 'img.loader')!.dispatchEvent(new Event('error'));
    await el.updateComplete;
    expect(vi.getTimerCount()).toBe(2);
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

  describe('Verknüpfung', () => {
    const link = (over: Partial<Source> = {}) => source({ kind: 'link', url: 'https://example.org/seite', ...over });
    let opened: { close: ReturnType<typeof vi.fn>; closed: boolean };
    let open: ReturnType<typeof vi.fn>;
    beforeEach(() => {
      opened = { close: vi.fn(), closed: false };
      open = vi.fn(() => opened);
      vi.stubGlobal('open', open);
    });
    afterEach(() => vi.unstubAllGlobals());

    it('öffnet die Live-Seite eines Bildes nur vergrößert und über den Knopf', async () => {
      const el = await mount({ source: source({ page: 'https://example.org/live' }) });
      expect(el.shadowRoot!.querySelector('button.page')).toBeNull();
      el.expanded = true;
      await el.updateComplete;
      const toggled = vi.fn();
      el.addEventListener('tc-toggle', toggled);
      el.shadowRoot!.querySelector<HTMLElement>('button.page')!.click();
      expect(open).toHaveBeenCalledWith('https://example.org/live', '_blank');
      expect(toggled).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(45_000);
      expect(opened.close).toHaveBeenCalled();
    });

    it('lädt nichts ein und sagt, dass Antippen die Seite öffnet', async () => {
      const el = await mount({ source: link() });
      expect(el.shadowRoot!.querySelector('img, iframe, video, a')).toBeNull();
      expect(text(el)).toContain('öffnet die Seite');
      expect(open).not.toHaveBeenCalled();
    });

    it('öffnet die Seite beim Antippen in einem neuen Tab und schließt ihn nach der eingestellten Zeit von selbst', async () => {
      const el = await mount({ source: link(), linkCloseS: 45 });
      q<HTMLElement>(el, '.hit')!.click();
      await el.updateComplete;
      expect(open).toHaveBeenCalledWith('https://example.org/seite', '_blank');
      expect(text(el)).toContain('schließt sich nach 45 s');
      vi.advanceTimersByTime(44_000);
      expect(opened.close).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1_000);
      await el.updateComplete;
      expect(opened.close).toHaveBeenCalledTimes(1);
      expect(text(el)).toContain('öffnet die Seite');
    });

    it('öffnet keinen zweiten Tab, solange der erste offen ist, und meldet kein Vergrößern', async () => {
      const el = await mount({ source: link() });
      const seen: string[] = [];
      document.body.addEventListener('tc-toggle', () => seen.push('x'));
      q<HTMLElement>(el, '.hit')!.click();
      q<HTMLElement>(el, '.hit')!.click();
      expect(open).toHaveBeenCalledTimes(1);
      expect(seen).toEqual([]);
    });

    it('schließt den Tab und den Zeitgeber, wenn die Kachel entfernt wird', async () => {
      const el = await mount({ source: link() });
      q<HTMLElement>(el, '.hit')!.click();
      el.remove();
      expect(opened.close).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(0);
    });

    it('sagt es, wenn der Browser das Öffnen blockiert', async () => {
      open.mockReturnValue(null);
      const el = await mount({ source: link() });
      q<HTMLElement>(el, '.hit')!.click();
      await el.updateComplete;
      expect(text(el)).toContain('Pop-ups');
      expect(vi.getTimerCount()).toBe(0);
    });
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
