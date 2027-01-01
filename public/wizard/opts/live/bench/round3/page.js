// Loads the real state (or an invented one), draws it, and either follows the sensors or shows one frame for looking at.
//   ?notrial&t=9            one still, no sensors           &linger[=seconds]   with the second layer
//   ?notrial                loops the 15 s                  ?state=sample       the invented busy day
//   ?example=morning        an example of the default's     &at=22:40           pretend it is this time
import { moment } from './moment.js';
import { draw } from './map.js';
import { wall } from './wall.js';
import { localInstant } from '/day-model.js';
import { dateKey } from '/attention.js';

const Q = new URLSearchParams(location.search), svg = document.getElementById('s'), json = async (u) => (await fetch(u, { cache: 'no-store', signal: AbortSignal.timeout(8000) })).json();
const presets = await json('presets.json'); let state = null, shift = 0, map = null, voice = null;
for (const f of ['176px Alm', 'italic 34px Fell', '34px Fell', '26px SC']) await document.fonts.load(f); await document.fonts.ready;
const now = () => Date.now() + shift, look = () => moment(state, now(), presets);

const example = Q.get('example'), invented = example || Q.get('state') === 'sample';
if (example) { state = (await import('/dashboard-examples.js')).exampleState(example, Date.now()); shift = state.exampleNow - Date.now(); }
else if (invented) { state = await json('state.sample.json'); shift = state.sampleNow ? Date.parse(state.sampleNow) - Date.now() : 0; }
else { try { state = JSON.parse(localStorage.getItem('hermy.brief.state.v1')); } catch {} } // what the default dashboard last saw, until the first answer
// An invented day must never be replaced by the real one, and has to stay fresh however long the page is open.
const load = async () => { if (invented) { for (const e of Object.values(state.modules)) if (example !== 'stale') e.fetchedAt = now(); return; } try { const s = await json('/api/state?view=dashboard'); if (s?.modules) state = s; } catch {} }; if (!invented) await load();
if (Q.has('at')) { const zone = state.modules.calendar?.data?.timeZone ?? 'America/Los_Angeles', [h, m] = Q.get('at').split(':').map(Number); shift = localInstant(Q.get('day') ?? dateKey(now(), zone), h, zone, m) - Date.now(); if (!invented) delete state.sleep; }
if (invented || Q.has('at')) for (const e of Object.values(state.modules)) if (example !== 'stale') { e.fetchedAt = now(); e.stale = false; }

if (Q.has('notrial')) {
  const linger = Q.has('linger') ? +(Q.get('linger') || 99) : -1; map = draw(svg, look());
  window.map = map; window.seek = (t, o) => map.seek(t, { linger, ...o }); if (Q.has('t')) window.seek(+Q.get('t')); else { const t0 = performance.now(); (function f(n) { window.seek(((n - t0) / 1000) % 15); requestAnimationFrame(f); })(t0); }
  window.ready = 1;
} else {
  let busy = false; setInterval(async () => { if (busy) return; busy = true; await load(); busy = false; }, 15000);
  const es = new EventSource('/api/events?view=dashboard'); es.addEventListener('state', (e) => { try { const s = JSON.parse(e.data); if (!invented && s?.modules) state = s; } catch {} });
  es.addEventListener('say', (e) => { try { const d = JSON.parse(e.data); voice = { text: String(d.text ?? '').slice(0, 220), until: Date.now() + Math.min(Number(d.holdMs) || 20000, 60000) }; } catch {} });
  let drawn = '';
  wall({
    build() { if (!state) return false; try { map = draw(svg, look()); } catch (err) { console.error(err); return false; } drawn = map.moment.phase; svg.style.translate = `${Math.round(Math.random() * 6 - 3)}px ${Math.round(Math.random() * 6 - 3)}px`; return true; }, // a few pixels' drift against burn-in
    tick(amb) { const m = look(); map.tick(m, amb); map.say(voice?.until > Date.now() ? voice.text : '', amb); map.next = m.phase; },
    phase: () => map.next && map.next !== drawn,
    seek: (t, o) => map.seek(t, o),
  });
  window.ready = 1;
}
