// One headless Chrome, one tab per target, all at once. Usage:
//   node shoot.mjs outDir name=url [name=url ...]   (WAIT=ms settle time, W/H viewport)
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const [out, ...targets] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const W = +(process.env.W ?? 1080), H = +(process.env.H ?? 1920), WAIT = +(process.env.WAIT ?? 2500);
const profile = mkdtempSync(join(tmpdir(), 'shoot-'));
const env = { ...process.env }; delete env.DISPLAY;
const chrome = spawn('google-chrome', ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
  '--hide-scrollbars', '--no-first-run', 'about:blank'], { env, stdio: ['ignore', 'ignore', 'pipe'] });
const finish = (code) => { chrome.kill(); setTimeout(() => { try { rmSync(profile, { recursive: true, force: true }); } catch {} process.exit(code); }, 300); };
setTimeout(() => { console.error('hard timeout'); finish(2); }, 50_000).unref();
const wsUrl = await new Promise((ok) => { let b = ''; chrome.stderr.on('data', (d) => { b += d; const m = b.match(/ws:\/\/\S+/); if (m) ok(m[0]); }); });
const ws = new WebSocket(wsUrl); await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pending = new Map(); const logs = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data);
  if (m.id) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.no(new Error(m.error.message)) : p.ok(m.result); return; }
  if (m.method === 'Runtime.exceptionThrown') logs.get(m.sessionId)?.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') logs.get(m.sessionId)?.push(m.params.args.map((a) => a.value ?? a.description).join(' ')); });
const send = (method, params = {}, sessionId) => new Promise((ok, no) => { const i = ++id; pending.set(i, { ok, no }); ws.send(JSON.stringify({ id: i, method, params, sessionId })); });
await Promise.all(targets.map(async (t) => {
  const cut = t.indexOf('='), name = t.slice(0, cut), url = t.slice(cut + 1), t0 = Date.now();
  try {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank', newWindow: true });
    const { sessionId: s } = await send('Target.attachToTarget', { targetId, flatten: true });
    logs.set(s, []);
    await send('Runtime.enable', {}, s); await send('Page.enable', {}, s);
    await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false }, s);
    await send('Page.navigate', { url }, s);
    await new Promise((r) => setTimeout(r, WAIT));
    const probe = process.env.EVAL ? await send('Runtime.evaluate', { expression: process.env.EVAL, returnByValue: true, awaitPromise: true }, s) : null;
    const { data } = await send('Page.captureScreenshot', { format: 'png' }, s);
    writeFileSync(join(out, `${name}.png`), Buffer.from(data, 'base64'));
    console.log(`${name} ok ${Date.now() - t0}ms`, logs.get(s).length ? 'ERRORS ' + logs.get(s).join(' | ').slice(0, 600) : '', probe ? JSON.stringify(probe.result.value ?? probe.exceptionDetails?.text) : '');
  } catch (err) { console.log(`${name} FAILED ${err.message}`); }
}));
finish(0);
