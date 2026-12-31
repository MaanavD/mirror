import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const client = fileURLToPath(new URL('../../scripts/eight_sleep.py', import.meta.url));

export function nativeEnabled(config) {
  return config?.eightSleepNative && existsSync(join(homedir(), '.config/smart-mirror/eight-sleep-oauth.json'));
}

export async function readEightSleep(command, config) {
  const { stdout } = await run('python3', ['-I', client, command, config.timezone ?? 'America/Los_Angeles'], {
    timeout: config.fetchTimeoutMs ?? 10_000,
    env: { HOME: process.env.HOME, PATH: process.env.PATH },
  });
  return JSON.parse(stdout);
}

// next_ring already accounts for weekdays, one-off alarms and skipped rings.
export function nextRing(payload, now) {
  if (!Array.isArray(payload?.alarms)) throw new Error('Missing Eight Sleep alarms');
  let earliest = Infinity;
  for (const alarm of payload.alarms) {
    if (!alarm.enabled || alarm.next_ring === null) continue;
    const at = Date.parse(alarm.next_ring);
    if (!Number.isFinite(at)) throw new Error('Invalid Eight Sleep ring time');
    if (at > now.getTime()) earliest = Math.min(at, earliest);
  }
  if (!Number.isFinite(earliest) && payload.next_alarm != null) throw new Error('Unresolved Eight Sleep alarm');
  return Number.isFinite(earliest) ? new Date(earliest).toISOString() : null;
}

let pending;
export function readRing(config, now) {
  pending ??= readEightSleep('alarms', config).finally(() => { pending = null; });
  return pending.then(payload => nextRing(payload, now));
}
