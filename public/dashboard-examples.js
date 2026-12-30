// Explicitly selected preview scenarios (?example=<kind>). Never mixed into
// the live feed. Each pins its own clock so phases render deterministically.
import { localInstant } from './day-model.js';

const zone = 'America/Los_Angeles';
const MINUTE = 60_000;
export const EXAMPLES = ['day', 'now', 'soon', 'morning', 'winddown', 'bedtime', 'quiet', 'threads', 'linger', 'leave', 'alarm', 'stale'];

// Local clock time per scenario (hour, minute) on today's date.
const CLOCK = {
  day: [14, 10], now: [11, 20], soon: [15, 52], morning: [8, 55], winddown: [22, 40],
  bedtime: [0, 50], quiet: [16, 0], threads: [14, 10], linger: [14, 10], leave: [18, 20], alarm: [22, 40], stale: [14, 10], talking: [14, 10],
};

export function exampleState(kind, realNow = Date.now()) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(realNow);
  const [hour, minute] = CLOCK[kind] ?? CLOCK.day;
  const now = localInstant(today, hour, zone, minute);
  const iso = (t) => new Date(t).toISOString();
  const at = (h, m = 0, day = today) => localInstant(day, h, zone, m);
  const tomorrow = new Date(Date.parse(`${today}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const yesterday = new Date(Date.parse(`${today}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const day = (n) => new Date(Date.parse(`${today}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const module = (data) => ({ data, stale: false, fetchedAt: now });
  const event = (id, title, start, minutes, location = null) =>
    ({ id, title, allDay: false, busy: true, start: iso(start), end: iso(start + minutes * MINUTE), location });

  const events = [
    event('standup', 'Team standup', at(10), 30, 'Video call'),
    event('review', 'Design review with Aitana', at(11), 60, 'Room 4 / Zoom'),
    event('lunch', 'Lunch · Sam', at(12, 30), 60, 'Tamari Bar'),
    event('demo', 'FLUX demo dry run', at(16), 45, 'Video call'),
    event('climb', 'Bouldering + anti-rotation', at(19), 65, 'Klickway'),
    event('t-standup', 'Team standup', at(10, 0, tomorrow), 30, 'Video call'),
    event('t-1on1', '1:1 with Andreas', at(11, 30, tomorrow), 30),
  ];
  const s = {
    generatedAt: iso(now), exampleNow: now, display: { on: true },
    modules: {
      calendar: module({ configured: true, coverageComplete: true, timeZone: zone, events }),
      weather: module({
        current: { temp: 14, code: 2, text: 'Partly cloudy' }, today: { hi: 18, lo: 11 }, tomorrow: { hi: 16, lo: 10, code: 61, text: 'light rain' },
        hours: [0, 1, 2, 3, 4, 5, 6].map((i) => ({ at: iso(now - (now % (60 * MINUTE)) + i * 60 * MINUTE), temp: 14 + (i < 3 ? i : 5 - i), code: i === 3 || i === 4 ? 61 : 2 })),
      }),
      astro: module({ sunsetAt: iso(at(19, 2)), uvHours: [9, 10, 11, 12, 13, 14, 15, 16, 17].map((h, i) => ({ at: iso(at(h)), uv: [1, 2, 3.2, 4.4, 5, 4.6, 3.4, 2, 1][i] })) }),
      notion: module({ configured: true, items: [
        { id: 'p1', title: 'Book the physio appointment', due: today, source: 'personal' },
        { id: 'p2', title: 'Pack for SF move', status: 'In progress', source: 'personal' },
      ] }),
      workboard: module({ configured: true, items: [
        { id: 'w1', title: 'Review the new demo samples', status: 'Review', source: 'work' },
        { id: 'w2', title: 'Draft the launch FAQ', status: 'In progress', source: 'work' },
      ] }),
      countdown: module({ items: [{ kind: 'flight', label: 'ATHENS', days: 6, via: ['TORONTO'] }, { kind: 'milestone', label: 'SF MOVE', days: 18 }] }),
      year: module({ plans: [{ title: 'Your birthday', from: day(23), to: day(23), kind: 'birthday' }, { title: 'Lake weekend with a rather long name', from: day(33), to: day(36), kind: 'plan' }, { title: 'Lisbon', from: day(70), to: day(76), kind: 'plan', tentative: true }] }),
      alarm: module({ known: true, at: null, echo: null, bed: null, alone: false, lampsAt: null }),
      progress: module({ weekCount: 6, trackingSince: iso(now - 20 * 86_400_000), timeZone: zone, items: [] }),
      lights: module({ lights: [
        { entityId: 'light.hue_go_1', name: 'Go', on: true, brightness: 140 },
        { entityId: 'light.hue_iris_1', name: 'Iris', on: true, brightness: 255 },
        { entityId: 'light.bedroom_lamp', name: 'Lamp', on: false, brightness: 0 },
      ] }),
      quote: module({ text: 'Knowing yourself is the beginning of all wisdom.', author: 'Aristotle' }),
      wellness: module({ score: 78, hrv: 52, dayWindow: {
        lastNight: { wakeAt: iso(at(8, 20)), durationHours: 7.4, score: 84 },
      } }),
      threads: module({ open: 9, threads: [] }),
      spotify: module({ isPlaying: false }),
    },
  };
  const m = s.modules;
  if (kind === 'day' || kind === 'linger' || kind === 'threads') {
    m.spotify = module({ isPlaying: true, track: { name: 'You Are the Right One', artists: ['Sports'] }, progressMs: 74_000, durationMs: 210_000 });
    m.threads.data.threads = [
      { title: 'Goldblum tickets and the Oct 11 clash', work: false, state: 'waiting', since: iso(now - 4 * MINUTE) },
      { title: 'Desk build wiring list', work: false, state: 'running', since: iso(now - 12 * MINUTE) },
    ];
  }
  if (kind === 'threads') m.threads.data.threads.push(...[true, true, false].map((work, i) =>
    ({ title: work ? 'Work thread' : 'Athens packing list', work, state: 'running', since: iso(now - (20 + i) * MINUTE) })));
  if (kind === 'leave') m.leaveby = module({ eventTitle: 'Bouldering + anti-rotation', location: 'Klickway', leaveByMs: at(18, 38), driveMin: 14 });
  if (kind === 'alarm') m.alarm.data = { known: true, at: iso(at(8, 0, tomorrow)), echo: iso(at(8, 0, tomorrow)), bed: iso(at(7, 55, tomorrow)), alone: false, lampsAt: iso(at(7, 45, tomorrow)) };
  if (kind === 'quiet') m.calendar.data.events = events.filter((e) => e.id.startsWith('t-'));
  if (kind === 'morning') m.weather.data.hours[2].code = 63;
  if (kind === 'bedtime') m.wellness.data.dayWindow.lastNight.wakeAt = iso(at(8, 20, yesterday));
  if (kind === 'stale') for (const entry of Object.values(m)) { entry.fetchedAt = now - 2 * 86_400_000; entry.stale = true; }
  return s;
}
