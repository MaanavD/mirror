import { fresh, timeLabel, MINUTE } from './attention.js';
import { aheadFor, alarmFor, lightingFor, streamFor, headlineFor, focusTasks, skyFor, durationLabel, lastNightFor } from './day-model.js';
import { sleepSchedule, scheduleFromState, phaseAt } from './sleep-model.js';

/*
  Renders /api/state onto the glass. Three inputs decide what shows:
    phase    (sleep-model)  day · winddown · bedtime · night · morning
    linger   (presence)     standing at the mirror ≥ 8s reveals the second layer
    data     (modules)      a module that is stale or empty simply isn't there
*/

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const mirror = params.get('view') === 'mirror';
const example = params.get('example');
const cacheKey = 'hermy.brief.state.v1';
const LINGER_MS = 8_000;

let state = null;
let spoken = null;
let presentSince = null;
let lastClock = '';
let speechTimer;
const signatures = new Map();
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

// ── helpers ────────────────────────────────────────────────────────────────
function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = String(text);
  return n;
}
function reveal(target) {
  if (reducedMotion.matches || document.hidden) return;
  target.getAnimations().forEach((a) => a.cancel());
  target.animate([{ opacity: 0.35, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }],
    { duration: 420, easing: 'cubic-bezier(.2,.7,.2,1)' });
}
/** Rebuild a region only when what it shows actually changed. */
function replace(id, signature, build) {
  const sig = JSON.stringify(signature);
  if (signatures.get(id) === sig) return;
  signatures.set(id, sig);
  const target = $(id);
  const before = target.textContent;
  target.replaceChildren(...build().filter(Boolean));
  if (before && before !== target.textContent) reveal(target);
}
const t = (value, zone) => timeLabel(value, zone);
const minuteOf = (now) => Math.floor(now / MINUTE);
function relative(at, now) {
  const ms = at - now;
  if (ms <= MINUTE) return 'now';
  return ms < 60 * MINUTE ? `in ${Math.ceil(ms / MINUTE)} min` : `in ${durationLabel(ms)}`;
}
function weatherGlyph(code) {
  return code === 0 ? '☀' : code <= 2 ? '◐' : code <= 3 ? '☁' : code <= 48 ? '≋'
    : code >= 71 && code <= 77 ? '❄' : code >= 95 ? 'ϟ' : '☂';
}
const deg = (v) => (Number.isFinite(v) ? `${Math.round(v)}°` : '—');

// ── context ────────────────────────────────────────────────────────────────
function scheduleNow(now, zone) {
  const fromServer = scheduleFromState(state?.sleep);
  if (fromServer) return { ...fromServer, phase: phaseAt(fromServer, now) };
  const m = state?.modules ?? {};
  return sleepSchedule({ now, zone, calendar: m.calendar, wellness: m.wellness });
}
const lingering = () => presentSince != null && Date.now() - presentSince >= LINGER_MS;

// ── time, weather, headline ───────────────────────────────────────────────────────────────
function renderClock(now, zone) {
  const text = timeLabel(now, zone);
  if (text === lastClock) return;
  lastClock = text;
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit', hour12: true })
    .formatToParts(new Date(now));
  $('time').textContent = parts.filter((p) => ['hour', 'minute', 'literal'].includes(p.type)).map((p) => p.value).join('').trim();
  $('period').textContent = parts.find((p) => p.type === 'dayPeriod')?.value ?? '';
  $('date').textContent = new Intl.DateTimeFormat('en-US', { timeZone: zone, weekday: 'long', month: 'long', day: 'numeric' })
    .format(new Date(now));
}

function renderNowWeather(now, zone, phase) {
  const sky = skyFor(state, now, zone, phase);
  replace('deg', [sky?.code, sky?.temp], () => sky ? [el('span', 'glyph', weatherGlyph(sky.code)), el('span', '', deg(sky.temp))] : []);
  replace('now-weather', sky, () => sky ? [...sky.lines.map((l) => el('p', l.tone, l.text)), sky.more ? el('p', 'more', sky.more) : null] : []);
}

function renderHeadline(h, current, now) {
  const node = $('headline');
  node.className = `headline ${h.tone}`;
  replace('headline', [h, current ? minuteOf(now) : null], () => {
    if (h.tone === 'none') return [];
    const out = [el('p', 'kw', h.label), el('p', 'title', h.title), h.detail ? el('p', 'ctx', h.detail) : null];
    if (current && h.tone === 'now') {
      const bar = el('div', 'bar'), fill = el('span');
      fill.style.width = `${Math.min(100, Math.max(0, ((now - current.at) / (current.end - current.at)) * 100))}%`;
      bar.append(fill);
      out.push(bar);
    }
    return out;
  });
}

// ── rest of today ───────────────────────────────────────────────
function streamRow(r, now, zone, sleep, alarm) {
  const li = el('li', r.kind);
  const meta = (text) => li.append(el('p', 'meta', text));
  const title = (text) => li.append(el('p', 'title', text));
  if (r.kind === 'event') {
    if (r.now) li.classList.add('now');
    else if (r.at - now <= 15 * MINUTE) li.classList.add('soon');
    meta(r.now ? `now · until ${t(r.end, zone)}` : `${t(r.at, zone)} · ${relative(r.at, now)}`);
    title(r.title);
    if (r.location) li.append(el('p', 'sub', r.location));
  } else if (r.kind === 'gap') {
    title(`${durationLabel(r.end - Math.max(r.at, now))} free${r.beforeBed ? ' before bed' : ''}`);
  } else if (r.kind === 'cutoff') {
    if (r.live) li.classList.add('live');
    meta(r.end ? `${t(r.at, zone)}–${t(r.end, zone)}` : t(r.at, zone));
    title(r.title);
    if (r.sub) li.append(el('p', 'sub', r.sub));
  } else if (r.kind === 'bed') {
    // At wind-down the headline is already counting down to it.
    meta(sleep.phase === 'winddown' ? t(r.at, zone) : `${t(r.at, zone)} · ${relative(r.at, now)}`);
    title(alarm?.at ? `Bed → alarm ${t(alarm.at, zone)}` : `Bed → up ${t(sleep.wakeAt, zone)}`);
    if (alarm?.at && alarm.how) li.append(el('p', 'sub', alarm.how));
    else if (r.basis === 'first meeting' && r.firstMeeting) li.append(el('p', 'sub', `for ${t(r.firstMeeting.at, zone)} ${r.firstMeeting.title}`));
  } else if (r.kind === 'tomorrow') {
    meta(t(r.at, zone));
    title(r.title);
  }
  return li;
}

function renderStream(stream, headline, now, sleep) {
  const { zone } = stream;
  const winddown = sleep.phase === 'winddown';
  $('stream-heading').textContent = sleep.phase === 'morning' ? 'Today' : winddown ? 'Tonight' : 'Rest of today';
  // Whatever the headline names is not repeated in the rail.
  const rows = stream.rows.filter((r) => r.id == null || r.id !== headline.eventId);
  const glance = winddown ? 6 : 4;
  const night = sleep.phase === 'morning' ? lastNightFor(state, now) : null, alarm = alarmFor(state, now, sleep, zone);
  replace('stream', [rows, stream.tomorrow, minuteOf(now), sleep.wakeAt, sleep.phase, night, alarm], () => {
    const out = rows.map((r, i) => {
      const li = streamRow(r, now, zone, sleep, alarm);
      if (i >= glance && r.kind !== 'bed') li.classList.add('extra');
      return li;
    });
    // The morning opens with the night it just came out of.
    if (sleep.phase === 'morning') {
      const li = el('li', `slept${night ? '' : ' missing'}`);
      li.append(el('p', 'meta', night?.pending ? 'Eight Sleep · syncing' : night ? `Last night · woke ${t(night.wakeAt, zone)}` : 'Last night'),
        el('p', 'title', night?.asleep ? `${night.asleep} asleep${night.pending ? ' so far' : ''}` : night?.pending ? 'Waiting for sleep data' : 'Not recorded'));
      if (Number.isFinite(night?.score)) li.append(el('p', 'sub', `Eight Sleep score ${night.score}`));
      else if (!night) li.append(el('p', 'sub', 'No Eight Sleep session'));
      out.unshift(li);
    }
    if (stream.tomorrow.length) {
      const brk = el('li', 'day-break');
      brk.append(el('p', 'meta', 'Tomorrow'));
      out.push(brk, ...stream.tomorrow.map((r) => streamRow(r, now, zone, sleep)));
    }
    if (!out.length) out.push(el('li', 'gap', stream.calendarReady ? 'Nothing else scheduled' : 'Calendar reconnecting'));
    return out;
  });
  $('all-day').hidden = !stream.allDay.length;
  $('all-day').textContent = stream.allDay.join(' · ');
  const note = $('stream-note');
  note.hidden = stream.calendarReady;
  note.textContent = stream.calendarReady ? '' : 'Calendar update delayed';
}

// ── focus and what's coming ───────────────────────────────────────────────
function renderFocus(now) {
  const tasks = focusTasks(state, now, 4);
  $('focus-block').hidden = !tasks.length;
  replace('focus', tasks.map((x) => [x.id, x.reason, x.title]), () => tasks.map((task, i) => {
    const row = el('div', `item${i >= 2 ? ' extra' : ''}`);
    row.append(el('p', 'meta', `${task.source === 'work' ? 'Work' : 'Personal'} · ${task.reason}`), el('p', 'title', task.title));
    return row;
  }));
}

function renderAhead(m, now, zone, stream) {
  // Tomorrow's own list has already named these.
  const items = aheadFor(state, now, zone, { skip: [...stream.rows, ...stream.tomorrow].map((r) => r.title) });
  const progress = fresh(m.progress, 'progress', now) ? m.progress.data : null;
  const week = progress?.trackingSince ? progress.weekCount : 0;
  $('ahead-block').hidden = !items.length && !week;
  replace('ahead', [items, week], () => {
    const out = items.map((i) => {
      const row = el('div', 'count');
      const days = el('div', 'days', i.days === 0 ? 'today' : i.days);
      if (i.days) days.append(el('small', '', i.days === 1 ? 'day' : 'days'));
      row.append(el('p', 'kind', i.kind), el('p', 'what', i.title), days);
      return row;
    });
    if (week) {
      const p = el('p', 'week');
      p.append(el('strong', '', week), document.createTextNode(` ${week === 1 ? 'task' : 'tasks'} done this week`));
      out.push(p);
    }
    return out;
  });
}

function renderHome(m, now) {
  const lights = lightingFor(m.lights, now);
  replace('home', lights, () => {
    const row = el('div', 'lights');
    for (const l of lights) {
      const n = el('span', `light ${l.status}`);
      n.append(el('i'), document.createTextNode(l.status === 'unknown' ? `${l.name} ?` : l.name));
      if (l.percent != null) n.append(el('span', 'pct', `${l.percent}%`));
      row.append(n);
    }
    return [row];
  });
}

// ── footer ────────────────────────────────────────────────────────────
// Every open T3 Code thread is counted; the ones running or asking get a sprite.
// Three fit across the glass with a readable name.
const THREAD_LIMIT = 3;

function renderThreads(m, now, zone) {
  const data = fresh(m.threads, 'threads', now) ? m.threads.data : null;
  const threads = data?.threads ?? [];
  $('threads').hidden = !data?.open;
  if (!data?.open) return;
  replace('threads', [data.open, threads], () => {
    const count = (state) => threads.filter((x) => x.state === state).length;
    const running = count('running'), waiting = count('waiting');
    const status = el('p', 'status');
    status.append(el('span', '', `${data.open} ${data.open === 1 ? 'thread' : 'threads'} open`));
    if (running) status.append(el('span', 'running', `${running} running`));
    if (waiting) status.append(el('span', 'waiting', `${waiting} ${waiting === 1 ? 'needs' : 'need'} you`));
    const out = [status];
    for (const x of threads.slice(0, THREAD_LIMIT)) {
      const row = el('div', `thread ${x.state}${x.work ? ' work' : ''}`), copy = el('div', 'thread-copy');
      copy.append(el('p', 'name', x.title), el('p', 'since', `since ${t(Date.parse(x.since), zone)}`));
      row.append(el('span', 'thread-sprite'), copy);
      out.push(row);
    }
    if (threads.length > THREAD_LIMIT) out.push(el('p', 'thread-more', `+${threads.length - THREAD_LIMIT}`));
    return out;
  });
}

function renderMusic(m, now) {
  const d = fresh(m.spotify, 'spotify', now) ? m.spotify.data : null;
  const playing = d?.isPlaying === true && d.track;
  $('music').hidden = !playing;
  if (!playing) return;
  replace('music', [d.track, Math.round((d.progressMs / Math.max(1, d.durationMs)) * 50)], () => {
    const out = [];
    if (d.track.albumArtUrl) { const art = el('img'); art.src = d.track.albumArtUrl; art.alt = ''; out.push(art); }
    const copy = el('div', 'copy'), title = el('p', 'title', d.track.name);
    title.append(el('span', '', `  ${(d.track.artists ?? []).join(', ')}`));
    const bar = el('div', 'progress'), fill = el('span');
    fill.style.width = `${Math.min(100, Math.max(0, (d.progressMs / Math.max(1, d.durationMs)) * 100))}%`;
    bar.append(fill);
    copy.append(el('p', 'meta', 'Now playing'), title, bar);
    out.push(copy);
    return out;
  });
}

function renderHermy(m, now) {
  const speaking = spoken?.until > Date.now() || example === 'talking';
  const quote = fresh(m.quote, 'quote', now) ? m.quote.data : null;
  $('hermy').classList.toggle('speaking', speaking);
  $('hermy-note').textContent = spoken?.until > Date.now() ? spoken.text
    : quote?.text ?? 'One thing at a time.';
  $('quote-author').textContent = !speaking && quote?.author ? `— ${quote.author}` : '';
}

/** A full day while lingering can outgrow the column: drop the least urgent rows whole. */
function fitColumn() {
  const column = $('column'), room = parseFloat(getComputedStyle(column).maxHeight), last = (selector) => [...column.querySelectorAll(selector)].reverse();
  for (const n of column.querySelectorAll('.cut')) n.classList.remove('cut');
  for (const n of [...last('.week'), ...last('.count:not(:first-child)'), ...last('.item:not(:first-child)'), ...last('.stream .gap, .stream .extra')]) {
    if (column.scrollHeight <= room) return;
    n.classList.add('cut');
  }
}

// ── frame ──────────────────────────────────────────────────────────────────
function render() {
  const now = example && state?.exampleNow ? state.exampleNow : Date.now();
  const m = state?.modules ?? {};
  const zone = m.calendar?.data?.timeZone ?? 'America/Los_Angeles';
  const sleep = scheduleNow(now, zone);
  const body = document.body;
  for (const p of ['day', 'winddown', 'bedtime', 'night', 'morning']) body.classList.toggle(`phase-${p}`, sleep.phase === p);
  body.classList.toggle('warm', ['winddown', 'bedtime', 'night'].includes(sleep.phase));
  body.classList.toggle('linger', example === 'linger' || lingering());
  body.classList.toggle('soft-off', mirror && !example && state?.display?.on === false);

  const stream = streamFor(state, now, sleep, { allCutoffs: sleep.phase === 'winddown' });
  const headline = headlineFor(state, now, sleep, stream);
  renderClock(now, zone);
  renderNowWeather(now, zone, sleep.phase);
  renderHeadline(headline, stream.rows.find((r) => r.kind === 'event' && r.now), now);
  renderStream(stream, headline, now, sleep);
  renderFocus(now);
  renderAhead(m, now, zone, stream);
  renderHome(m, now);
  renderThreads(m, now, zone);
  renderMusic(m, now);
  renderHermy(m, now);
  fitColumn();
  $('stale-dot').hidden = !Object.entries(m).some(([name, entry]) =>
    ['calendar', 'weather'].includes(name) && entry?.data && !fresh(entry, name, now));
}

function accept(next) {
  if (!next?.modules) return;
  state = next;
  if (!example) try { localStorage.setItem(cacheKey, JSON.stringify(next)); } catch {}
  render();
}

// Anywhere but the kiosk, show the whole 1080×1920 canvas scaled to fit.
function fit() {
  if (mirror) return;
  const scale = Math.min(innerWidth / 1080, innerHeight / 1920);
  const board = $('dashboard');
  board.style.transform = `scale(${scale})`;
  board.style.marginLeft = `${Math.max(0, (innerWidth - 1080 * scale) / 2)}px`;
}
addEventListener('resize', fit);
fit();
// The fallback font is wider and may have pushed rows out.
document.fonts.ready.then(fitColumn);

if (example) {
  const bar = $('example-bar');
  bar.hidden = false;
  bar.textContent = `Example · ${example} · sample data`;
  const { exampleState } = await import('./dashboard-examples.js');
  accept(exampleState(example, Date.now()));
} else {
  try { state = JSON.parse(localStorage.getItem(cacheKey)); } catch { state = null; }
  render();
  let polling = false;
  const poll = async () => {
    if (polling) return;
    polling = true;
    try {
      const r = await fetch('/api/state?view=dashboard', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
      if (r.ok) accept(await r.json());
    } catch {} finally { polling = false; }
  };
  poll();
  const stream = new EventSource('/api/events?view=dashboard');
  stream.addEventListener('state', (e) => { try { accept(JSON.parse(e.data)); } catch {} });
  stream.addEventListener('say', (e) => {
    try {
      const d = JSON.parse(e.data);
      spoken = { text: String(d.text ?? '').slice(0, 220), until: Date.now() + Math.min(Number(d.holdMs) || 20_000, 60_000) };
      clearTimeout(speechTimer);
      speechTimer = setTimeout(() => { spoken = null; render(); }, spoken.until - Date.now());
      render();
    } catch {}
  });
  stream.addEventListener('sensors', (e) => {
    try {
      const present = JSON.parse(e.data).present === true;
      presentSince = present ? presentSince ?? Date.now() : null;
    } catch {}
  });
  // Within the one-minute freshness window of threads and lights, even without SSE.
  setInterval(poll, 15_000);
}
setInterval(render, 5_000);
// Burn-in: drift the whole canvas a few pixels every ten minutes.
if (mirror && !reducedMotion.matches) {
  setInterval(() => {
    $('dashboard').style.translate = `${Math.round(Math.random() * 6 - 3)}px ${Math.round(Math.random() * 6 - 3)}px`;
  }, 10 * MINUTE);
}
