import { weekGrid, weekShade } from '../src/week';

/** Stundenwerte für vier Wochen ab Montag, 16.11.2026: werktags 8 Uhr zäh. */
function rows(): { start: number; mean: number }[] {
  const out: { start: number; mean: number }[] = [];
  for (let d = 0; d < 28; d++) {
    for (let h = 0; h < 24; h++) {
      const t = new Date(2026, 10, 16 + d, h);
      const workday = t.getDay() >= 1 && t.getDay() <= 5;
      out.push({ start: t.getTime(), mean: workday && h === 8 ? 25 : workday && h === 6 ? 10 : 12 });
    }
  }
  return out;
}

describe('Wochenübersicht', () => {
  it('bildet je Wochentag und Stunde den Median, Montag zuerst', () => {
    const g = weekGrid([rows()])!;
    expect(g.cells).toHaveLength(7);
    expect(g.cells[0]).toHaveLength(17);
    expect(g.cells[0][3]).toBe(25); // Mo 8 Uhr
    expect(g.cells[6][3]).toBe(12); // So 8 Uhr
    expect(g.min).toBe(10);
    expect(g.max).toBe(25);
    expect(g.best).toEqual({ day: 0, hour: 6, minutes: 10 });
    expect(g.worst).toEqual({ day: 0, hour: 8, minutes: 25 });
  });

  it('färbt von frei bis zäh', () => {
    const g = weekGrid([rows()])!;
    expect(weekShade(10, g)).toBe(0);
    expect(weekShade(25, g)).toBe(1);
  });

  it('braucht genug Werte', () => {
    expect(weekGrid([[{ start: Date.now(), mean: 10 }]])).toBeNull();
    expect(weekGrid([undefined])).toBeNull();
  });
});
