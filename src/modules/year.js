import { fetchJson } from '../http.js';
import { localDateKey, startOfLocalDay } from '../time.js';
import { GoogleAuth } from './google-auth.js';
import { CALENDAR_API } from './calendar.js';
import { NOTION_API } from './notion.js';

/*
  The year: what Maanav has planned, from the two places it already lives.
    Notion Goals Tracker   trips, weddings, decisions
    personal calendar      birthdays, visitors, weekends away
  Work's recurring meetings stay out; the day's own list has those. So do the
  tracker's month-long goals: the glass is for looking forward, not for scoring.
*/

const DAY = 86_400_000;
const CALENDAR_DAYS = 365;
const TENTATIVE = /\s*\((?:\?|tentative)\)\s*/i;
// A plan names a stretch of the year; past this it is a season, not an event.
const MAX_PLAN_DAYS = 21;
// Guests read this glass, and nobody looks forward to a blood draw. The day's
// own list still carries the appointment when it comes.
const MEDICAL = /\b(?:labs?|blood|doctor|dr\.|dentist|dental|dermatolog\w*|therap(?:y|ist)|clinic|hospital|medical|health|check-?up|vaccin\w*|surgery|pharmacy)\b/i;

const text = (parts) => (parts ?? []).map((t) => t.plain_text ?? '').join('').trim();
const byType = (properties, type) => Object.values(properties ?? {}).filter((p) => p?.type === type);
const dayDiff = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

/** One Notion row → {id,title,from,to,kind,tentative}, or null when it's a goal, done, dropped or undated. */
export function shapePlan(page) {
  if (page?.archived || page?.in_trash) return null;
  const p = page?.properties;
  const raw = text(byType(p, 'title')[0]?.title);
  const date = byType(p, 'date').find((d) => d.date?.start)?.date;
  const status = byType(p, 'status')[0]?.status?.name ?? '';
  if (!raw || !date || /^(done|complete|completed|cancell?ed|❌)$/i.test(status)) return null;
  const from = date.start.slice(0, 10), to = (date.end ?? date.start).slice(0, 10);
  const category = byType(p, 'select').map((s) => s.select?.name ?? '').join(' ');
  if (/goal|theme|fitness/i.test(category) || dayDiff(from, to) > MAX_PLAN_DAYS) return null;
  return { id: page.id, title: raw.replace(TENTATIVE, ' ').trim(), from, to, kind: 'plan', tentative: TENTATIVE.test(raw) };
}

/** Personal calendar → the things worth looking forward to. */
export function shapeOccasion(item, timeZone) {
  if (!item || item.status === 'cancelled' || item.attendees?.some((a) => a.self && a.responseStatus === 'declined')) return null;
  const allDay = Boolean(item.start?.date);
  // A recurring errand is routine; a yearly birthday is not.
  if (item.recurringEventId && item.eventType !== 'birthday') return null;
  const from = allDay ? item.start.date : localDateKey(new Date(item.start?.dateTime ?? NaN), timeZone);
  if (!/^\d{4}-/.test(from ?? '')) return null;
  const to = allDay ? new Date(Date.parse(item.end?.date ?? from) - (item.end?.date ? DAY : 0)).toISOString().slice(0, 10) : from;
  if (dayDiff(from, to) > MAX_PLAN_DAYS || MEDICAL.test(item.summary ?? '')) return null;
  let title = String(item.summary ?? '').trim().replace(/^stay at\s+/i, '');
  if (item.eventType === 'birthday' && /^happy birthday/i.test(title)) title = 'Your birthday';
  return title ? { id: item.id, title, from, to, at: allDay ? null : item.start.dateTime, kind: item.eventType === 'birthday' ? 'birthday' : 'plan', tentative: false } : null;
}

/** Same day, one is the calendar's own "Happy birthday!": keep that one. */
export function mergeYear(plans) {
  const own = new Set(plans.filter((p) => p.title === 'Your birthday').map((p) => p.from));
  const seen = new Set();
  return plans.filter((p) => {
    if (p.kind === 'birthday' && p.title !== 'Your birthday' && own.has(p.from)) return false;
    const key = `${p.from}:${p.title.toLowerCase()}`;
    return !seen.has(key) && seen.add(key);
  }).sort((a, b) => a.from.localeCompare(b.from) || a.title.localeCompare(b.title));
}

async function notionPlans(config, today) {
  const { token, version } = config.notion, id = config.year?.databaseId;
  if (!token || !id) return [];
  const rows = [];
  let cursor;
  do {
    const page = await fetchJson(`${NOTION_API}/databases/${id}/query`, {
      method: 'POST', timeoutMs: config.fetchTimeoutMs,
      headers: { authorization: `Bearer ${token}`, 'Notion-Version': version, 'content-type': 'application/json' },
      body: JSON.stringify({ page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) }),
    });
    rows.push(...(page.results ?? []));
    cursor = page.has_more ? page.next_cursor : null;
  } while (cursor && rows.length < 500);
  return rows.map(shapePlan).filter((p) => p && p.to >= today);
}

let auth = null;
async function calendarPlans(config, now) {
  if (!config.google.calendarIds.includes('primary')) return [];
  auth ??= new GoogleAuth({ clientSecretFile: config.google.clientSecretFile, tokenFile: config.google.tokenFile, timeoutMs: config.fetchTimeoutMs });
  const from = startOfLocalDay(now, config.timezone);
  const params = new URLSearchParams({ timeMin: from.toISOString(), timeMax: new Date(from.getTime() + CALENDAR_DAYS * DAY).toISOString(),
    singleEvents: 'true', orderBy: 'startTime', maxResults: '2500',
    fields: 'nextPageToken,items(id,status,summary,start,end,eventType,recurringEventId,attendees(self,responseStatus))' });
  const headers = { authorization: `Bearer ${await auth.accessToken()}` }, items = [];
  do {
    const page = await fetchJson(`${CALENDAR_API}/primary/events?${params}`, { headers, timeoutMs: config.fetchTimeoutMs });
    items.push(...(page.items ?? []));
    params.set('pageToken', page.nextPageToken ?? '');
  } while (params.get('pageToken') && items.length < 10_000);
  return items.map((i) => shapeOccasion(i, config.timezone)).filter(Boolean);
}

export const yearModule = {
  name: 'year',
  refreshMs: 30 * 60_000,
  staleAfterMs: 24 * 60 * 60_000,

  async fetch({ config, now, log }) {
    const today = localDateKey(now, config.timezone);
    const results = await Promise.allSettled([notionPlans(config, today), calendarPlans(config, now)]);
    for (const r of results) if (r.status === 'rejected') log?.warn?.(`year source failed: ${r.reason?.message ?? r.reason}`);
    // Half a year would silently drop trips; keep last-good until both answer.
    if (results.some((r) => r.status === 'rejected')) throw new Error('year incomplete');
    return { plans: mergeYear(results.flatMap((r) => r.value)) };
  },

  mock({ config, now }) {
    const day = (n) => localDateKey(new Date(now.getTime() + n * DAY), config.timezone);
    return { plans: [{ id: 'y1', title: 'Friend in town', from: day(1), to: day(1), kind: 'plan', tentative: false },
      { id: 'y2', title: 'Your birthday', from: day(11), to: day(11), kind: 'birthday', tentative: false }] };
  },
};

export default yearModule;
