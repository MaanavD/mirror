import path from 'node:path';
import express from 'express';
import config from './src/config.js';
import { DiskCache } from './src/cache.js';
import { DisplayController, requireDisplayToken } from './src/display.js';
import { NightGuard } from './src/night-guard.js';
import { Reminder } from './src/reminder.js';
import { createLogger } from './src/logger.js';
import modules from './src/modules/index.js';
import { createPresenceHandler } from './src/presence.js';
import { createSensorHandler, requestWalkBy } from './src/sensors.js';
import { Scheduler } from './src/scheduler.js';
import { createEventStream } from './src/sse.js';
import { Store } from './src/store.js';
import { Voice } from './src/voice.js';
import { mountLiveDashboard, RELEASE_FILES } from './src/frontend-release.js';
import { dashboardState } from './src/dashboard-state.js';

const log = createLogger('mirror');

const cache = new DiskCache(config.cacheFile);
cache.loadSync();

const store = new Store({ config, cache, modules, log: createLogger('store') });
const scheduler = new Scheduler({ store, config, log: createLogger('scheduler') });
const events = createEventStream({ store, log: createLogger('sse'),
  project: (state, req) => req.query.view === 'dashboard' ? dashboardState(state) : state });
const sensors = { present: null, lux: null, updatedAt: null };
const sensorHandler = createSensorHandler({
  events, state: sensors, log: createLogger('sensors'),
  onWalkBy: !config.mock && process.env.BEDROOM_WALK_BY === '1' ? () => requestWalkBy() : null,
});
const display = new DisplayController({ config, store, log: createLogger('display') });
const voice = new Voice({ config, log: createLogger('voice') });
const night = new NightGuard({ config, store, display, log: createLogger('night') });
const reminder = new Reminder({ config, store, display, night, cache });

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '16kb' }));

const MANUAL_DEFAULT_HOLD_SECONDS = 30 * 60;
const MANUAL_MAX_HOLD_SECONDS = 12 * 60 * 60;

function integerInRange(value, min, max) {
  const number = Number(value);
  return Number.isInteger(number) && number >= min && number <= max ? number : null;
}

// ---------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------

app.get('/api/state', (req, res) => {
  res.set('Cache-Control', 'no-store');
  const state = store.snapshot();
  res.json(req.query.view === 'dashboard' ? dashboardState(state) : state);
});

app.get('/api/events', events.handler);

// Only the room-light state is needed by the Pi brightness controller.
app.get('/api/lighting', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(store.snapshot().modules.lights ?? { data: null, fetchedAt: null, stale: true });
});

// Read-only telemetry from the Pi sensor controller. The dashboard uses this
// separate contract so the existing state shape and behavior stay unchanged.
app.get('/api/sensors', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(sensors);
});

app.post('/api/sensors', requireDisplayToken(config), sensorHandler);

app.post('/api/display/on', requireDisplayToken(config), async (_req, res) => {
  res.json(await display.set(true, { source: 'api' }));
});

app.post('/api/display/off', requireDisplayToken(config), async (_req, res) => {
  res.json(await display.set(false, { source: 'api' }));
});

// Human display controls use this endpoint. The presence daemon keeps its
// automatic writes on /api/display/on|off, so a manual hold cannot be erased
// by the next sensor loop.
app.post('/api/display/manual', requireDisplayToken(config), async (req, res) => {
  const mode = String(req.body?.mode ?? '').toLowerCase();
  if (!['on', 'off', 'auto'].includes(mode)) {
    return res.status(400).json({ error: 'mode must be on, off, or auto' });
  }

  const durationSec = req.body?.duration_s === undefined
    ? MANUAL_DEFAULT_HOLD_SECONDS
    : integerInRange(req.body.duration_s, 1, MANUAL_MAX_HOLD_SECONDS);
  if (durationSec === null) {
    return res.status(400).json({ error: `duration_s must be an integer from 1 to ${MANUAL_MAX_HOLD_SECONDS}` });
  }

  let percent;
  if (req.body?.percent !== undefined) {
    percent = integerInRange(req.body.percent, 1, 100);
    if (percent === null) return res.status(400).json({ error: 'percent must be an integer from 1 to 100' });
    if (mode !== 'on') return res.status(400).json({ error: 'percent requires mode on' });
  }

  const result = await display.manual(mode, { percent, durationSec });
  night.noteManual(mode);
  return res.json(result);
});

// Hermy.EXE dialogue: push a short output-only message to the mirror.
// Reuses the display token so nothing on the open tailnet can make the
// mirror talk. Body: { text, holdMs? }.
app.post('/api/say', requireDisplayToken(config), (req, res) => {
  const text = String(req.body?.text ?? '').trim().slice(0, 220);
  if (!text) return res.status(400).json({ error: 'text required' });
  const holdMs = Math.min(Math.max(Number(req.body?.holdMs) || 0, 0), 60_000);
  events.broadcast('say', { text, holdMs });
  res.json({ ok: true, clients: events.size });
});

// Hermy speaks: play a cached voice clip on the mirror's speaker. Same token
// as /api/say. Body: { clip } — clip names live in hermy_voice_pack.py.
app.post('/api/speak', requireDisplayToken(config), async (req, res) => {
  const clip = String(req.body?.clip ?? '').trim();
  if (!clip) return res.status(400).json({ error: 'clip required' });
  res.json(await voice.play(clip, { force: true }));
});

// Presence ping: an mmWave sensor (or curl, for now) telling the mirror that
// someone is standing in front of it. The server keeps no presence state — it
// just relays the ping so the kiosk can run its animations at full intensity
// for a while. Same token as /api/say. Body (all optional):
// { present?, source?, holdMs? }.
app.post(
  '/api/presence',
  requireDisplayToken(config),
  createPresenceHandler({ events, log: createLogger('presence') }),
);

// Operational view; deliberately not under /api so the state blob stays exactly
// the shape the frontend contract promises.
app.get('/healthz', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({
    ok: true,
    mock: config.mock,
    uptimeSec: Math.round(process.uptime()),
    sseClients: events.size,
    display: { on: store.displayOn },
    sleep: store.snapshot().sleep,
    modules: store.status(),
  });
});

// ---------------------------------------------------------------------------
// Frontend
// ---------------------------------------------------------------------------

mountLiveDashboard(app, config.publicDir);

// Any non-kiosk view scales the 1080×1920 canvas to fit the window.
app.get('/preview', (_req, res) => res.redirect(302, '/dashboard'));

app.use(
  express.static(config.publicDir, {
    extensions: ['html'],
    setHeaders(res, filePath) {
      // Hot-swapped dashboard files must reflect deploys immediately. Other
      // static assets keep a short cache because they are not hot-swapped.
      // Trial pages under /wizard change often, and a stale script on the wall is hard to notice.
      const noStore = filePath.endsWith('.html') || RELEASE_FILES.includes(path.basename(filePath))
        || filePath.includes(`${path.sep}wizard${path.sep}`);
      res.set('Cache-Control', noStore ? 'no-store' : 'public, max-age=300');
    },
  }),
);

app.use((_req, res) => res.status(404).type('text/plain').send('not found\n'));

app.use((err, _req, res, _next) => {
  log.error(`unhandled: ${err?.message ?? err}`);
  if (res.headersSent) return;
  res.status(500).json({ error: 'internal error' });
});

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

// A module blowing up must never take the process with it.
process.on('unhandledRejection', (err) => log.error(`unhandledRejection: ${err?.message ?? err}`));
process.on('uncaughtException', (err) => log.error(`uncaughtException: ${err?.stack ?? err}`));

const server = app.listen(config.port, config.host, () => {
  log.info(`listening on http://${config.host}:${config.port}${config.mock ? ' [MOCK]' : ''}`);
  log.info(`timezone ${config.timezone} · cache ${path.relative(config.root, config.cacheFile)}`);
  if (!config.mock) {
    if (config.google.calendarIds.length === 0) log.warn('GOOGLE_CALENDAR_IDS empty — calendar module idle');
    if (!config.notion.token) log.warn('NOTION_TOKEN empty — notion module is a stub (see SETUP_TODO.md)');
    if (!config.display.token) log.warn('DISPLAY_TOKEN empty — /api/display/* returns 503');
  }
});

// Fire the first refresh without blocking `listen`: the clock renders instantly
// and disk-cached data is already being served.
store.refreshAll('boot').then(() => log.info('initial refresh complete'));
scheduler.start();
night.start();
display.startReconcile();
if (!config.mock) reminder.start();

// Hermy's ears: after every publish, look for transitions worth speaking
// about (readiness extremes, weather battles, flight day, area clean).
store.subscribe((snapshot) => voice.observe(snapshot.modules ?? {}));

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  log.info(`${signal} — shutting down`);
  scheduler.stop();
  night.stop();
  reminder.stop();
  display.stop();
  events.closeAll();
  await cache.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3_000).unref();
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => shutdown(signal));
}

export { app, server, store };
