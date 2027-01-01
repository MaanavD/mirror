import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SENSOR_MAX_LUX,
  createSensorHandler,
  normalizeSensors,
  requestWalkBy,
} from '../src/sensors.js';

function fakeEvents(size = 2) {
  const sent = [];
  return { sent, size, broadcast: (event, payload) => sent.push({ event, payload: { ...payload } }) };
}

function fakeRes() {
  return {
    body: null,
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

test('normalizes live presence and lux values', () => {
  assert.deepEqual(normalizeSensors({ present: true, lux: 42.567 }), {
    present: true,
    lux: 42.57,
  });
  assert.deepEqual(normalizeSensors({ present: 'clear', lux: 'bad' }), {
    present: false,
    lux: null,
  });
});

test('rejects unsafe sensor values without inventing a reading', () => {
  assert.deepEqual(normalizeSensors({ present: {}, lux: -1 }), {
    present: null,
    lux: null,
  });
  assert.equal(normalizeSensors({ lux: 999_999 }).lux, SENSOR_MAX_LUX);
  assert.equal(normalizeSensors({ lux: null }).lux, null);
  assert.equal(normalizeSensors({}).lux, null);
  assert.equal(normalizeSensors({ lux: '  ' }).lux, null);
});

test('handler updates shared state and broadcasts telemetry', () => {
  const events = fakeEvents(1);
  const state = { present: null, lux: null, updatedAt: null };
  const res = fakeRes();
  createSensorHandler({ events, state, log: { debug() {} } })({
    body: { present: false, lux: 123.456 },
  }, res);

  assert.equal(events.sent.length, 1);
  assert.equal(events.sent[0].event, 'sensors');
  assert.equal(events.sent[0].payload.present, false);
  assert.equal(events.sent[0].payload.lux, 123.46);
  assert.match(state.updatedAt, /^\d{4}-\d{2}-\d{2}T/);
  assert.deepEqual(res.body, { ok: true, ...state, clients: 1 });
});

test('walk-by lighting only fires on fresh clear to occupied transitions', () => {
  const state = {};
  let calls = 0;
  const handler = createSensorHandler({
    events: fakeEvents(), state, onWalkBy: async () => { calls++; },
  });
  const send = present => handler({ body: { present } }, fakeRes());
  for (const value of [true, true, null, true, false, 'invalid', false]) send(value);
  state.updatedAt = new Date(0).toISOString();
  send(true);
  assert.equal(calls, 0);
  for (const value of [false, true, true, true, false, true]) send(value);
  assert.equal(calls, 2);
});

test('walk-by lighting looks back until nothing had to be sent again', async () => {
  const run = async (...answers) => {
    const asked = [];
    await requestWalkBy({ waitMs: 0, ask: async (action) => { asked.push(action); return answers.shift() ?? ''; } });
    return asked;
  };
  assert.deepEqual(await run(''), ['walkby'], 'lights already on, or not wanted');
  assert.deepEqual(await run('on'), ['walkby', 'retry']);
  assert.deepEqual(await run('on', 'again'), ['walkby', 'retry', 'retry']);
  assert.deepEqual(await run('on', 'again', 'again', 'again', 'again'), ['walkby', 'retry', 'retry', 'retry'], 'and gives up');
});
