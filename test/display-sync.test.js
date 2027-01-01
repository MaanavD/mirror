import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { DisplayController } from '../src/display.js';

function fakeStore(initial = false) {
  return {
    displayOn: initial,
    setDisplay(value) {
      this.displayOn = value;
    },
  };
}

async function agentServer(t, handler) {
  const server = createServer((req, res) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString();
      const reply = handler(req, body ? JSON.parse(body) : null);
      res.setHeader('content-type', 'application/json');
      res.end(typeof reply === 'string' ? reply : JSON.stringify(reply));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}

function controllerFor(store, piAgentUrl) {
  const logs = [];
  const controller = new DisplayController({
    config: {
      mock: false,
      display: {
        piAgentUrl,
        piAgentToken: 'agent-test-token',
        relayTimeoutMs: 1_000,
        reconcileMs: 30_000,
      },
    },
    store,
    log: {
      info(message) { logs.push(['info', message]); },
      warn(message) { logs.push(['warn', message]); },
    },
  });
  return { controller, logs };
}

test('an ignored automatic on never leaves software claiming the panel is on', async (t) => {
  const url = await agentServer(t, () => ({
    ok: false,
    ignored: 'manual_override',
    on: false,
    brightness: 20,
    override: { mode: 'off' },
  }));
  const store = fakeStore(true);
  const { controller, logs } = controllerFor(store, url);

  const result = await controller.set(true, { source: 'api' });

  assert.equal(result.relay, 'ignored');
  assert.equal(result.ok, false);
  assert.equal(result.on, false);
  assert.equal(store.displayOn, false);
  assert.ok(logs.some(([, message]) => /ignored display on/.test(message)));
});

test('a failed automatic on follows the panel back off', async (t) => {
  const url = await agentServer(t, () => ({ ok: false, on: false, brightness: 20, override: null }));
  const store = fakeStore(true);
  const { controller } = controllerFor(store, url);

  const result = await controller.set(true, { source: 'api' });

  assert.equal(result.relay, 'failed');
  assert.equal(result.on, false);
  assert.equal(store.displayOn, false);
});

test('a failed automatic off follows the panel back on', async (t) => {
  const url = await agentServer(t, () => ({ ok: false, on: true, brightness: 20, override: null }));
  const store = fakeStore(false);
  const { controller } = controllerFor(store, url);

  const result = await controller.set(false, { source: 'api' });

  assert.equal(result.relay, 'failed');
  assert.equal(result.on, true);
  assert.equal(store.displayOn, true);
});

test('unreachable Pi still lets soft state go dark or light on its own', async (t) => {
  const url = await agentServer(t, () => ({ on: false }));
  const store = fakeStore(false);
  const { controller } = controllerFor(store, 'http://127.0.0.1:1');

  const result = await controller.set(true, { source: 'api' });

  assert.equal(result.relay, 'unreachable');
  assert.equal(result.ok, true);
  assert.equal(result.on, true);
  assert.equal(store.displayOn, true);
  assert.ok(url);
});

test('manual on rejected by hardware does not create a false hold or lit dashboard', async (t) => {
  const url = await agentServer(t, () => ({ on: false, brightness: 20, override: null }));
  const store = fakeStore(false);
  const { controller } = controllerFor(store, url);

  const result = await controller.manual('on', { percent: 42, durationSec: 60 });

  assert.equal(result.relay, 'failed');
  assert.equal(result.ok, false);
  assert.equal(result.on, false);
  assert.equal(store.displayOn, false);
});

test('manual release adopts the panel state reported by the agent', async (t) => {
  const url = await agentServer(t, () => ({ on: false, brightness: 20, override: null }));
  const store = fakeStore(true);
  const { controller } = controllerFor(store, url);

  const result = await controller.manual('auto');

  assert.equal(result.relay, 'ok');
  assert.equal(result.on, false);
  assert.equal(store.displayOn, false);
});

test('legacy plain-text agent replies remain accepted', async (t) => {
  const url = await agentServer(t, () => 'ok wlr-randr');
  const store = fakeStore(false);
  const { controller } = controllerFor(store, url);

  const result = await controller.set(true);

  assert.equal(result.relay, 'ok');
  assert.equal(result.on, true);
  assert.equal(store.displayOn, true);
});

test('reconcile pulls soft state back to the panel in both directions', async (t) => {
  let panelOn = false;
  const url = await agentServer(t, () => ({ on: panelOn, brightness: 20, override: null }));
  const store = fakeStore(true);
  const { controller } = controllerFor(store, url);

  assert.equal(await controller.reconcile(), false);
  assert.equal(store.displayOn, false);

  panelOn = true;
  assert.equal(await controller.reconcile(), true);
  assert.equal(store.displayOn, true);
});

test('reconcile leaves soft state alone when the Pi cannot answer', async () => {
  const store = fakeStore(true);
  const { controller } = controllerFor(store, 'http://127.0.0.1:1');

  assert.equal(await controller.reconcile(), null);
  assert.equal(store.displayOn, true);
});
