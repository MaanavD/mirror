import fs from 'node:fs/promises';
import { fetchJson } from '../http.js';

/*
  The bedroom's four Hue lamps, from Home Assistant. Read-only. /api/lighting
  serves this to the Pi, which reads lights[].entityId/on/brightness.
*/
export const HA_DEFAULT_URL = 'http://127.0.0.1:8123';
export const ENTITY_IDS = Object.freeze(['light.hue_go_1', 'light.hue_iris_1', 'light.bedroom_lamp', 'light.bedroom_lantern']);

const clamp = (value) => Math.round(Math.min(255, Math.max(0, value)));

function rgbColor(value) {
  if (!Array.isArray(value) || value.length < 3) return null;
  const channels = value.slice(0, 3).map(Number);
  return channels.some((c) => !Number.isFinite(c)) ? null : channels.map(clamp);
}

/** Home Assistant state payload -> the small shape the mirror renders. */
export function normalizeLight(raw, entityId) {
  const state = String(raw?.state ?? '').toLowerCase();
  if (state !== 'on' && state !== 'off') throw new Error(`invalid Home Assistant state for ${entityId}`);
  const a = raw?.attributes ?? {}, level = a.brightness == null ? NaN : Number(a.brightness);
  return {
    entityId, name: String(a.friendly_name ?? '').trim() || entityId, state, on: state === 'on',
    rgb: rgbColor(a.rgb_color), brightness: Number.isFinite(level) ? clamp(level) : null,
  };
}

export function shapeLights(states, { entityIds = ENTITY_IDS } = {}) {
  const byEntity = new Map((Array.isArray(states) ? states : []).map((s) => [s?.entity_id, s]));
  const lights = [], unavailable = [];
  for (const id of entityIds) {
    // An unknown lamp is not off, and must not hide its healthy neighbour.
    try { lights.push(normalizeLight(byEntity.get(id), id)); } catch { unavailable.push(id); }
  }
  return lights.length ? { lights, ...(unavailable.length ? { unavailable } : {}) } : null;
}

/** The entities that answered; a missing one is simply not in the list. */
export async function haStates(config, ids) {
  const token = (await fs.readFile(config.ha.tokenFile, 'utf8')).trim();
  if (!token) return [];
  const base = String(config.ha.url || HA_DEFAULT_URL).replace(/\/+$/, '');
  const results = await Promise.allSettled(ids.map((id) =>
    fetchJson(`${base}/api/states/${encodeURIComponent(id)}`, { headers: { authorization: `Bearer ${token}` }, timeoutMs: config.fetchTimeoutMs })));
  return results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
}

let lastMissing = '';
export const lightsModule = {
  name: 'lights',
  refreshMs: 15_000,
  staleAfterMs: 60_000,

  async fetch({ config, log }) {
    try {
      const entityIds = config.lights?.entities ?? ENTITY_IDS;
      const data = shapeLights(await haStates(config, entityIds), { entityIds });
      // Four times a minute is too often to repeat the same news.
      const missing = (data ? data.unavailable ?? [] : entityIds).join(', ');
      if (missing !== lastMissing) { lastMissing = missing; log?.warn?.(missing ? `lights unavailable: ${missing}` : 'all lights back'); }
      return data;
    } catch (err) {
      log?.warn?.(`home assistant unavailable: ${err?.message ?? err}`);
      return null;
    }
  },

  mock() {
    return shapeLights([
      { entity_id: ENTITY_IDS[0], state: 'on', attributes: { friendly_name: 'Go', rgb_color: [255, 168, 90], brightness: 255 } },
      { entity_id: ENTITY_IDS[1], state: 'on', attributes: { friendly_name: 'Iris', rgb_color: [255, 168, 90], brightness: 255 } },
      { entity_id: ENTITY_IDS[2], state: 'on', attributes: { friendly_name: 'Lamp', brightness: 128 } },
      { entity_id: ENTITY_IDS[3], state: 'off', attributes: { friendly_name: 'Lantern' } },
    ]);
  },
};

export default lightsModule;
