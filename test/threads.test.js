import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createThreadsModule, mergeThreads, shapeThreads } from '../src/modules/threads.js';

const now = Date.parse('2026-12-30T03:00:00Z');
const T = (min) => new Date(now + min * 60_000).toISOString();
const projects = [{ id: 'studio', workspaceRoot: '/home/x/studio' }, { id: 'work', workspaceRoot: '/Users/y/work/site' }, { id: 'workshop', workspaceRoot: '/home/x/workshop' }, { id: 'slides', workspaceRoot: '/Users/y/Documents/bfl-studio' }];
const thread = (title, extra = {}) => ({ title, projectId: 'studio', worktreePath: null, snoozedUntil: null, status: 'completed', latestRunRequestedAt: T(-30), pendingRuntimeRequest: null, settledAt: null, settledOverride: null, archivedAt: null, lineage: { relationshipToParent: null }, ...extra });
const live = { status: 'running' }, asking = (min) => ({ ...live, pendingRuntimeRequest: { createdAt: T(min) } });
const shape = (threads, quiet) => shapeThreads({ projects, threads }, now, quiet);
const names = (shaped) => shaped.threads.map((t) => [t.title, t.state]);

test('every open thread counts; only one that is running or asking is named, asking first', () => {
  const shaped = shape([thread('Finished'), thread('Broke', { status: 'failed' }), thread('Stopped by hand', { status: 'cancelled' }),
    thread('Working', live), thread('Asking', asking(-2)), thread('Never run', { status: 'idle', latestRunRequestedAt: null })]);
  assert.equal(shaped.open, 6);
  assert.deepEqual(names(shaped), [['Asking', 'waiting'], ['Working', 'running']]);
  assert.doesNotMatch(JSON.stringify(shaped), /Finished|Broke|Stopped|Never run/);
});

test('settled, archived, moved, subagent and side chat threads are out', () => {
  assert.equal(shape([thread('a', { settledAt: T(-9) }), thread('b', { settledOverride: 'settled' }), thread('c', { archivedAt: T(-9) }),
    thread('d', { ...live, lineage: { relationshipToParent: 'subagent' } }), thread('side', { lineage: { relationshipToParent: 'fork', sideChat: true } }), thread('step', { lineage: { workflowStep: true } }), thread('e', { handoff: { state: 'departed' } }), thread('f', { handoff: { state: 'failed' } }), thread('fork', { lineage: { relationshipToParent: 'fork' } })]).open, 2);
});

test('snoozed threads are out until they are due, or working', () => {
  const shaped = shape([thread('Later', { snoozedUntil: T(600) }), thread('Back', { snoozedUntil: T(-5) }), thread('Working', { ...live, snoozedUntil: '9999-12-31T23:59:59.000Z' })]);
  assert.equal(shaped.open, 2);
  assert.deepEqual(names(shaped), [['Working', 'running']]);
});

test('work and private threads are counted without their names, whatever the home folder', () => {
  const shaped = shape([thread('Client launch', { ...live, projectId: 'work' }), thread('Branch', { ...live, worktreePath: '/home/x/work' }), thread('Workshop', { ...live, projectId: 'workshop' }),
    thread('Slides', { ...live, projectId: 'slides' }), thread('Flux demo video', live), thread('Tax return', live), thread('Dentist visit', live)], ['~/work']);
  assert.equal(shaped.open, 7);
  assert.deepEqual(names(shaped).map(([t]) => t).sort(), ['Private thread', 'Private thread', 'Work thread', 'Work thread', 'Work thread', 'Work thread', 'Workshop']);
  assert.deepEqual(shaped.threads.map((t) => t.work), shaped.threads.map((t) => t.title === 'Work thread'));
});

test('a laptop that sleeps keeps only its count and its questions', () => {
  const here = { open: 2, threads: [{ title: 'Here', state: 'running', since: T(-9) }], at: now };
  const merged = (min) => {
    const m = mergeThreads([here, { open: 5, threads: [{ title: 'Laptop asks', state: 'waiting', since: T(-4) }, { title: 'Laptop runs', state: 'running', since: T(-1) }], at: now + min * 60_000 }], now);
    return [m.open, m.threads.map((t) => t.title)];
  };
  assert.deepEqual(merged(0), [7, ['Laptop asks', 'Laptop runs', 'Here']]);
  assert.deepEqual(merged(-5), [7, ['Laptop asks', 'Here']]);
  assert.deepEqual(merged(-25 * 60), [2, ['Here']]);
});

test('adds up the servers that answer, and is an error, not an empty list, when none does', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'threads-')), tokenFile = path.join(dir, 'token');
  let answers = true, asked = 0;
  const server = createServer((req, res) => {
    asked += 1;
    if (!answers || req.headers.authorization !== 'Bearer secret' || req.headers['x-t3-orchestration-protocol'] !== '2') return res.writeHead(401).end('{}');
    res.end(JSON.stringify({ projects, threads: [thread('Working', live), thread('Done')] }));
  });
  try {
    await writeFile(tokenFile, 'secret\n');
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    const url = `http://127.0.0.1:${server.address().port}`, dead = { url: 'http://127.0.0.1:1', tokenFile };
    const reader = (servers, module = createThreadsModule()) => (min) => module.fetch({ config: { t3: { servers, quietRoots: [] } }, now: new Date(now + min * 60_000) });
    const fetch = reader([{ url, tokenFile }, dead]);
    assert.deepEqual([await fetch(0)].map((r) => [r.open, names(r)])[0], [2, [['Working', 'running']]]);
    answers = false;
    assert.deepEqual([await fetch(2)].map((r) => [r.open, names(r)])[0], [2, []]);
    await fetch(2.5);
    assert.equal(asked, 2, 'a server that failed is left alone for a minute');
    answers = true;
    assert.deepEqual(names(await fetch(4)), [['Working', 'running']]);
    await assert.rejects(reader([dead])(0));
    assert.equal((await reader([])(0)).open, 0);
  } finally { server.close(); await rm(dir, { recursive: true, force: true }); }
});
