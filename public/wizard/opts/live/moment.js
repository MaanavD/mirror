// What the default dashboard would say right now, in the map's words. All conditions come from the mirror's own models.
import { fresh, instant, dateKey, timeLabel, allEvents, uvDayFor, sunlightFor, MINUTE } from '/attention.js';
import { streamFor, headlineFor, skyFor, comfortFor, focusTasks, aheadFor, alarmFor, lastNightFor, cutoffsFor, localInstant } from '/day-model.js';
import { sleepSchedule, scheduleFromState, phaseAt } from '/sleep-model.js';

const HOUR = 60 * MINUTE;
const NUM = 'no one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' '), TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty'];
export const say = (n) => n <= 20 ? NUM[n] : n < 60 ? TENS[n / 10 | 0] + (n % 10 ? '-' + NUM[n % 10] : '') : String(n);
export function span(ms) { let m = Math.max(1, Math.ceil(ms / MINUTE)); if (m > 20) m = Math.round(m / 5) * 5; if (m < 60) return m === 1 ? 'a minute' : `${say(m)} minutes`; const h = m / 60 | 0, r = m % 60, H = h === 1 ? 'an hour' : `${say(h)} hours`; return r === 30 ? `${H} and a half` : r ? `${H} and ${say(r)}` : H; }
export const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export function presetFor(e, presets) {
  const has = (w) => new RegExp(`(^|[^a-z])${w}([^a-z]|$)`, 'i').test(e.title);
  return presets.rules.find((r) => r.words?.some(has) && !r.unless?.some(has)) ?? presets.rules.find((r) => r.calendar && new RegExp(r.calendar).test(e.calendarId ?? '')) ?? presets.otherwise;
}

/** What the mirror lit itself up to say, while it lasts. */
export const remindFor = (state, now) => { const r = state?.reminder; return r && Date.parse(r.until) > now ? r.title : null; };

export function moment(state, now, presets) {
  const m = state?.modules ?? {}, zone = m.calendar?.data?.timeZone ?? 'America/Los_Angeles';
  const server = scheduleFromState(state?.sleep), sleep = server ? { ...server, phase: phaseAt(server, now) } : sleepSchedule({ now, zone, calendar: m.calendar, wellness: m.wellness });
  const phase = sleep.phase, winddown = phase === 'winddown', dark = phase === 'bedtime' || phase === 'night', morning = phase === 'morning';
  const stream = streamFor(state, now, sleep, { allCutoffs: winddown }), head = headlineFor(state, now, sleep, stream), alarm = alarmFor(state, now, sleep, zone);
  const clock = (at) => timeLabel(at, zone).replace(/\s?[AP]M/i, '');
  const hour = (at) => { const [h, mm] = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit' }).format(at).split(':').map(Number); if (mm && mm !== 30) return clock(at); return (mm ? 'half past ' : '') + (h === 0 ? 'midnight' : h === 12 ? 'noon' : say(h % 12)); };
  // The map belongs to the day whose evening is tonight, also after midnight. In the morning the schedule is still last night's.
  const day = morning ? dateKey(now, zone) : sleep.night ?? dateKey(now, zone), dawn = localInstant(day, 4, zone), dusk = dawn + 24 * HOUR;
  const events = fresh(m.calendar, 'calendar', now) && m.calendar.data?.configured !== false && m.calendar.data?.coverageComplete !== false
    ? allEvents(m.calendar.data).filter((e) => !e.allDay && e.busy !== false && e.transparency !== 'transparent' && instant(e.start) >= dawn && instant(e.start) < dusk)
      .map((e) => { const at = instant(e.start), end = Number.isFinite(instant(e.end)) && instant(e.end) > at ? instant(e.end) : at + 30 * MINUTE, rule = presetFor(e, presets); return { id: e.id, title: e.title, at, end, past: end <= now, on: at <= now && end > now, kind: rule.place, label: rule.label, draw: rule.draw, time: clock(at) }; }) : [];
  const bedAt = morning ? null : sleep.bedAt;

  // headline: the title large, its circumstance beneath
  const row = stream.rows.find((r) => r.id === head.eventId && r.kind === 'event'), place = row?.location ? row.location.split(/[,\n]/)[0].trim() : null;
  let h1 = '', h2 = '';
  if (dark) { h1 = 'Nox. Sleep now.'; h2 = `${span((alarm?.at ?? sleep.wakeAt) - now)}, ${alarm?.at ? `alarm at ${clock(alarm.at)}` : alarm ? 'no alarm set' : `up at ${clock(sleep.wakeAt)}`}`; }
  else if (head.tone === 'none') { h1 = ''; }
  else if (row) { h1 = row.title; const leave = /^Leave/.test(head.label) ? m.leaveby.data.leaveByMs - now : null;
    h2 = leave != null ? (leave <= MINUTE ? 'leave now' : `leave in ${span(leave)}`) : row.now ? `until ${hour(row.end)}` : row.at - now <= MINUTE ? 'starting' : `in ${span(row.at - now)}`; if (morning && !row.now && leave == null) h2 = 'first bell ' + h2; }
  else if (winddown) { h1 = 'Dormitory curfew'; h2 = `in ${span(sleep.bedAt - now)}`; if (alarm && !alarm.at) h2 += ', no alarm set'; else if (!sleep.firstMeeting) h2 += ', nothing early'; }
  else if (morning && stream.calendarReady && !stream.allDay.length && head.title === 'Nothing on the calendar') {
    h1 = 'A blank scroll'; h2 = 'nothing more scheduled';
  }
  else { h1 = head.title; h2 = head.detail ?? ''; }
  const remind = remindFor(state, now); if (remind) { h1 = remind; h2 = `time to take it, up at ${clock(alarm?.at ?? sleep.wakeAt)}`; }

  // one weather line; rain and sun belong beside the hours they concern
  const sky = skyFor(state, now, zone, phase), cur = fresh(m.weather, 'weather', now) ? m.weather.data?.current : null, call = !winddown ? comfortFor(m.weather, now, zone) : null, wet = (c) => c >= 51 && c <= 99, falls = call && /^(Rain|Snow|Thunder)/.test(call);
  const deg = (v) => `${Math.round(v)}°`; let weather = '', more = null;
  if (!dark && sky) { if (winddown) { weather = `${deg(sky.temp)} tomorrow`; more = sky.more ? `${sky.more} tomorrow` : null; }
    else { weather = `${deg(sky.temp)} and ${String(cur.text).toLowerCase()}`; if (call && !falls) weather = `${deg(sky.temp)}, ${call.charAt(0).toLowerCase() + call.slice(1)}`; const d = m.weather.data.today; const range = Number.isFinite(d?.hi) ? `high of ${deg(d.hi)}, low of ${deg(d.lo)}` : null; if (morning && sky.lines.some((l) => l.tone === 'plain')) weather += `, up to ${deg(d.hi)}`; else more = range; } }
  const notes = [];
  if (!dark && !winddown && cur && (falls || wet(cur.code))) { const hours = (m.weather.data.hours ?? []).map((h) => ({ at: instant(h.at), code: h.code })).filter((h) => h.at >= now), start = wet(cur.code) ? now : hours.find((h) => wet(h.code))?.at ?? now, stop = hours.find((h) => h.at > start && !wet(h.code))?.at, what = (call ?? 'Rain').match(/^\w+/)[0].toLowerCase().replace('thunderstorms', 'thunder');
    notes.push({ kind: 'cloud', at: start, snow: what === 'snow', text: !falls ? '' : wet(cur.code) ? `${what} until ${hour(stop)}` : start - now < HOUR ? `${what} soon` : `${what} around ${hour(start)}` }); }
  if (!dark && !winddown) { const uv = uvDayFor(m.astro, now, zone);
    if (uv?.state === 'now') notes.push({ kind: 'sun', at: now, text: `UV ${Math.round(uv.peak)} until ${hour(uv.to)}`, sub: uv.peakAt > now ? `strongest at ${hour(uv.peakAt)}` : null });
    else if (uv?.state === 'ahead' && uv.from - now <= 3 * HOUR) notes.push({ kind: 'sun', at: uv.from, text: `UV from ${hour(uv.from)}`, sub: `up to ${Math.round(uv.peak)} at ${hour(uv.peakAt)}` });
    const set = sunlightFor(m.astro, now, zone).find((s) => s.kind === 'sunset'), setAt = instant(m.astro?.data?.sunsetAt), riseAt = instant(m.astro?.data?.sunriseAt);
    if (set && setAt - now <= 2 * HOUR) notes.push({ kind: 'dusk', draw: 'sunset', at: setAt, text: `sunset ${clock(setAt)}` });
    else if (fresh(m.astro, 'astro', now) && riseAt > now && riseAt - now <= 2 * HOUR) notes.push({ kind: 'dusk', draw: 'sunrise', at: riseAt, text: `sunrise ${clock(riseAt)}` }); }
  const night = morning ? lastNightFor(state, now) : null;
  const metrics = [night?.asleep, Number.isFinite(night?.score) ? `score ${night.score}` : null].filter(Boolean);
  const sleepLine = night?.pending ? (night.asleep ? `${night.asleep} so far` : 'quill still writing…') : metrics.join(' · ');
  // Evening rules: by day only the next one, and only once it is within two hours. From wind-down all of them.
  if (!dark && !morning) for (const r of stream.rows.filter((r) => r.kind === 'cutoff' && (winddown || r.at - now <= 2 * HOUR))) notes.push({ kind: 'rule', draw: { caffeine: 'goblet', skincare: 'potion', magnesium: 'mortar' }[r.id], at: Math.max(r.at, now), time: r.end ? null : clock(r.at), text: r.id === 'caffeine' && r.end ? `caffeine till ${clock(r.end)}` : r.id === 'skincare' ? r.title.replaceAll(' · ', ', ') : r.title.toLowerCase().replaceAll(' · ', ', ') + (r.end ? `, till ${clock(r.end)}` : ''), sub: r.sub?.replaceAll(' · ', ', ') ?? null, subNow: true });

  const bed = { time: bedAt && !dark ? clock(bedAt) : '', lines: [] }, nearBed = bedAt && bedAt - now <= 3 * HOUR && !dark;
  const up = []; if (bedAt && !dark) { up.push(alarm?.at ? clock(alarm.at) : `up at ${clock(sleep.wakeAt)}`); if (alarm?.at && alarm.how) up.push(...alarm.how.replace('Eight Sleep', 'Charmed bed').split(' · ').map((s) => s.replace(/\s?[AP]M/g, ''))); else if (sleep.bedBasis === 'first meeting' && sleep.firstMeeting) up.push(`for ${clock(sleep.firstMeeting.at)} ${sleep.firstMeeting.title}`); }
  if (up.length) { bed[nearBed ? 'lines' : 'later'] = up; bed.bell = !!alarm?.at; } // the drawn bell says "alarm"

  const th = fresh(m.threads, 'threads', now) ? m.threads.data?.threads ?? [] : [], count = (s) => th.filter((x) => x.state === s).length;
  const threads = winddown || dark ? { running: 0, waiting: 0, names: [] } : { running: count('running'), waiting: count('waiting'), names: th };
  const sp = !dark && fresh(m.spotify, 'spotify', now) ? m.spotify.data : null, music = sp?.isPlaying === true && sp.track ? [sp.track.name, (sp.track.artists ?? []).join(', ')].filter(Boolean).join(', ') : '';

  // the second layer
  const linger = []; if (!dark) {
    const foot = more ? [more] : [];
    const first = allEvents(fresh(m.calendar, 'calendar', now) ? m.calendar.data : {}).find((e) => !e.allDay && e.busy !== false && instant(e.start) >= dusk && instant(e.start) < dusk + 24 * HOUR);
    if (first) linger.push({ rank: 1, head: 'Tomorrow’s Scroll', draw: 'scroll', time: clock(instant(first.start)), text: first.title });
    if (!winddown) focusTasks(state, now, 4).forEach((x, i) => linger.push({ rank: i ? 6 + i : 2, head: i ? null : 'Quest Log', draw: 'quill', text: x.title, tail: /^(Personal task|Command Board|Older reminder)$/.test(x.reason) ? '' : x.reason.replace('Ready for your review', 'to review').replace('Recent overdue task', 'overdue').toLowerCase() }));
    aheadFor(state, now, zone, { skip: [...stream.rows, ...stream.tomorrow].map((r) => r.title) }).forEach((x, i) => linger.push({ rank: i ? 10 + i : 3, head: i ? null : 'In the Stars', draw: 'star', text: x.title, tail: `in ${x.days === 1 ? 'a day' : say(x.days) + ' days'}` }));
    threads.names.slice(0, 3).forEach((x, i) => linger.push({ rank: i ? 13 + i : 1.5, head: i ? null : presets.workshop, draw: 'wand', text: x.title, tail: x.state === 'waiting' ? 'needs you' : 'casting' }));
    if (foot.length) linger.push({ rank: 5, foot: 1, text: foot.join(', ') });
  }
  // the bedroom lamps: null when there is no fresh word of them, and a lamp that does not answer is left out rather than called off
  const heard = fresh(m.lights, 'lights', now) ? (m.lights.data?.lights ?? []).filter((l) => typeof l.on === 'boolean').slice(0, 6) : [];
  const lamps = heard.length ? heard.map((l) => ({ id: l.entityId, on: l.on, level: l.on ? Math.min(1, Math.max(.04, Number.isFinite(l.brightness) ? l.brightness / 255 : .75)) : 0, rgb: Array.isArray(l.rgb) ? l.rgb : null })) : null;
  const sig = JSON.stringify([day, phase, events.map((e) => [e.id, e.at, e.end, e.title]), notes.map((n) => n.kind)]);
  return { now, zone, day, dawn, phase, dark, sleep, bedAt: bedAt ?? dusk, clock: clock(now), date: new Intl.DateTimeFormat('en-US', { timeZone: zone, weekday: 'long', month: 'long', day: 'numeric' }).format(now),
    weather, sleepLine, h1, h2, remind, place, allDay: dark ? [] : stream.allDay, events, notes, bed, lamps, threads, music, linger, sig, presets,
    stale: ['calendar', 'weather'].some((k) => m[k]?.data && !fresh(m[k], k, now)) };
}
