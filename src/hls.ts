import Hls from 'hls.js/light';

/** Startet einen HLS-Stream im Videoelement und gibt eine Funktion zum Abräumen zurück. */
export function attachHls(video: HTMLVideoElement, url: string, onError: () => void): () => void {
  const play = () => void video.play().catch(() => undefined);

  if (video.canPlayType('application/vnd.apple.mpegurl')) {
    video.addEventListener('error', onError);
    video.src = url;
    play();
    return () => {
      video.removeEventListener('error', onError);
      video.removeAttribute('src');
      video.load();
    };
  }

  if (!Hls.isSupported()) {
    onError();
    return () => undefined;
  }

  const hls = new Hls();
  hls.on(Hls.Events.ERROR, (_event, data) => {
    if (data.fatal) onError();
  });
  hls.on(Hls.Events.MANIFEST_PARSED, play);
  hls.loadSource(url);
  hls.attachMedia(video);
  return () => hls.destroy();
}
