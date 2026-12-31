import { createLogger } from './logger.js';

export const SENSOR_MAX_LUX = 100_000;
const FALSEY = new Set(['false', '0', 'no', 'off', 'absent', 'away', 'clear']);

export function normalizeSensors(body) {
  const raw = body && typeof body === 'object' && !Array.isArray(body) ? body : {};

  let present = null;
  if (typeof raw.present === 'boolean') {
    present = raw.present;
  } else if (typeof raw.present === 'string') {
    const value = raw.present.trim().toLowerCase();
    if (value) present = !FALSEY.has(value);
  }

  let lux = null;
  const hasLux = raw.lux !== null && raw.lux !== undefined
    && !(typeof raw.lux === 'string' && raw.lux.trim() === '');
  if (hasLux) {
    const requestedLux = Number(raw.lux);
    if (Number.isFinite(requestedLux) && requestedLux >= 0) {
      lux = Math.min(requestedLux, SENSOR_MAX_LUX);
    }
  }

  return {
    present,
    lux: lux === null ? null : Math.round(lux * 100) / 100,
  };
}

async function bedroom(action) {
  const response = await fetch('http://127.0.0.1:8875/bedroom', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Bedroom-Request': 'home-assistant' },
    body: JSON.stringify({ action }),
    signal: AbortSignal.timeout(15000),
  });
  const body = await response.text();
  if (!response.ok) throw new Error(`Bedroom bridge returned ${response.status}`);
  return JSON.parse(body).speech;
}

/** Hue sometimes says a lamp is on and lets it go again within seconds, so look
    back until nothing had to be sent again. The bridge says '' when it did nothing. */
export async function requestWalkBy({ ask = bedroom, waitMs = 10_000, tries = 3 } = {}) {
  let sent = await ask('walkby');
  for (let i = 0; sent && i < tries; i++) {
    await new Promise((done) => setTimeout(done, waitMs));
    sent = await ask('retry');
  }
}

export function createSensorHandler({ events, state, onWalkBy, log = createLogger('sensors') }) {
  return (req, res) => {
    const payload = normalizeSensors(req?.body);
    // Ignore startup, sensor outages, and repeated occupied snapshots.
    const entered = state.present === false && req.body?.present === true
      && Date.now() - Date.parse(state.updatedAt) < 10000;
    state.present = payload.present;
    state.lux = payload.lux;
    state.updatedAt = new Date().toISOString();
    events.broadcast('sensors', state);
    if (entered && onWalkBy) {
      onWalkBy().catch(error => log.warn(`Walk-by lighting failed: ${error.message}`));
    }
    log.debug(`present=${String(payload.present)} lux=${String(payload.lux)}`);
    res.json({ ok: true, ...state, clients: events.size });
  };
}

export default createSensorHandler;
