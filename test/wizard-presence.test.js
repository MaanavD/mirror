import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

function mirror(options = {}) {
  let clock = 0, poll, builds = 0;
  const events = new EventTarget();
  const context = {
    window: {}, location: { search: '?preview' }, URLSearchParams, AbortSignal,
    document: { createElement: () => ({ style: {} }), body: { append() {} } },
    performance: { now: () => clock },
    setInterval(fn) { poll = fn; },
    fetch: async () => { throw new TypeError('Failed to fetch'); },
  };
  vm.runInNewContext(readFileSync(new URL('../public/wizard/presence.js', import.meta.url), 'utf8'), context);
  const page = context.window.Presence({ events, build: () => ++builds, ...options });
  return {
    page, context, builds: () => builds,
    tick(ms) { clock += ms; return poll(); },
    send(type, data) { events.dispatchEvent(new MessageEvent(type, { data: JSON.stringify(data) })); },
  };
}

test('a panel cycle redraws even when every fetch fails and presence stays true', async () => {
  const m = mirror();
  m.send('sensors', { present: true });
  m.send('state', { display: { on: true } });
  await m.tick(20000);
  m.send('state', { display: { on: true } });
  assert.equal(m.builds(), 1);
  m.send('state', { display: { on: false } });
  assert.equal(m.page.mode, 'off');
  await m.tick(1000);
  m.send('state', { display: { on: true } });
  assert.equal(m.builds(), 2);
  assert.equal(m.page.started, 21000);
});

test('leaving and returning while lit replays the drawing after the grace period', async () => {
  const m = mirror();
  m.send('state', { display: { on: true } });
  m.send('sensors', { present: true });
  await m.tick(4000);
  m.send('sensors', { present: false });
  await m.tick(1000);
  assert.equal(m.page.mode, 'arriving');
  await m.tick(1000);
  assert.equal(m.page.mode, 'leaving');
  m.send('sensors', { present: true });
  assert.equal(m.builds(), 2);
});

test('a late poll cannot erase a newer wake, and polling resumes without events', async () => {
  const m = mirror();
  m.context.fetch = async () => new Response(JSON.stringify({ present: false, display: { on: false } }));
  const pending = m.tick(1000);
  m.send('state', { display: { on: true } });
  await pending;
  assert.equal(m.page.mode, 'arriving');
  await m.tick(16000);
  assert.equal(m.page.mode, 'off');
});

test('an empty room does not end what the mirror lit itself to say', async () => {
  let held = true;
  const m = mirror({ held: () => held });
  m.send('sensors', { present: false });
  m.send('state', { display: { on: true } });
  const wait = async (seconds) => { for (let i = 0; i < seconds; i++) { await m.tick(1000); m.send('sensors', { present: false }); } };
  await wait(20);
  assert.equal(m.page.mode, 'arriving');
  held = false;
  await wait(4);
  assert.equal(m.page.mode, 'leaving');
});
