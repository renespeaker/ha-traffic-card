import { leaveBy, overallStatus } from '../src/status';

describe('overallStatus', () => {
  const quiet = { routes: [], notices: [], alerts: [] };

  it('meldet ohne Auffälligkeiten eine ruhige Lage', () => {
    expect(overallStatus(quiet)).toEqual({ level: 'ok', label: 'Lage ruhig', reasons: [] });
    expect(overallStatus({ ...quiet, routes: [{ name: 'R', level: 'normal', label: 'wie üblich' }, { name: 'S', level: 'good', label: '−5 min' }] }).level).toBe('ok');
  });

  it('wird gelb bei erhöhter Fahrzeit, einer Autobahnwarnung oder einer mittleren Warnung', () => {
    expect(overallStatus({ ...quiet, routes: [{ name: 'Beuel → Köln', level: 'warn', label: '+8 min' }] })).toEqual({
      level: 'warn', label: 'Lage angespannt', reasons: ['Beuel → Köln +8 min'],
    });
    expect(overallStatus({ ...quiet, notices: [{ road: 'A59', kind: 'warning', title: 'A59 | Köln - Bonn', detail: 'Stau' }] }).level).toBe('warn');
    expect(overallStatus({ ...quiet, alerts: [{ event: 'GLÄTTE', headline: '', severity: 'moderate', expires: '' }] }).reasons).toEqual(['GLÄTTE']);
  });

  it('wird rot bei stark erhöhter Fahrzeit oder einer schweren Warnung und nennt das Schwerste zuerst', () => {
    const status = overallStatus({
      routes: [{ name: 'A', level: 'warn', label: '+4 min' }, { name: 'B', level: 'bad', label: '+18 min' }],
      notices: [],
      alerts: [{ event: 'ORKAN', headline: '', severity: 'extreme', expires: '' }],
    });
    expect(status.level).toBe('bad');
    expect(status.label).toBe('Lage kritisch');
    expect(status.reasons).toEqual(['B +18 min', 'ORKAN', 'A +4 min']);
  });

  it('lässt Sperrungen und leichte Warnungen die Lage nicht verschlechtern', () => {
    expect(overallStatus({
      routes: [],
      notices: [{ road: 'A565', kind: 'closure', title: 'A565 | Bonn-Nord', detail: '' }],
      alerts: [{ event: 'FROST', headline: '', severity: 'minor', expires: '' }],
    }).level).toBe('ok');
  });
});

describe('leaveBy', () => {
  const at = (h: number, m: number) => new Date(2026, 11, 8, h, m);

  it('nennt die späteste Abfahrt für die Ankunftszeit', () => {
    expect(leaveBy('08:00', 38, at(6, 30))).toEqual({ time: '07:22', state: 'later' });
  });
  it('mahnt in den letzten zehn Minuten und meldet, wenn es zu spät ist', () => {
    expect(leaveBy('08:00', 38, at(7, 15))).toEqual({ time: '07:22', state: 'soon' });
    expect(leaveBy('08:00', 38, at(7, 30))).toEqual({ time: '07:22', state: 'late' });
  });
  it('zeigt nach der Ankunftszeit nichts mehr und lehnt unlesbare Zeiten ab', () => {
    expect(leaveBy('08:00', 38, at(8, 1))).toBeNull();
    expect(leaveBy('25:00', 38, at(6, 0))).toBeNull();
    expect(leaveBy('', 38, at(6, 0))).toBeNull();
  });
});
