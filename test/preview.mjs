// Vorschau-Bilder mit ausgedachten Beispieldaten: npm run build && node test/preview.mjs  → docs/vorschau*.png
// Strecken, Fahrzeiten und Meldungen sind erfunden; Kamerabilder und Karten werden hier durch Platzhalter ersetzt.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const card = readFileSync('dist/ha-traffic-card.js', 'utf8');
const NOW = new Date('2026-12-18T07:31:00+01:00');
const HOUR = 3600000;

// [entity_id, Name, Minuten jetzt, üblich, Weg]
const ROUTES = [
  ['sensor.waze_buero', 'Büro', 12, 15, 'B 56'],
  ['sensor.waze_hauptbahnhof', 'Hauptbahnhof', 23, 19, 'A59'],
  ['sensor.waze_innenstadt', 'Innenstadt', 9, 9, 'Kennedybrücke'],
  ['sensor.waze_flughafen', 'Flughafen', 41, 30, 'A59'],
];

function makeHass(dark) {
  const states = {};
  const stats = {};
  const hist = {};
  for (const [id, name, cur, usual, route] of ROUTES) {
    states[id] = { entity_id: id, state: String(cur), last_updated: new Date(NOW.getTime() - 60000).toISOString(), attributes: { friendly_name: name, attribution: 'Powered by Waze', unit_of_measurement: 'min', route } };
    stats[id] = [];
    for (let t = NOW.getTime() - 28 * 24 * HOUR; t < NOW.getTime(); t += HOUR) {
      const d = new Date(t);
      const h = d.getHours();
      const wd = (d.getDay() + 6) % 7;
      const peak = wd < 5 ? Math.exp(-((h - 7.5) ** 2) / 2) * 0.3 + Math.exp(-((h - 17) ** 2) / 3) * 0.25 : 0;
      stats[id].push({ start: t, end: t + HOUR, mean: usual * (0.8 + peak) });
    }
    hist[id] = [0, 15, 30, 40].map((m, i) => ({ s: String(cur - (cur - usual) * (1 - i / 3) * 0.6), lu: (NOW.getTime() - (45 - m) * 60000) / 1000 }));
  }
  return {
    states,
    config: { latitude: 50.73, longitude: 7.1 },
    themes: { darkMode: dark },
    callWS: async (msg) => (msg.type === 'recorder/statistics_during_period' ? stats : msg.type === 'history/history_during_period' ? hist : null),
  };
}

const sky = (seed) => `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${205 + seed * 7},45%,${62 - seed * 3}%)"/><stop offset="1" stop-color="hsl(210,35%,78%)"/></linearGradient></defs><rect width="640" height="360" fill="url(#g)"/><rect y="190" width="640" height="170" fill="#5c6b5a"/><rect y="230" width="640" height="60" fill="#6f7377"/><rect y="257" width="640" height="5" fill="#d8d8d0" stroke-dasharray="30 20"/></svg>`;
const MAP = `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#e8efe4"><svg viewBox="0 0 400 400" width="100%" height="100%" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg"><path d="M-10 110 L410 320" stroke="#2e9e45" stroke-width="16" fill="none"/><path d="M160 -10 L230 410" stroke="#2e9e45" stroke-width="7" fill="none"/><path d="M300 -10 L70 410" stroke="#d99a1e" stroke-width="10" fill="none"/><path d="M-10 260 Q200 230 410 170" stroke="#9fb7c9" stroke-width="5" fill="none"/></svg></body>`;
const PAGE = (label) => `<!doctype html><meta charset="utf-8"><body style="margin:0;height:100vh;display:grid;place-items:center;background:linear-gradient(#7d9fbf,#5f6e60);font:13px system-ui;color:#fff">${label}</body>`;
const AUTOBAHN = {
  warning: { A59: [{ title: 'A59 | Köln - Bonn', subtitle: 'Stau, 2 km', future: false, abnormalTrafficType: 'STATIONARY_TRAFFIC', coordinate: { lat: '50.76', long: '7.10' } }] },
  roadworks: { A562: [{ title: 'A562 | Bonn-Rheinaue - Bonn-Ost', subtitle: 'Fahrbahnerneuerung', future: true, startTimestamp: new Date(NOW.getTime() + 36 * HOUR).toISOString(), description: [`Beginn: ${new Date(NOW.getTime() + 36 * HOUR).toLocaleDateString('de-DE')}`, `Ende: ${new Date(NOW.getTime() + 60 * HOUR).toLocaleDateString('de-DE')}`], coordinate: { lat: '50.71', long: '7.14' } }] },
};

const shots = [['docs/vorschau.png', false], ['docs/vorschau-dunkel.png', true]];
const browser = await chromium.launch();
for (const [file, dark] of shots) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1024 }, deviceScaleFactor: Number(process.env.DSF || 2), timezoneId: 'Europe/Berlin', locale: 'de-DE' });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(NOW);
  page.on('pageerror', (e) => console.log('Seitenfehler:', e.message));
  let n = 0;
  await page.route('**/*', (route) => {
    const req = route.request();
    const url = req.url();
    if (url.startsWith('http://preview.local')) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><meta charset="utf-8"><body></body>' });
    const m = url.match(/verkehr\.autobahn\.de\/o\/autobahn\/([^/]+)\/services\/(\w+)/);
    if (m) return route.fulfill({ json: { [m[2]]: (AUTOBAHN[m[2]] || {})[decodeURIComponent(m[1])] || [] } });
    if (url.includes('pegelonline')) {
      if (url.includes('currentmeasurement')) return route.fulfill({ json: { value: 267, stateMnwMhw: 'normal' } });
      return route.fulfill({ json: [{ value: 258 }, { value: 262 }, { value: 267 }] });
    }
    if (req.resourceType() === 'image') return route.fulfill({ contentType: 'image/svg+xml', body: sky(n++ % 5) });
    if (/verkehr\.nrw|waze\.com/.test(url)) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: MAP });
    if (req.resourceType() === 'document') return route.fulfill({ contentType: 'text/html; charset=utf-8', body: PAGE('') });
    return route.fulfill({ status: 404, body: '' });
  });
  await page.goto('http://preview.local/');
  await page.setContent(`<html><head><meta charset="utf-8"></head><body style="margin:0"><div id="w" style="width:1280px;height:1024px"></div>
    <script type="module">${card}</script><script type="module">
    const NOW = new Date(${NOW.getTime()}); const HOUR = ${HOUR}; const ROUTES = ${JSON.stringify(ROUTES)};
    const el = document.createElement('traffic-card');
    el.setConfig(${JSON.stringify({ theme: dark ? 'dark' : 'light', routes: ROUTES.map(([id, name, , , via]) => ({ name, via, entities: [id] })), arrive: { Büro: '07:50' } })});
    el.style.height = '1024px';
    document.getElementById('w').appendChild(el);
    el.hass = (${makeHass.toString()})(${dark});
    </script></body></html>`);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: file });
  // Zusätzliche Ansicht: Schwenkkamera vergrößert (nur mit EXTRA=Ordner)
  if (process.env.EXTRA) {
    await page.locator('tc-tile', { hasText: 'Schwenkkamera' }).locator('.hit').click();
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${process.env.EXTRA}/gross-${dark ? 'dunkel' : 'hell'}.png` });
  }
  await ctx.close();
  console.log(file);
}
await browser.close();
