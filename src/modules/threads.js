import { readFile } from 'node:fs/promises';
import { fetchJson } from '../http.js';
import { createLogger } from '../logger.js';

const log = createLogger('threads');

/*
  T3 Code threads that are not settled, as the T3 sidebar counts them, from every
  machine in T3_SERVERS. This is the request T3's own app makes for its thread
  list, with a token that can only read. The protocol header is T3's: a T3 that
  has moved on refuses it instead of answering in another shape.
*/
const LIST = '/api/orchestration/shell?omitIdleSubagents=1&omitOlderSettled=1';

const RUNNING = new Set(['queued', 'preparing', 'starting', 'running', 'waiting']);
// Guests read this glass. A net, not a wall: a title can still give something away.
const PRIVATE = /\b(?:labs?|blood|doctor|dr\.|dentist|dental|therap\w*|clinic|hospital|medical|health|surgery|pharmacy|medication|supplements?|weight|slept|sleep|dating|hinge|tinder|bumble|girlfriend|boyfriend|sex\w*|salary|tax(?:es)?|bank\w*|debt|passwords?)\b/i;

// Work outside the work folders, by title or by folder name.
const WORK = /\b(?:bfl|black[ -]forest|flux\d*)\b/i;

// Folders are compared below the home folder, which differs between machines.
const tilde = (dir) => dir?.replace(/^\/(?:home|Users)\/[^/]+/, '~') ?? '';
const inside = (dir, roots) => roots.some((root) => tilde(dir) === tilde(root) || tilde(dir).startsWith(`${tilde(root)}/`));

function nameFor(row) {
  const title = String(row.title ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  return !title || PRIVATE.test(title) ? 'Private thread' : title;
}

const byUrgency = (threads) => threads.sort((a, b) => (b.state === 'waiting') - (a.state === 'waiting') || Date.parse(b.since) - Date.parse(a.since));

/** Only threads that are running or asking carry a name; the rest are just counted. */
export function shapeThreads({ projects, threads }, now, quietRoots = []) {
  const roots = new Map(projects.map((p) => [p.id, p.workspaceRoot]));
  const shown = [];
  let open = 0;
  for (const x of threads) {
    if (x.settledAt || x.settledOverride === 'settled' || x.archivedAt || x.deletedAt) continue;
    // T3's sidebar keeps these three under their parent.
    if (x.lineage?.relationshipToParent === 'subagent' || x.lineage?.sideChat || x.lineage?.workflowStep) continue;
    // Moved to another machine, which counts it.
    if (x.handoff?.state === 'departed') continue;
    const waitingAt = x.pendingRuntimeRequest?.createdAt, running = RUNNING.has(x.status);
    // Snoozed is "not now", unless it is working or asking anyway.
    if (Date.parse(x.snoozedUntil) > now && !waitingAt && !running) continue;
    open += 1;
    if (!waitingAt && !running) continue;
    const root = roots.get(x.projectId);
    const work = inside(root, quietRoots) || inside(x.worktreePath, quietRoots) || [x.title, root, x.worktreePath].some((text) => WORK.test(text ?? ''));
    shown.push({ title: work ? 'Work thread' : nameFor(x), work, state: waitingAt ? 'waiting' : 'running', since: waitingAt ?? x.latestRunRequestedAt });
  }
  return { open, threads: byUrgency(shown) };
}

const LIVE_MS = 60_000;
const KEEP_MS = 24 * 3_600_000;

/** A sleeping laptop keeps its open threads and its questions, but nothing on it is running. */
export function mergeThreads(readings, now) {
  const kept = readings.filter((r) => now - r.at < KEEP_MS);
  return {
    open: kept.reduce((sum, r) => sum + r.open, 0),
    threads: byUrgency(kept.flatMap((r) => r.threads.filter((x) => x.state === 'waiting' || now - r.at < LIVE_MS))),
  };
}

export function createThreadsModule() {
  const readings = new Map(), retryAt = new Map();

  async function read({ url, tokenFile }, now, quietRoots) {
    if (now < retryAt.get(url)) return;
    try {
      const token = (await readFile(tokenFile, 'utf8')).trim();
      const shell = await fetchJson(url + LIST, { timeoutMs: 4000, headers: { authorization: `Bearer ${token}`, 'x-t3-orchestration-protocol': '2' } });
      readings.set(url, { ...shapeThreads(shell, now, quietRoots), at: now });
      if (retryAt.delete(url)) log.info(`${url} answers again`);
    } catch (err) {
      // Asleep or away. The last reading stands until it is too old.
      if (!retryAt.has(url)) log.warn(err.message);
      retryAt.set(url, now + 60_000);
    }
  }

  return {
    name: 'threads', refreshMs: 20_000, staleAfterMs: 60_000,
    async fetch({ config, now }) {
      const { servers, quietRoots } = config.t3, at = now.getTime();
      await Promise.all(servers.map((server) => read(server, at, quietRoots)));
      if (servers.length && !readings.size) throw new Error('no T3 server has answered');
      return mergeThreads([...readings.values()], at);
    },
    mock({ now }) {
      return { open: 6, threads: [{ title: 'Trip planner', work: false, state: 'waiting', since: now.toISOString() }, { title: 'Work thread', work: true, state: 'running', since: now.toISOString() }] };
    },
  };
}

export default createThreadsModule();
