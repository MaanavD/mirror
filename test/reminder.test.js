import test from 'node:test';
import assert from 'node:assert/strict';
import { localInstant } from '../public/day-model.js';
import { Reminder, notNow, HOME, BED, STAGE, LEASE_S, SHOW_MS } from '../src/reminder.js';
import { NightGuard } from '../src/night-guard.js';

const zone = 'America/Los_Angeles';
const at = (day, hour, minute = 0) => localInstant(day, hour, zone, minute);
const room = (home = 'on', bed = 'off', stage = 'awake') => [[HOME, home], [BED, bed], [STAGE, stage]]
  .filter(([, state]) => state).map(([entity_id, state]) => ({ entity_id, state }));
const DUE = at('2026-09-26', 22, 30); // no alarm: up at 8:30

function rig({ states = room(), override = null, alarmAt = null, echoAt = null, displayOn = false, relay = 'ok', cache = new Map() } = {}) {
  const calls = [], log = { info() {}, warn() {} };
  const r = { calls, states, override, relay, cache };
  const store = {
    displayOn, reminder: null,
    snapshot: () => ({ modules: { calendar: { data: { configured: true, timeZone: zone, events: [] }, stale: false, fetchedAt: DUE },
      alarm: { data: { known: true, at: echoAt, echo: echoAt }, stale: false, fetchedAt: r.heard ?? DUE },
      wellness: { data: { alarmAt }, stale: false, fetchedAt: DUE } } }),
    setSleep() {}, setDisplay(v) { this.displayOn = v; },
    setReminder(v) { this.reminder = v; calls.push(v ? 'words' : 'done'); },
  };
  const display = {
    async status() { return r.dead ? null : { on: store.displayOn, override: r.override }; },
    async manual(mode, o) { calls.push([mode, o.durationSec]); store.setDisplay(true); return { relay: r.relay }; },
    async hold(mode) { calls.push(`hold ${mode}`); return { relay: 'ok' }; },
  };
  const config = { timezone: zone, sleep: {} };
  const night = new NightGuard({ config, store, display, log });
  const reminder = new Reminder({ config, store, display, night, cache, read: async () => r.states, log });
  return Object.assign(r, { store, night, reminder });
}

test('lights once, ten hours before the planned wake time', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const r = rig();
  assert.equal(await r.reminder.tick(DUE - 1000), false);
  assert.equal(await r.reminder.tick(DUE), true);
  assert.deepEqual(r.calls, ['words', ['on', LEASE_S]], 'the words are there before the panel lights');
  assert.equal(r.store.reminder.title, 'Magnesium glycinate');
  t.mock.timers.tick(SHOW_MS);
  assert.equal(r.store.reminder, null);
  assert.equal(await r.reminder.tick(DUE + 60_000), false);
  const restarted = rig({ cache: r.cache });
  assert.equal(await restarted.reminder.tick(DUE + 120_000), false, 'a restart does not repeat it');
  assert.equal(await r.reminder.tick(DUE + 24 * 3600_000), true, 'and the next night has its own');
  r.reminder.end();
});

test('an alarm moves it, and it lights through the hold that alarm put on the glass', async () => {
  const r = rig({ alarmAt: new Date(at('2026-09-27', 9)).toISOString() });
  await r.night.tick(at('2026-09-26', 22, 40));
  assert.equal(r.night.holding, true);
  r.override = { mode: 'off' };
  assert.equal(await r.reminder.tick(at('2026-09-26', 22, 59)), false);
  assert.equal(await r.reminder.tick(at('2026-09-26', 23)), true);
  await r.night.tick(at('2026-09-26', 23, 0));
  assert.equal(r.calls.filter((c) => c === 'hold off').length, 1, 'not while it is lit');
  r.store.displayOn = false;
  await r.night.tick(at('2026-09-26', 23, 1));
  assert.equal(r.calls.filter((c) => c === 'hold off').length, 2, 'dark again for the rest of the night');
  r.reminder.end();
});

test('an alarm on the Echo alone moves it too', async () => {
  const r = rig({ echoAt: new Date(at('2026-09-27', 7)).toISOString() });
  r.heard = at('2026-09-26', 20, 59);
  assert.equal(await r.reminder.tick(at('2026-09-26', 20, 59)), false);
  assert.equal(await r.reminder.tick(at('2026-09-26', 21)), true);
  r.reminder.end();
});

test('only for someone home and up; it waits for him until bed', async () => {
  assert.equal(notNow(room()), '');
  for (const states of [room('off'), room('on', 'on'), room('on', 'off', 'deep'), room('on', 'unavailable'), room('unavailable'), room('on', null), []]) {
    assert.notEqual(notNow(states), '');
    const r = rig({ states });
    assert.equal(await r.reminder.tick(DUE), false);
    assert.deepEqual(r.calls, []);
  }
  const r = rig({ states: room('off') });
  await r.reminder.tick(DUE);
  r.states = room();
  assert.equal(await r.reminder.tick(DUE + 45 * 60_000), true, 'home at 11:15');
  r.reminder.end();
  assert.equal(await rig().reminder.tick(at('2026-09-27', 0, 30)), false, 'bed time ends it');
});

test('a hand on the switch wins, and a deaf Pi is asked again', async () => {
  const off = rig({ override: { mode: 'off' } });
  assert.equal(await off.reminder.tick(DUE), false);
  assert.deepEqual(off.calls, []);
  const on = rig({ override: { mode: 'on' }, displayOn: true });
  assert.equal(await on.reminder.tick(DUE), true);
  assert.deepEqual(on.calls, ['words'], 'his own lease is left alone');
  on.reminder.end();
  const deaf = rig({ relay: 'unreachable' });
  assert.equal(await deaf.reminder.tick(DUE), false);
  assert.equal(deaf.store.displayOn, false);
  assert.equal(deaf.store.reminder, null);
  deaf.relay = 'ok';
  assert.equal(await deaf.reminder.tick(DUE + 15_000), true);
  deaf.reminder.end();
});
