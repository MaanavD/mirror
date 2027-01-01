import { createHash } from 'node:crypto';
import { readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

// Content-based, so copying files into a running server also publishes a release.
export const RELEASE_FILES = ['dashboard.html', 'dashboard.css', 'dashboard.js', 'live-updates.js',
  'attention.js', 'day-model.js', 'sleep-model.js', 'dashboard-examples.js', 'hermy-sheet-v4.png'];
const files = RELEASE_FILES;

// Trial switch for prototype themes: a name in data/trial-theme puts that page on the wall. Empty or missing means the default.
// The page is served at /dashboard itself, because the Pi's recovery watchdog restarts the kiosk when its tab leaves that path.
const TRIALS = {
  nib: { file: 'opts/mine/index.html', query: 'film&s=nib' },
  castle: { file: 'opts/daily/index.html', query: 'film&day=light' },
  live: { file: 'opts/live/index.html', query: '' },
  demo: { file: 'opts/live/index.html', query: 'state=sample' },
  benchnib: { file: 'opts/mine/index.html', query: 'film&s=nib&bench' },
  benchdemo: { file: 'opts/live/index.html', query: 'state=sample&bench' },
  off: null,
};
const trialUrl = (name) => TRIALS[name] ? `/dashboard?view=mirror&w=${name}${TRIALS[name].query ? `&${TRIALS[name].query}` : ''}` : '';
const trialFile = (publicDir) => path.join(publicDir, '..', 'data', 'trial-theme');
// A trial ends by itself after 30 minutes: the prototypes never dim or sleep, and the wall is in a bedroom.
const readTrial = async (publicDir) => {
  try {
    const file = trialFile(publicDir);
    // The sample pages never dim, so they end after 30 minutes; the live map dims itself at night and may stay.
    const name0 = (await readFile(file, 'utf8')).trim();
    if (name0 !== 'live' && Date.now() - (await stat(file)).mtimeMs > 30 * 60_000) return '';
    const name = (await readFile(file, 'utf8')).trim();
    return TRIALS[name] ? name : '';
  } catch { return ''; }
};

export async function readFrontendRelease(publicDir) {
  const contents = await Promise.all(files.map(file => readFile(path.join(publicDir, file))));
  const hash = createHash('sha256');
  contents.forEach((content, index) => hash.update(files[index]).update('\0').update(content));
  const trial = await readTrial(publicDir);
  if (trial) hash.update('trial\0').update(trial);
  const version = hash.digest('hex');
  const html = contents[0].toString().replace('</head>',
    `<meta name="mirror-release" content="${version}"></head>`);
  return { version, html, trial };
}

export function mountLiveDashboard(app, publicDir) {
  app.get('/', (_req, res) => res.set('Cache-Control', 'no-store').redirect(302, '/dashboard?view=mirror'));
  app.get('/api/frontend-version', async (_req, res, next) => {
    try {
      const { version } = await readFrontendRelease(publicDir);
      res.set('Cache-Control', 'no-store').json({ version });
    } catch (error) { next(error); }
  });
  app.get('/api/trial', async (req, res, next) => {
    try {
      if (typeof req.query.log === 'string') console.log(`[trial] ${req.query.log.slice(0, 200)}`);
      if (Object.hasOwn(TRIALS, req.query.set)) await writeFile(trialFile(publicDir), req.query.set);
      res.set('Cache-Control', 'no-store').json({ url: trialUrl(await readTrial(publicDir)), choices: Object.keys(TRIALS) });
    } catch (error) { next(error); }
  });
  app.get(['/dashboard', '/dashboard.html'], async (req, res, next) => {
    try {
      const { html, trial } = await readFrontendRelease(publicDir);
      const preview = 'preview' in req.query && TRIALS[req.query.w] ? req.query.w : '';
      if ((trial || preview) && req.query.view === 'mirror') {
        res.set('Cache-Control', 'no-store');
        if (!preview && req.query.w !== trial) return res.redirect(302, trialUrl(trial));
        // The Pi's boot check waits for a page carrying the mirror-release tag before it starts the browser.
        const { file } = TRIALS[preview || trial];
        const page = await readFile(path.join(publicDir, 'wizard', file), 'utf8');
        return res.type('html').send(page.replace('<meta', `<base href="/wizard/${path.dirname(file)}/"><meta name="mirror-release" content="trial"><meta`));
      }
      res.set('Cache-Control', 'no-store').type('html').send(html);
    } catch (error) { next(error); }
  });
}
