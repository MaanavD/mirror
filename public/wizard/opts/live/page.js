// Loads the real state (or an invented one), draws it, and either follows the sensors or shows one frame for looking at.
//   Always add &preview outside the wall, or the guard may switch the wall back to the default.
//   ?notrial&t=9            one still, no sensors           &linger[=seconds]   with the second layer
//   ?notrial                loops the 15 s                  ?state=sample       the invented busy day
//   ?example=morning        an example of the default's     &at=22:40           pretend it is this time
import { moment, remindFor } from './moment.js';
import { draw, drawing } from './map.js';
import { wall } from './wall.js';
import { localInstant } from '/day-model.js';
import { dateKey } from '/attention.js';

// The mirror's models make a new date formatter for every single date, which is most of what they cost on the Pi. Same formatters, made once.
{ const Real = Intl.DateTimeFormat, made = new Map(); Intl.DateTimeFormat = function (zone, o) { const k = JSON.stringify([zone, o]); let f = made.get(k); if (!f) made.set(k, f = new Real(zone, o)); return f; }; Intl.DateTimeFormat.prototype = Real.prototype; Intl.DateTimeFormat.supportedLocalesOf = Real.supportedLocalesOf; }
const Q = new URLSearchParams(location.search), svg = document.getElementById('s'), json = async (u) => { for (let i = 0; ; i++) try { return await (await fetch(u, { cache: 'no-store', signal: AbortSignal.timeout(8000) })).json(); } catch (e) { if (i >= 2) throw e; await new Promise((r) => setTimeout(r, 1500)); } }; // one dropped request at boot must not leave the wall black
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
  let fresh = false, busy = false; setInterval(async () => { if (busy) return; busy = true; await load(); fresh = !invented; busy = false; }, 15000);
  const es = new EventSource('/api/events?view=dashboard'); es.addEventListener('state', (e) => { try { const s = JSON.parse(e.data); if (!invented && s?.modules) { state = s; fresh = true; } } catch {} });
  es.addEventListener('say', (e) => { try { const d = JSON.parse(e.data); voice = { text: String(d.text ?? '').slice(0, 220), until: Date.now() + Math.min(Number(d.holdMs) || 20000, 60000) }; } catch {} });
  // The map for the next arrival is always made beforehand, a few milliseconds at a time, so an arrival only has to start the pen.
  let M = null, looked = 0, begun = -1e9, minute = 0, face = null, last = 0, spare = null, job = null, drawn = '';
  // A note about something going on is stamped with this very second. Rounded, or the whole map would be made again every 20 s while it is sunny.
  const key = (m) => JSON.stringify([m.day, m.phase, m.weather, m.sleepLine, m.date, m.allDay, m.events.map((e) => [e.id, e.at, e.end, e.title, e.past, e.on]), m.notes.map((q) => ({ ...q, at: Math.floor(q.at / 6e5) })), m.bed, m.lamps?.map((l) => l.id), m.threads, m.linger, m.stale, Math.floor(m.now / 18e5)]);
  const see = () => { M = look(); M.key = key(M); looked = Date.now(); fresh = false; return M; }, dark = () => performance.now() - last > 1500;
  const hang = (m) => { if (svg.firstChild !== m.root) svg.replaceChildren(m.root); map = m; };
  const make = () => { const m = M; job = { key: m.key, it: drawing(document.createElement('div'), m) }; };
  const work = (ms) => { const t = performance.now(); let r; do { r = job.it.next(); if (r.done) { spare = Object.assign(r.value, { key: job.key }); job = null; if (dark()) { hang(spare); spare = null; } return true; } } while (performance.now() - t < ms); return false; };
  const ready = () => map?.key === M.key || spare?.key === M.key;
  const later = window.requestIdleCallback ? (f) => requestIdleCallback(f, { timeout: 300 }) : (f) => setTimeout(f, 30);
  const pump = () => { if (!job) return; try { work(4); } catch (err) { console.error(err); job = null; return; } if (job) later(pump); };
  setInterval(() => { if (!state || performance.now() - begun < 10000) return; /* not while the pen moves */ const age = Date.now() - looked; if (!(age > 20000 || (fresh && age > 2000))) return; try { see(); } catch (err) { console.error(err); return; } if (!ready() && job?.key !== M.key) { make(); later(pump); } }, 1000);
  const all = () => { while (job && !work(1e9)); };
  see(); make(); later(pump);
  wall({
    events: es,
    build() { if (!state) return false; try {
      if (!M || Date.now() - looked > 25000 || M.remind !== remindFor(state, now())) see(); last = performance.now();
      if (map?.key !== M.key) { if (spare?.key !== M.key) { if (job?.key !== M.key) make(); all(); } if (spare) { hang(spare); spare = null; } }
      map.reset(M); begun = performance.now(); } catch (err) { console.error(err); return false; } drawn = map.moment.phase; minute = 0; svg.style.translate = `${Math.round(Math.random() * 6 - 3)}px ${Math.round(Math.random() * 6 - 3)}px`; return true; }, // a few pixels' drift against burn-in
    tick(amb) { const n = Math.floor(now() / 6e4); if (n !== minute || face !== M) { minute = n; if (face === M) see(); face = M; map.tick(M, amb); } map.say(voice?.until > Date.now() ? voice.text : '', amb); },
    held: () => !!remindFor(state, now()),
    phase: () => M.phase !== drawn,
    penned: () => [map.end, map.lingerEnd], // seconds until the map, and then the linger layer, stand finished
    seek: (t, o) => { last = performance.now(); map.seek(t, o); },
  });
  window.ready = 1;
}
