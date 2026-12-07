import { buildAttribution } from '../src/attribution';
import type { Source } from '../src/catalog';

function source(id: string, attribution?: string): Source {
  return { id, name: id, group: 'G', kind: 'image', url: 'https://example.org/' + id, access: 'direct', attribution };
}

describe('buildAttribution', () => {
  it('nennt jede Quelle einmal in der Reihenfolge des ersten Auftretens', () => {
    const a = source('a', 'Quelle A');
    const b = source('b', 'Quelle B');
    const a2 = source('a2', 'Quelle A');
    expect(buildAttribution([a, b, a2])).toBe('Quelle A · Quelle B');
  });
  it('gibt ohne Nennungstexte eine leere Zeichenkette zurück', () => {
    expect(buildAttribution([source('ohne')])).toBe('');
  });
});
