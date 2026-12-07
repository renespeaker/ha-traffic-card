import type { Source } from './catalog';

/** Baut die Quellenzeile: jeder Nennungstext einmal, in der Reihenfolge des ersten Auftretens. */
export function buildAttribution(sources: Source[]): string {
  const texts: string[] = [];
  for (const source of sources) {
    const text = source.attribution?.trim();
    if (text && !texts.includes(text)) texts.push(text);
  }
  return texts.join(' · ');
}
