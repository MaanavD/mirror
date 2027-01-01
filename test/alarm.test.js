import test from 'node:test';
import assert from 'node:assert/strict';
import { ALARM_IDS, alarmModule, shapeAlarm } from '../src/modules/alarm.js';

const NOW = Date.parse('2027-01-05T06:00:00Z'), MIN = 60_000, HOUR = 60 * MIN, WAKE = NOW + 9 * HOUR;
const iso = (t) => new Date(t).toISOString();
const shape = (echo, bed, extra = {}) => shapeAlarm(Object.entries({ echo, label: 'Bedroom wake', sunrise: 'on', mode: 'normal', ...extra })
  .map(([k, state]) => ({ entity_id: ALARM_IDS[k], state })), NOW, bed);

test('a pair is the time that was asked for, with the bed five minutes before', () => {
  assert.deepEqual(shape(iso(WAKE), iso(WAKE - 5 * MIN)), { known: true, at: iso(WAKE), echo: iso(WAKE), bed: iso(WAKE - 5 * MIN), alone: false, lampsAt: iso(WAKE - 15 * MIN) });
});

test('unpaired alarms: whichever rings first', () => {
  assert.equal(shape(iso(WAKE), iso(WAKE + HOUR)).at, iso(WAKE));
  assert.equal(shape(iso(WAKE + HOUR), iso(WAKE)).at, iso(WAKE));
  assert.equal(shape('unknown', iso(WAKE)).alone, true);
  assert.equal(shape(iso(WAKE), 'unavailable').alone, false, 'a silent device may still have one');
});

test('ordinary Echo alarms, guest mode and switched-off lamps', () => {
  assert.equal(shape(iso(WAKE), 'unknown', { label: 'Pasta' }).at, null);
  assert.equal(shape(iso(WAKE), 'unknown', { mode: 'guest' }).lampsAt, null);
  assert.equal(shape(iso(WAKE), 'unknown', { sunrise: 'off' }).lampsAt, null);
});

test('no alarm is only claimed when both devices say so', () => {
  assert.deepEqual([shape('unknown', 'unknown').known, shape('unknown', 'unknown').at], [true, null]);
  assert.equal(shape(iso(NOW - HOUR), 'unknown').known, true, 'one that already rang');
  assert.equal(shape('unavailable', 'unknown').known, false);
  assert.equal(shapeAlarm([], NOW).known, false);
});

test('native Pod alarm works without Home Assistant and stays unknown on failure', async () => {
  const context = { config: { ha: { tokenFile: '/dev/null/missing' } }, now: new Date(NOW) };
  const alarm = await alarmModule.fetch({ ...context, readAlarm: async () => iso(WAKE) });
  assert.equal(alarm.bed, iso(WAKE));
  assert.equal(alarm.known, true);
  const offline = await alarmModule.fetch({ ...context, readAlarm: async () => { throw new Error('offline'); } });
  assert.equal(offline.known, false);
});
