import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { ENTITY_IDS, lightsModule, normalizeLight, shapeLights } from '../src/modules/lights.js';

const config = (tokenFile, url = 'http://ha.test:8123') => ({
  ha: { url, tokenFile },
  lights: { entities: ENTITY_IDS },
  fetchTimeoutMs: 500,
});

async function tokenFile() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mirror-ha-'));
  const file = path.join(dir, 'token');
  await fs.writeFile(file, 'fixture-token\n', { mode: 0o600 });
  return file;
}

function state(entityId, value, attributes = {}) {
  return { entity_id: entityId, state: value, attributes };
}

test('normalizes Home Assistant state without exposing raw attributes', () => {
  const result = normalizeLight(
    state('light.hue_go_1', 'on', {
      friendly_name: 'Go',
      rgb_color: [12.4, 180, 300],
      brightness: 128.4,
      effect: 'Rainbow',
    }),
    'light.hue_go_1',
  );

  assert.deepEqual(result, {
    entityId: 'light.hue_go_1',
    name: 'Go',
    state: 'on',
    on: true,
    rgb: [12, 180, 255],
    brightness: 128,
  });
});

test('off lights retain a remembered color but remain off', () => {
  const result = normalizeLight(
    state('light.hue_iris_1', 'off', { rgb_color: [80, 90, 100], brightness: 0 }),
    'light.hue_iris_1',
  );
  assert.equal(result.on, false);
  assert.equal(result.state, 'off');
  assert.deepEqual(result.rgb, [80, 90, 100]);
  assert.equal(result.brightness, 0);
});

test('shape preserves configured order and skips unavailable or missing entities', () => {
  const result = shapeLights([
    state('light.hue_iris_1', 'off'),
    state('light.hue_go_1', 'on', { rgb_color: [1, 2, 3] }),
  ]);
  assert.deepEqual(result.lights.map((light) => light.entityId), ENTITY_IDS.slice(0, 2));
  assert.equal(result.lights[0].on, true);
  assert.equal(result.lights[1].on, false);
  assert.equal(shapeLights([state(ENTITY_IDS[0], 'on')]).lights.length, 1);
  assert.throws(() => normalizeLight(state(ENTITY_IDS[0], 'unavailable'), ENTITY_IDS[0]), /invalid/);
});

test('fetches every lamp with a bearer token and returns render data', async () => {
  const file = await tokenFile();
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), authorization: init.headers.authorization });
    const entityId = decodeURIComponent(String(url).split('/').pop());
    const payload = entityId === 'light.hue_go_1'
      ? state(entityId, 'on', { friendly_name: 'Go', rgb_color: [20, 40, 60], brightness: 200 })
      : state(entityId, 'off', { friendly_name: 'Iris', brightness: 0 });
    return new Response(JSON.stringify(payload), { status: 200, headers: { 'content-type': 'application/json' } });
  };

  try {
    const result = await lightsModule.fetch({ config: config(file), log: { warn() {} } });
    assert.equal(result.lights[0].name, 'Go');
    assert.deepEqual(result.lights[0].rgb, [20, 40, 60]);
    assert.equal(result.lights[0].brightness, 200);
    assert.equal(result.lights[1].on, false);
    assert.equal(calls.length, ENTITY_IDS.length);
    assert.ok(calls.every((call) => call.authorization === 'Bearer fixture-token'));
    assert.ok(calls.every((call) => call.url.startsWith('http://ha.test:8123/api/states/')));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('HA outage returns null so the frontend hides the module', async () => {
  const file = await tokenFile();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error('connection refused');
  };
  try {
    assert.equal(await lightsModule.fetch({ config: config(file), log: { warn() {} } }), null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test('one unavailable light cannot hide the other working light', () => {
  const result = shapeLights([
    state(ENTITY_IDS[0], 'unavailable'),
    state(ENTITY_IDS[1], 'on', { friendly_name: 'Iris', brightness: 180 }),
  ]);
  assert.equal(result.lights.length, 1);
  assert.equal(result.lights[0].name, 'Iris');
  assert.equal(result.lights[0].on, true);
  assert.deepEqual(result.unavailable, [ENTITY_IDS[0], ...ENTITY_IDS.slice(2)]);
  assert.equal(shapeLights(ENTITY_IDS.map(id => state(id, 'unavailable'))), null);
});

test('one failed HA request cannot hide a successful light response', async () => {
  const file = await tokenFile();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async url => {
    const id = decodeURIComponent(String(url).split('/').pop());
    if (id === ENTITY_IDS[0]) throw new Error('connection refused');
    return new Response(JSON.stringify(state(id, 'on', {brightness: 180})), {status: 200});
  };
  try {
    const result = await lightsModule.fetch({config: config(file), log: {warn() {}}});
    assert.equal(result.lights[0].entityId, ENTITY_IDS[1]);
    assert.deepEqual(result.unavailable, [ENTITY_IDS[0]]);
  } finally { globalThis.fetch = originalFetch; }
});
