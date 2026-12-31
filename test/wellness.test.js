import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  clearWellnessCache,
  emotionFor,
  formatAlarmTime,
  normalizeDayWindow,
  normalizeWake,
  nextAlarm,
  nextAlarmDetails,
  shapeWellness,
  sleepTarget,
  wellnessModule,
} from '../src/modules/wellness.js';

const TZ = 'America/Los_Angeles';
const NOW = new Date('2026-08-24T12:00:00Z');
// profileFile: '' keeps the suite off the real wellness profile on this machine.
const CONFIG = { timezone: TZ, fetchTimeoutMs: 10_000, wellness: { profileFile: '' } };

function calendar(count) {
  return { data: { today: Array.from({ length: count }, (_, i) => ({ id: `e${i}` })), todayMore: 0 } };
}

function weather(code = 0) {
  return { data: { current: { code, text: code >= 95 ? 'thunderstorm' : 'clear' } } };
}

const wake = { wake_utc: '2026-08-24T11:42:30Z', incomplete: false };
const native = {
  config: CONFIG, now: NOW,
  readSleep: async () => ({ readiness: { sleep_score_avg: 78, hrv_rmssd_avg: 62 }, wake }),
  readAlarm: async () => '2026-08-24T13:40:00Z',
};
test.beforeEach(clearWellnessCache);

test('native sleep and alarm shape the wellness line', async () => {
  const data = await wellnessModule.fetch({
    ...native,
    getModule: (name) => (name === 'calendar' ? calendar(2) : weather()),
  });
  assert.equal(data.emotion, 'STEADY');
  assert.equal(data.score, 78);
  assert.equal(data.hrv, 62);
  assert.equal(data.nights, null, 'a readiness payload without a night count is not labeled as an average of N');
  assert.equal(data.alarm, '6:40A');
  assert.equal(data.subline, 'HRV 62 · SLEEP 78 · ALARM 6:40A');
  assert.deepEqual(data.dayWindow, {
    wakeAt: '2026-08-24T11:42:30.000Z',
    bedtimeAt: '2026-08-25T05:40:00.000Z',
    day: '2026-08-24',
    wakeDate: '2026-08-24',
    bedtimeDate: '2026-08-24',
    wakeSource: 'eight_sleep',
    bedtimeSource: 'estimated',
    wakeFresh: true,
    wakeFreshness: 'fresh',
    bedtimeFresh: true,
    bedtimeFreshness: 'current',
    estimated: true,
    incomplete: false,
    basis: 'next alarm minus 8h default sleep opportunity',
    sleepHours: 8,
    lastNight: { date: '2026-08-24', wakeAt: '2026-08-24T11:42:30.000Z', durationHours: null, score: null },
    sleepTargetMinutes: 1410,
    sleepTargetClock: '11:30P',
    sleepTargetSource: 'default 23:30',
  });
});

test('sleep and alarm results stay cached for thirty minutes', async () => {
  let calls = 0;
  const context = {
    ...native,
    readSleep: async () => { calls++; return native.readSleep(); },
    readAlarm: async () => { calls++; return native.readAlarm(); },
  };
  await wellnessModule.fetch(context);
  await wellnessModule.fetch({ ...context, now: new Date(NOW.getTime() + 29 * 60_000) });
  assert.equal(calls, 2);
  await wellnessModule.fetch({ ...context, now: new Date(NOW.getTime() + 31 * 60_000) });
  assert.equal(calls, 4);
});

test('emotion composite covers charged, steady, tired, overloaded, and stormy', () => {
  assert.equal(emotionFor({ score: 92, hrv: 72, calendarEvents: 2, weather: weather(0) }), 'CHARGED');
  assert.equal(emotionFor({ score: 78, hrv: 62, calendarEvents: 2, weather: weather(0) }), 'STEADY');
  assert.equal(emotionFor({ score: 55, hrv: 62, calendarEvents: 2, weather: weather(0) }), 'TIRED');
  assert.equal(emotionFor({ score: 92, hrv: 72, calendarEvents: 8, weather: weather(0) }), 'OVERLOADED');
  assert.equal(emotionFor({ score: 92, hrv: 72, calendarEvents: 0, weather: weather(95) }), 'STORMY');
});

test('alarm parser chooses the next enabled daily alarm', () => {
  assert.equal(formatAlarmTime({ hour: 0, minute: 5 }), '12:05A');
  assert.equal(formatAlarmTime({ hour: 12, minute: 0 }), '12:00P');
  assert.equal(nextAlarm({ alarms: [
    { enabled: false, time: '09:05' },
    { enabled: true, time: '06:40' },
    { enabled: true, time: '10:15' },
  ] }, { now: NOW, timezone: TZ }), '6:40A');
});

test('an alarm outage leaves readiness visible', async () => {
  const data = await wellnessModule.fetch({ ...native, readAlarm: async () => { throw new Error('offline'); } });
  assert.equal(data.alarm, null);
  assert.equal(data.subline, 'HRV 62 · SLEEP 78');
});

test('missing readiness leaves the wake window intact without inventing zeroes', async () => {
  const data = await wellnessModule.fetch({ ...native, readSleep: async () => ({ wake, readiness: { score: null, hrv: '' } }) });
  assert.equal(data.score, null);
  assert.equal(data.hrv, null);
  assert.equal(data.dayWindow.wakeAt, '2026-08-24T11:42:30.000Z');
  assert.equal(data.dayWindow.bedtimeSource, 'estimated');
});

test('sleep outage preserves stale-module behavior even with an alarm', async () => {
  await assert.rejects(wellnessModule.fetch({ ...native, readSleep: async () => { throw new Error('offline'); } }),
    /Eight Sleep unavailable/);
});

test('mock data produces the requested exact subline', () => {
  const data = wellnessModule.mock({ now: NOW });
  assert.equal(data.subline, 'HRV 62 · SLEEP 78 · ALARM 6:40A');
});

test('wake window uses the actual wake and estimates bedtime from the next alarm', () => {
  const wake = normalizeWake({
    ok: true,
    wake_local: '2026-08-24T23:42:30-07:00',
    wake_date_local: '2026-08-24',
    incomplete: false,
    source: 'eight_sleep',
  }, { now: new Date('2026-08-25T07:00:00Z'), timezone: TZ });
  assert.equal(wake.usable, true, 'previous-day wake remains usable before the overnight cutoff');
  const window = normalizeDayWindow({
    wake: { ok: true, wake_local: '2026-08-24T23:42:30-07:00', wake_date_local: '2026-08-24', incomplete: false, source: 'eight_sleep' },
    alarms: { alarms: [{ enabled: true, time: '06:40' }] },
    now: new Date('2026-08-25T07:00:00Z'),
    timezone: TZ,
  });
  assert.equal(window.day, '2026-08-24');
  assert.equal(window.wakeAt, '2026-08-25T06:42:30.000Z');
  assert.equal(window.bedtimeAt, '2026-08-26T05:40:00.000Z');
  assert.equal(window.bedtimeSource, 'estimated');
  assert.equal(window.estimated, true);
});

test('stale and incomplete wakes cannot bound the current day', () => {
  const stale = normalizeDayWindow({
    wake: { ok: true, wake_local: '2026-08-23T08:00:00-07:00', wake_date_local: '2026-08-23', incomplete: false, source: 'eight_sleep' },
    alarms: { alarms: [{ enabled: true, time: '06:40' }] },
    now: new Date('2026-08-24T18:00:00Z'),
    timezone: TZ,
  });
  assert.equal(stale.wakeAt, null);
  assert.equal(stale.wakeFresh, false);
  assert.equal(stale.wakeFreshness, 'stale');
  const incomplete = normalizeDayWindow({
    wake: { ok: true, wake_local: '2026-08-24T08:00:00-07:00', wake_date_local: '2026-08-24', incomplete: true, source: 'eight_sleep' },
    now: new Date('2026-08-24T18:00:00Z'),
    timezone: TZ,
  });
  assert.equal(incomplete.wakeAt, null);
  assert.equal(incomplete.wakeFreshness, 'incomplete');
});

test('readiness recommendation wins over estimated alarm bedtime', () => {
  const window = normalizeDayWindow({
    wake: { ok: true, wake_local: '2026-08-24T08:00:00-07:00', wake_date_local: '2026-08-24', incomplete: false, source: 'eight_sleep' },
    readiness: { ok: true, suggested_bedtime: '2026-08-24T22:30:00-07:00' },
    alarms: { alarms: [{ enabled: true, time: '06:40' }] },
    now: new Date('2026-08-24T18:00:00Z'),
    timezone: TZ,
  });
  assert.equal(window.bedtimeAt, '2026-08-25T05:30:00.000Z');
  assert.equal(window.bedtimeSource, 'eight_sleep');
  assert.equal(window.estimated, false);
});

test('early wake before a DST alarm rolls bedtime to the next local civil day', () => {
  const window = normalizeDayWindow({
    wake: { ok: true, wake_local: '2026-11-01T01:30:00-07:00', wake_date_local: '2026-11-01', incomplete: false, source: 'eight_sleep' },
    alarms: { alarms: [{ enabled: true, time: '06:40' }] },
    now: new Date('2026-11-01T09:30:00Z'),
    timezone: TZ,
  });
  assert.equal(window.wakeAt, '2026-11-01T08:30:00.000Z');
  assert.equal(window.bedtimeAt, '2026-11-02T06:40:00.000Z');
  assert.equal(window.bedtimeDate, '2026-11-01');
  assert.equal(window.bedtimeSource, 'estimated');
});

test('a bedtime recommendation outside the waking day falls back to an ordered estimate', () => {
  const window = normalizeDayWindow({
    wake: { ok: true, wake_local: '2026-08-24T08:00:00-07:00', wake_date_local: '2026-08-24', incomplete: false, source: 'eight_sleep' },
    readiness: { ok: true, suggested_bedtime: '2026-08-26T22:30:00-07:00' },
    alarms: { alarms: [{ enabled: true, time: '06:40' }] },
    now: new Date('2026-08-24T18:00:00Z'),
    timezone: TZ,
  });
  assert.equal(window.bedtimeSource, 'estimated');
  assert.equal(window.estimated, true);
  assert.equal(window.bedtimeAt, '2026-08-25T05:40:00.000Z');
});

// Keep the pure shape contract visible to future changes.
test('shapeWellness exposes the renderer and day-window contracts', () => {
  assert.deepEqual(Object.keys(shapeWellness({ readiness: { score: 78, hrv: 62 }, alarm: '6:40A' })).sort(), [
    'alarm', 'alarmAt', 'dayWindow', 'emotion', 'hrv', 'nights', 'score', 'subline',
  ]);
});

test('a fresh night reports its own duration and score, never the multi-night average', () => {
  const window = normalizeDayWindow({
    wake: {
      ok: true,
      wake_local: '2026-09-11T09:00:30-07:00',
      wake_date_local: '2026-09-11',
      incomplete: false,
      sleep_duration_h: 8.2,
      sleep_score: 90,
      source: 'eight_sleep',
    },
    readiness: { ok: true, sleep_score_avg: 80, hrv_rmssd_avg: 45.91, nights_analyzed: 6 },
    now: new Date('2026-09-11T16:30:00Z'),
    timezone: TZ,
  });
  assert.deepEqual(window.lastNight, {
    date: '2026-09-11',
    wakeAt: '2026-09-11T16:00:30.000Z',
    durationHours: 8.2,
    score: 90,
  });
  const shaped = shapeWellness({ readiness: { ok: true, sleep_score_avg: 80, hrv_rmssd_avg: 45.91, nights_analyzed: 6 }, dayWindow: window });
  assert.equal(shaped.score, 80, 'the panel score stays the readiness average');
  assert.equal(shaped.nights, 6, 'the average is labeled with the nights it covers');
});

test('stale, incomplete and implausible nights are rejected instead of shown', () => {
  const wake = extra => ({
    ok: true,
    wake_local: '2026-08-24T08:00:00-07:00',
    wake_date_local: '2026-08-24',
    incomplete: false,
    sleep_duration_h: 7.4,
    sleep_score: 88,
    source: 'eight_sleep',
    ...extra,
  });
  const common = { alarms: { alarms: [{ enabled: true, time: '06:40' }] }, now: new Date('2026-08-24T18:00:00Z'), timezone: TZ };
  const incomplete = normalizeDayWindow({ wake: wake({ incomplete: true }), ...common });
  assert.equal(incomplete.lastNight, null);
  assert.equal(incomplete.sleepTargetMinutes, 1410, 'the bed target survives an unusable night');
  const stale = normalizeDayWindow({ wake: wake({ wake_date_local: '2026-08-22', wake_local: '2026-08-22T08:00:00-07:00' }), ...common });
  assert.equal(stale.lastNight, null);
  assert.equal(stale.sleepTargetClock, '11:30P');
  const implausible = normalizeDayWindow({ wake: wake({ sleep_duration_h: 41 }), ...common });
  assert.equal(implausible.lastNight.durationHours, null);
  assert.equal(implausible.lastNight.score, 88, 'a bad duration does not discard a usable score');
  const missing = normalizeDayWindow({ wake: wake({ sleep_duration_h: null, sleep_score: null }), ...common });
  assert.deepEqual(missing.lastNight, { date: '2026-08-24', wakeAt: '2026-08-24T15:00:00.000Z', durationHours: null, score: null });
});

test('the target bed time comes from the wellness profile and is labeled as a target', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'wellness-profile-'));
  const file = path.join(dir, 'profile.json');
  const config = { ...CONFIG, wellness: { profileFile: file } };
  try {
    assert.equal(sleepTarget('22:45', 'wellness profile').clock, '10:45P');
    assert.equal(sleepTarget('22:45', 'wellness profile').minutes, 22 * 60 + 45);

    writeFileSync(file, JSON.stringify({ sleep: { target_bed_local: '22:45' } }));
    clearWellnessCache();
    const context = { ...native, config, readAlarm: async () => null };
    const data = await wellnessModule.fetch(context);
    assert.equal(data.dayWindow.sleepTargetClock, '10:45P');
    assert.equal(data.dayWindow.sleepTargetMinutes, 1365);
    assert.equal(data.dayWindow.sleepTargetSource, 'wellness profile');
    assert.equal(data.dayWindow.bedtimeSource, null, 'no false bedtime is invented from the target');

    // An unreadable profile keeps the built-in 23:30 and says so.
    writeFileSync(file, '{ not json');
    clearWellnessCache();
    const fallback = await wellnessModule.fetch(context);
    assert.equal(fallback.dayWindow.sleepTargetClock, '11:30P');
    assert.equal(fallback.dayWindow.sleepTargetSource, 'default 23:30');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});


test('only today’s partial Eight Sleep duration can be shown while syncing', () => {
  const now = new Date('2026-08-24T16:00:00Z');
  const partial = (wake_local, sleep_duration_h = 7.43) => normalizeDayWindow({
    now, timezone: TZ, wake: { ok: true, incomplete: true, wake_local, sleep_duration_h, sleep_score: 88 },
  });
  const current = partial('2026-08-24T08:55:00-07:00');
  assert.deepEqual(current.pendingNight, { asOf: '2026-08-24T15:55:00.000Z', durationHours: 7.43 });
  assert.equal(current.wakeAt, null);
  assert.equal(current.lastNight, null);
  assert.equal(partial('2026-08-24T08:55:00-07:00', 42).pendingNight.durationHours, null);
  assert.equal(partial('2026-08-24T10:00:00-07:00').pendingNight, undefined);
  assert.equal(partial('2026-08-23T08:55:00-07:00').pendingNight, undefined);
});
