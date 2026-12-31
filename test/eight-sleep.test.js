import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { nextRing } from '../src/modules/eight-sleep.js';
import { nextAlarmDetails, normalizeDayWindow, normalizeReadiness } from '../src/modules/wellness.js';

const now = new Date('2026-01-02T17:00:00Z');
const timezone = 'America/Los_Angeles';

test('native ring keeps the actual date, including skipped days and disabled alarms', () => {
  const ringAt = nextRing({ alarms: [
    { enabled: false, next_ring: '2026-01-03T13:30:00Z' },
    { enabled: true, next_ring: null },
    { enabled: true, next_ring: '2026-01-06T14:00:00Z' },
    { enabled: true, skipping_next: true, next_ring: '2026-01-05T15:30:00Z' },
  ] }, now);
  const alarm = nextAlarmDetails({ ringAt }, { now, timezone });
  assert.equal(alarm.date, '2026-01-05');
  assert.equal(alarm.hour, 7);
  assert.equal(alarm.minute, 30);
  assert.equal(nextRing({ alarms: [], next_alarm: null }, now), null);
  assert.throws(() => nextRing({ alarms: [{ enabled: true, next_ring: 'bad' }] }, now));
});

function convert(days) {
  return JSON.parse(execFileSync('python3', ['-B', '-c',
    'import json,sys; from scripts.eight_sleep import wellness; print(json.dumps(wellness(json.load(sys.stdin))))'],
  { input: JSON.stringify(days) }));
}

test('native daily summary separates last night from averages and rejects processing nights', () => {
  const day = { wakeUpAt: '2026-01-02T16:45:00Z', scores: { sleepFitnessScore: 80, sleepQualityScore: 90 },
    durations: { sleepDurationSeconds: 25200 }, biometrics: { hrv: { current: 40, baseline: 55 } } };
  const data = convert([{ wakeUpAt: '2026-01-01T16:00:00Z', scores: { sleepFitnessScore: 70 } }, day]);
  assert.deepEqual(normalizeReadiness(data.readiness), { score: 75, hrv: 40, nights: 2 });
  const { lastNight } = normalizeDayWindow({ ...data, now, timezone });
  assert.equal(lastNight.score, 80);
  assert.equal(lastNight.durationHours, 7);
  assert.equal(lastNight.wakeAt, '2026-01-02T16:45:00.000Z');
  const partial = convert([{ ...day, processing: true }]);
  assert.equal(normalizeDayWindow({ ...partial, now, timezone }).lastNight, null);
});

test('mirror and calendar share one refreshed credential and never use a write tool', () => {
  execFileSync('python3', ['-B', '-c', `
import json, tempfile
from pathlib import Path
from scripts import eight_sleep as e
with tempfile.TemporaryDirectory() as directory:
    e.STORE = Path(directory) / 'oauth.json'
    e.STORE.write_text(json.dumps(dict(client="test", access="old", refresh="first", expires=0)))
    calls = []
    def post(url, data, headers):
        calls.append(url)
        return dict(access_token="new", refresh_token="second", expires_in=300)
    e.post = post
    assert e.access_token() == e.access_token("old") == "new"
    assert json.loads(e.STORE.read_text())["refresh"] == "second"
    assert e.STORE.stat().st_mode & 0o077 == 0
    try:
        e.read("create_alarm")
        assert False
    except ValueError:
        pass
    assert calls == [e.AUTH + "/tokens"]
`]);
});

test('native client handles an expired token once and parses the MCP tools response', () => {
  execFileSync('python3', ['-B', '-c', `
from scripts import eight_sleep as e
from urllib.error import HTTPError
from unittest.mock import patch
replies = [HTTPError(e.RESOURCE,401,'Expired',{},None),
           {"result":{"content":[{"type":"text","text":'{"alarms":[]}'}]}}]
with patch.object(e, "access_token", side_effect=["old","new"]) as token, patch.object(e, "post", side_effect=replies) as post:
    assert e.read("list_alarms") == {"alarms":[]}
    token.assert_called_with("old")
    assert post.call_args.args[2]["Authorization"] == "Bearer new"
    assert post.call_args.args[1]["params"]["name"] == "list_alarms"
`]);
});
