import crypto from 'node:crypto';
import { fetchJson, fetchText } from './http.js';
import { createLogger } from './logger.js';

/** Constant-time compare over digests so lengths can differ safely. */
export function tokensMatch(expected, provided) {
  if (!expected || !provided) return false;
  const a = crypto.createHash('sha256').update(String(expected)).digest();
  const b = crypto.createHash('sha256').update(String(provided)).digest();
  return crypto.timingSafeEqual(a, b);
}

export function bearerFrom(req) {
  const header = req.headers?.authorization ?? '';
  const m = /^Bearer\s+(.+)$/i.exec(String(header).trim());
  return m ? m[1].trim() : null;
}

/** Fails closed: no DISPLAY_TOKEN configured => endpoint is unavailable. */
export function requireDisplayToken(config, log = createLogger('display')) {
  return (req, res, next) => {
    if (!config.display.token) {
      if (config.mock) return next();
      return res.status(503).json({ error: 'DISPLAY_TOKEN not configured' });
    }
    const provided = bearerFrom(req);
    if (!tokensMatch(config.display.token, provided)) {
      log.warn(`rejected ${req.method} ${req.path} from ${req.ip}`);
      return res.status(401).json({ error: 'unauthorized' });
    }
    return next();
  };
}

function parseAgentJson(body) {
  if (body && typeof body === 'object') return body;
  const text = String(body ?? '').trim();
  if (!text.startsWith('{')) return null;
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Soft state follows the panel when the Pi answers. On a two-way mirror pure
 * black IS off, so when the Pi is absent the page can still go dark on its own.
 * A manual hold or failed hardware write is never reported as a power change.
 */
export class DisplayController {
  #config;
  #store;
  #log;
  #active = 0;
  #version = 0;
  #reconciling = false;
  #timer = null;

  constructor({ config, store, log = createLogger('display') }) {
    this.#config = config;
    this.#store = store;
    this.#log = log;
  }

  get on() {
    return this.#store.displayOn;
  }

  async relay(on) {
    const { piAgentUrl, piAgentToken, relayTimeoutMs } = this.#config.display;
    if (this.#config.mock) return { relay: 'mock' };
    if (!piAgentUrl) return { relay: 'disabled' };
    const url = `${piAgentUrl}/display/${on ? 'on' : 'off'}`;
    try {
      const body = await fetchText(url, {
        method: 'POST',
        headers: piAgentToken ? { authorization: `Bearer ${piAgentToken}` } : {},
        timeoutMs: relayTimeoutMs,
      });
      const panel = parseAgentJson(body);
      const agent = panel ?? body.slice(0, 200);
      const reported = typeof panel?.on === 'boolean' ? panel.on : null;
      if (panel?.ignored) {
        this.#log.warn(`pi-agent ignored display ${on ? 'on' : 'off'} (${panel.ignored}); panel is ${reported === null ? 'unknown' : reported ? 'on' : 'off'}`);
        return { relay: 'ignored', reason: String(panel.ignored), ...(reported !== null ? { on: reported } : {}), agent };
      }
      if ((reported !== null && reported !== on) || panel?.ok === false) {
        this.#log.warn(`pi-agent reported panel ${reported === null ? 'unknown' : reported ? 'on' : 'off'} after display ${on ? 'on' : 'off'}`);
        return {
          relay: 'failed',
          ...(reported !== null ? { on: reported } : {}),
          ...(panel?.error ? { error: String(panel.error) } : {}),
          agent,
        };
      }
      this.#log.info(`pi-agent ${on ? 'on' : 'off'} ok`);
      return { relay: 'ok', ...(reported !== null ? { on: reported } : {}), agent };
    } catch (err) {
      const panel = parseAgentJson(err?.body);
      const reported = typeof panel?.on === 'boolean' ? panel.on : null;
      if (reported !== null || panel?.ok === false) {
        this.#log.warn(`pi-agent failed display ${on ? 'on' : 'off'}: ${err.message}`);
        return { relay: 'failed', ...(reported !== null ? { on: reported } : {}), agent: panel, error: panel?.error ?? err.message };
      }
      this.#log.warn(`pi-agent unreachable (${url}): ${err.message}`);
      return { relay: 'unreachable', error: err.message };
    }
  }

  async manual(mode, { percent, durationSec = 1_800 } = {}) {
    const payload = { mode, duration_s: durationSec };
    if (percent !== undefined) payload.percent = percent;

    // Manual commands share this server path, while the presence daemon keeps
    // using set()/relay(). The Pi agent can therefore hold this state without
    // treating the daemon's next automatic write as a new manual command.
    this.#active += 1;
    this.#version += 1;
    try {
      this.#log.info(`display ${mode} (${mode === 'auto' ? 'manual release' : 'manual'})`);
      const result = await this.relayManual(payload);
      if (typeof result.on === 'boolean') {
        this.#store.setDisplay(result.on);
      } else if (mode !== 'auto') {
        this.#store.setDisplay(mode === 'on');
      }
      return {
        ok: result.relay !== 'ignored' && result.relay !== 'failed',
        mode,
        on: this.#store.displayOn,
        source: 'manual',
        ...result,
      };
    } finally {
      this.#version += 1;
      this.#active -= 1;
    }
  }

  /** What the Pi says about its panel, a hold included; null when it does not answer. */
  async status() {
    const { piAgentUrl, piAgentToken, relayTimeoutMs } = this.#config.display;
    if (this.#config.mock || !piAgentUrl) return null;
    try {
      const panel = await fetchJson(`${piAgentUrl}/display/status`, {
        headers: piAgentToken ? { authorization: `Bearer ${piAgentToken}` } : {},
        timeoutMs: relayTimeoutMs,
      });
      return typeof panel?.on === 'boolean' ? panel : null;
    } catch {
      return null;
    }
  }

  async relayManual(payload) {
    const { piAgentUrl, piAgentToken, relayTimeoutMs } = this.#config.display;
    if (this.#config.mock) return { relay: 'mock' };
    if (!piAgentUrl) return { relay: 'disabled' };
    const url = `${piAgentUrl}/display/manual`;
    try {
      const agent = await fetchJson(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(piAgentToken ? { authorization: `Bearer ${piAgentToken}` } : {}),
        },
        body: JSON.stringify(payload),
        timeoutMs: relayTimeoutMs,
      });
      const reported = typeof agent?.on === 'boolean' ? agent.on : null;
      const expected = payload.mode === 'auto' ? null : payload.mode === 'on';
      if (agent?.ignored) {
        this.#log.warn(`pi-agent ignored manual ${payload.mode} (${agent.ignored})`);
        return { relay: 'ignored', reason: String(agent.ignored), ...(reported !== null ? { on: reported } : {}), agent };
      }
      if ((expected !== null && reported !== null && reported !== expected)
          || (expected !== null && agent?.ok === false)) {
        this.#log.warn(`pi-agent reported panel ${reported === null ? 'unknown' : reported ? 'on' : 'off'} after manual ${payload.mode}`);
        return {
          relay: 'failed',
          ...(reported !== null ? { on: reported } : {}),
          ...(agent?.error ? { error: String(agent.error) } : {}),
          agent,
        };
      }
      this.#log.info(`pi-agent manual ${payload.mode} ok`);
      return { relay: 'ok', ...(reported !== null ? { on: reported } : {}), agent };
    } catch (err) {
      const panel = parseAgentJson(err?.body);
      const reported = typeof panel?.on === 'boolean' ? panel.on : null;
      if (panel?.ignored || reported !== null || panel?.ok === false) {
        this.#log.warn(`pi-agent failed manual ${payload.mode}: ${err.message}`);
        return {
          relay: panel?.ignored ? 'ignored' : 'failed',
          ...(panel?.ignored ? { reason: String(panel.ignored) } : {}),
          ...(reported !== null ? { on: reported } : {}),
          agent: panel,
          error: panel?.error ?? err.message,
        };
      }
      this.#log.warn(`pi-agent unreachable (${url}): ${err.message}`);
      return { relay: 'unreachable', error: err.message };
    }
  }

  /** Sends the automatic power request. Soft state only changes to what the panel confirms. */
  async set(on, { source = 'api' } = {}) {
    const next = Boolean(on);
    this.#active += 1;
    this.#version += 1;
    try {
      const result = await this.relay(next);
      let actual = next;
      if (result.relay === 'ignored' || result.relay === 'failed') {
        actual = typeof result.on === 'boolean' ? result.on : this.#store.displayOn;
      } else if (typeof result.on === 'boolean') {
        actual = result.on;
      }
      this.#store.setDisplay(actual);
      const note = actual !== next ? ` — panel is ${actual ? 'on' : 'off'}` : '';
      this.#log.info(`display ${next ? 'on' : 'off'} (${source})${note}`);
      return {
        ok: result.relay !== 'ignored' && result.relay !== 'failed',
        on: actual,
        source,
        ...result,
      };
    } finally {
      this.#version += 1;
      this.#active -= 1;
    }
  }

  /** Guard-owned hold: the same Pi override as manual(), without a person. */
  async hold(mode, durationSec) {
    this.#active += 1;
    this.#version += 1;
    try {
      if (mode === 'off') this.#store.setDisplay(false);
      const result = await this.relayManual(mode === 'auto' ? { mode } : { mode, duration_s: durationSec });
      if (typeof result.on === 'boolean' && result.on !== this.#store.displayOn) {
        this.#store.setDisplay(result.on);
      }
      return result;
    } finally {
      this.#version += 1;
      this.#active -= 1;
    }
  }

  /** Pulls the dashboard back in line if the panel and soft state ever disagree. */
  async reconcile() {
    if (this.#config.mock || !this.#config.display.piAgentUrl || this.#reconciling || this.#active > 0) return null;
    this.#reconciling = true;
    const version = this.#version;
    try {
      const panel = await this.status();
      if (!panel || this.#active > 0 || version !== this.#version) return null;
      if (panel.on !== this.#store.displayOn) {
        this.#log.warn(`panel is ${panel.on ? 'on' : 'off'} but display state was ${this.#store.displayOn ? 'on' : 'off'} — syncing`);
        this.#store.setDisplay(panel.on);
      }
      return panel.on;
    } finally {
      this.#reconciling = false;
    }
  }

  startReconcile() {
    if (this.#timer || this.#config.mock || !this.#config.display.piAgentUrl) return;
    const every = Math.max(5_000, Number(this.#config.display.reconcileMs) || 30_000);
    const check = () => this.reconcile().catch((err) => this.#log.warn(`reconcile failed: ${err.message}`));
    check();
    this.#timer = setInterval(check, every);
    this.#timer.unref?.();
  }

  stop() {
    if (this.#timer) clearInterval(this.#timer);
    this.#timer = null;
  }
}

export default DisplayController;
