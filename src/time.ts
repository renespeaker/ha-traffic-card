/** Hängt einen Zeitwert an die Adresse, damit der Browser das Bild neu holt statt aus dem Zwischenspeicher. */
export function withCacheBuster(url: string, nowMs: number): string {
  return `${url}${url.includes('?') ? '&' : '?'}t=${nowMs}`;
}

/**
 * Veraltet ist eine Quelle, deren letzter erfolgreicher Abruf länger zurückliegt als das Doppelte ihres Takts.
 * Ohne Takt oder vor dem ersten Erfolg gilt sie nicht als veraltet.
 */
export function isStale(lastOkMs: number | null, intervalS: number | undefined, nowMs: number): boolean {
  if (lastOkMs === null || intervalS === undefined) return false;
  return nowMs - lastOkMs > 2 * intervalS * 1000;
}

export function intervalLabel(intervalS: number | undefined): string {
  if (intervalS === undefined) return '';
  if (intervalS >= 3600) return 'stündlich';
  if (intervalS < 60) return `${intervalS} s`;
  return `${Math.round(intervalS / 60)} min`;
}
