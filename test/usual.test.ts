import { compareToUsual, usualMinutes } from '../src/usual';

// Montag, 7. Dezember 2026, 08:10 Ortszeit
const NOW = new Date(2026, 11, 7, 8, 10);
const hourAt = (daysAgo: number, hour: number) => new Date(2026, 11, 7 - daysAgo, hour, 0).getTime();

describe('usualMinutes', () => {
  it('nimmt den Median derselben Stunde am selben Wochentag der Vorwochen', () => {
    const rows = [
      { start: hourAt(7, 8), mean: 26 },
      { start: hourAt(14, 8), mean: 30 },
      { start: hourAt(21, 8), mean: 27 },
      { start: hourAt(7, 9), mean: 99 },
      { start: hourAt(6, 8), mean: 99 },
    ];
    expect(usualMinutes(rows, NOW)).toBe(27);
  });

  it('lässt die laufende Stunde von heute aus', () => {
    const rows = [{ start: hourAt(0, 8), mean: 60 }, { start: hourAt(7, 8), mean: 20 }, { start: hourAt(14, 8), mean: 22 }];
    expect(usualMinutes(rows, NOW)).toBe(21);
  });

  it('versteht Zeitangaben als Text und überspringt Zeilen ohne Mittelwert', () => {
    const rows = [
      { start: new Date(hourAt(7, 8)).toISOString(), mean: 20 },
      { start: hourAt(14, 8), mean: 24 },
      { start: hourAt(21, 8), mean: null },
      { start: hourAt(28, 8) },
    ];
    expect(usualMinutes(rows, NOW)).toBe(22);
  });

  it('gibt ohne mindestens zwei Vergleichswerte nichts zurück', () => {
    expect(usualMinutes([{ start: hourAt(7, 8), mean: 20 }], NOW)).toBeNull();
    expect(usualMinutes([], NOW)).toBeNull();
    expect(usualMinutes(undefined, NOW)).toBeNull();
  });
});

describe('compareToUsual', () => {
  it('nennt kleine Abweichungen „wie üblich“', () => {
    expect(compareToUsual(28, 27)).toEqual({ diff: 1, level: 'normal', label: 'wie üblich' });
    expect(compareToUsual(25, 27).label).toBe('wie üblich');
  });

  it('stuft deutlich längere Fahrzeiten als erhöht und stark erhöht ein', () => {
    expect(compareToUsual(35, 27)).toEqual({ diff: 8, level: 'warn', label: '+8 min' });
    expect(compareToUsual(45, 27)).toEqual({ diff: 18, level: 'bad', label: '+18 min' });
    expect(compareToUsual(11, 8)).toEqual({ diff: 3, level: 'warn', label: '+3 min' });
  });

  it('zeigt deutlich kürzere Fahrzeiten mit Minuszeichen', () => {
    expect(compareToUsual(20, 27)).toEqual({ diff: -7, level: 'good', label: '−7 min' });
  });
});
