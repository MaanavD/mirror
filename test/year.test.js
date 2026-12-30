import test from 'node:test';
import assert from 'node:assert/strict';
import { shapePlan, shapeOccasion, mergeYear } from '../src/modules/year.js';
import { findNextEventsWithLocation, isBareCity } from '../src/modules/leaveby.js';

const zone = 'America/Los_Angeles';
const row = (title, start, end = null, { status = 'Not started', category = 'Travel', ...rest } = {}) => ({ id: title, ...rest, properties: {
  Name: { type: 'title', title: [{ plain_text: title }] }, When: { type: 'date', date: start ? { start, end } : null },
  Status: { type: 'status', status: { name: status } }, Category: { type: 'select', select: { name: category } } } });

test('tracker: trips and weddings are plans; goals, seasons and finished rows are not', () => {
  assert.deepEqual(shapePlan(row('Lisbon (?)', '2031-05-02', '2031-05-08')), { id: 'Lisbon (?)', title: 'Lisbon', from: '2031-05-02', to: '2031-05-08', kind: 'plan', tentative: true });
  for (const dropped of [row('Writing club', '2031-01-01', '2031-01-31', { category: 'Goal' }), row('Six month plan', '2031-01-01', '2031-06-30'),
    row('Old trip', '2031-01-01', null, { status: 'Done' }), row('Someday', null), row('Binned', '2031-01-01', null, { in_trash: true })]) assert.equal(shapePlan(dropped), null, dropped.id);
});

test('calendar: people and birthdays in, routines and long stays out', () => {
  const visit = { id: 'v', summary: 'Friend layover', start: { dateTime: '2031-02-03T13:10:00-08:00' }, end: { dateTime: '2031-02-03T16:00:00-08:00' } };
  assert.deepEqual(shapeOccasion(visit, zone), { id: 'v', title: 'Friend layover', from: '2031-02-03', to: '2031-02-03', at: '2031-02-03T13:10:00-08:00', kind: 'plan', tentative: false });
  const stay = shapeOccasion({ id: 's', summary: 'Stay at Cabin', start: { date: '2031-02-20' }, end: { date: '2031-02-23' } }, zone);
  assert.deepEqual([stay.title, stay.to, stay.at], ['Cabin', '2031-02-22', null], 'all-day ends are exclusive');
  assert.equal(shapeOccasion({ summary: 'Stay at Flat', start: { date: '2031-01-05' }, end: { date: '2031-04-20' } }, zone), null);
  assert.equal(shapeOccasion({ ...visit, recurringEventId: 'r' }, zone), null);
  assert.equal(shapeOccasion({ summary: "Jane's birthday", eventType: 'birthday', recurringEventId: 'r', start: { date: '2031-09-13' }, end: { date: '2031-09-14' } }, zone).kind, 'birthday');
  assert.equal(shapeOccasion({ ...visit, summary: 'Lab visit' }, zone), null, 'medical visits are not announced ahead');
  assert.equal(shapeOccasion({ ...visit, attendees: [{ self: true, responseStatus: 'declined' }] }, zone), null);
});

test('the same plan in both places appears once, in date order', () => {
  const p = (title, from, kind = 'plan') => ({ title, from, to: from, kind });
  const merged = mergeYear([p('Conference', '2031-04-14'), p('Your birthday', '2031-03-03', 'birthday'), p('Me (contact)', '2031-03-03', 'birthday'), p('conference', '2031-04-14')]);
  assert.deepEqual(merged.map((x) => x.title), ['Your birthday', 'Conference']);
});

test('a city is not a destination', () => {
  assert.equal(isBareCity('San Francisco, CA'), true);
  assert.equal(isBareCity('San Francisco, CA, USA'), true);
  assert.equal(isBareCity('123 Main St, San Francisco, CA 94105'), false);
  assert.equal(isBareCity('Valencia Street'), false);
});

test('time to leave is for his own plans, not for work', () => {
  const now = new Date('2031-02-03T09:00:00-08:00'), event = (id, calendarId, location) => ({ id, title: id, calendarId, location, start: '2031-02-03T12:00:00-08:00' });
  const found = findNextEventsWithLocation({ today: [event('office', 'work@example.test', '1 Market St'), event('dinner', 'primary', '2 Valencia St'), event('layover', 'primary', 'San Francisco, CA')] }, now);
  assert.deepEqual(found.map((e) => e.id), ['dinner']);
});
