// When the map is penned and when it is lifted, for every trial page. Classic script: window.Presence(options) returns the live state.
//   held(): true while the mirror lit itself to say something, so that an empty room does not end it
//   mode: 'off' (panel dark), 'arriving' (pen, then hold), 'leaving' (lift, farewell), 'gone' (black, panel still lit)
// The Pi dims the panel 8 to 10 s after its sensor last saw someone and reports "off" only once it is dark, so the farewell
// has to start from the sensor: `grace` seconds after the first reading that says nobody is there.
window.Presence = function ({ events, build = () => true, drawn = 3, grace = 2, held = () => false } = {}) {
  const Q = new URLSearchParams(location.search), BENCH = Q.has('bench'), PREVIEW = Q.has('preview');
  const log = (m) => { fetch('/api/trial?log=' + encodeURIComponent(m)).then(r => r.text()).catch(() => {}); };
  // ?bench: no sensors. A scripted visit repeats every 40 s (dark 3 s, panel on, seen 4.5 to 25 s, panel off at 33 s), so the Pi can be measured with nobody there.
  const fake = (u) => { const s = (performance.now() / 1000) % 40; return u.includes('sensors') ? { present: s >= 4.5 && s < 25 } : { display: { on: s >= 3 && s < 33 } }; };
  const get = async (u) => { if (BENCH) return fake(u); try { return await (await fetch(u, { cache: 'no-store', signal: AbortSignal.timeout(4000) })).json(); } catch { return null; } };
  if (!PREVIEW) setInterval(async () => { try { const r = await (await fetch('/api/trial', { cache: 'no-store' })).json(); if (r.url !== location.pathname + location.search) location.replace(r.url || '/dashboard?view=mirror'); } catch {} }, 15000);
  // A black cover, never a hidden page: a hidden page lets the Pi's console show through.
  const veil = document.createElement('div'); veil.style.cssText = 'position:fixed;inset:0;background:#000;z-index:99'; document.body.append(veil);
  let shown = false; const P = { mode: 'off', started: 0, since: null, show(v) { if (v !== shown) { shown = v; veil.style.display = v ? 'none' : 'block'; } } };
  let on = null, firstFalse = null, misses = 0, seq = 0, applied = 0, said = '', saw;
  P.arrive = (now) => { if (P.mode === 'arriving' || !build()) return; P.mode = 'arriving'; P.started = performance.now(); firstFalse = null; }; // building can take a moment, so read the clock after it
  let seen, lastEvent = -Infinity, lastPoll = -Infinity;
  const update = (isOn, sent) => {
    const now = performance.now();
    if (seen !== saw) { saw = seen; log('sensor ' + seen); }
    if (!isOn) { P.mode = 'off'; P.since = null; firstFalse = null; }
    else {
      if (seen === true) { firstFalse = null; P.since ??= sent; } else if (seen === false) { firstFalse = held() ? null : firstFalse ?? sent; P.since = null; } // stamped when asked, not when answered
      if (on !== true) { firstFalse = null; P.arrive(now); }
      else if (seen === true || P.mode === 'off') P.arrive(now);
      else if (P.mode === 'arriving' && firstFalse != null && now - firstFalse >= grace * 1000 && now - P.started >= drawn * 1000) { P.mode = 'leaving'; P.started = now; }
    }
    on = isOn; P.onPoll?.(now, isOn);
    const m = `${P.mode} panel=${isOn}`; if (m !== said) { said = m; log(m); }
  };
  // Use the dashboard's open connection even if Chromium stops accepting new fetches.
  // Invalidate outstanding polls so a late response cannot undo a wake or sleep.
  if (events && !BENCH) {
    const listen = (name, read) => events.addEventListener(name, e => {
      let value;
      try { value = read(JSON.parse(e.data)); } catch { return; }
      if (typeof value !== 'boolean') return;
      lastEvent = performance.now();
      applied = ++seq;
      if (name === 'sensors') {
        seen = value;
        if (on !== null) update(on, lastEvent);
      } else if (on !== value) update(value, lastEvent);
    });
    listen('state', data => data.display?.on);
    listen('sensors', data => data.present);
  }
  setInterval(async () => {
    const sent = performance.now();
    // Keep the grace and linger clocks running between events. Reconcile periodically
    // and fall back to one-second polls if the stream goes quiet.
    if (on !== null && sent - lastEvent < 15000 && sent - lastPoll < 10000) {
      update(on, sent);
      return;
    }
    lastPoll = sent;
    const id = ++seq, [s, h] = await Promise.all([get('/api/sensors'), get('/healthz')]);
    if (id < applied) return;
    applied = id;
    if (typeof h?.display?.on !== 'boolean') {
      if (++misses >= 6 && on === null) P.arrive(performance.now());
      return;
    }
    misses = 0;
    seen = s?.present;
    update(h.display.on, sent);
  }, 1000);
  // Frame timing, reported every 10 s while the map shows (every 2 s in bench): how many frames came more than 20 ms after they were due, and the latest.
  let prev = 0, count = 0, late = 0, worst = 0, from = 0;
  P.frame = (n, due = 17) => { if (!shown) { prev = 0; return; } if (prev) { const by = n - prev - due; count++; if (by > 20) late++; worst = Math.max(worst, by); } else { from = n; count = late = worst = 0; } prev = n;
    if (n - from >= (BENCH ? 2000 : 10000)) { log(`${BENCH ? 'bench' : 'beat'} ${P.mode} ${P.variant ?? ''} late=${late}/${count} by=${worst.toFixed(0)}ms js=${(P.cost / Math.max(1, P.calls)).toFixed(1)}ms nodes=${document.getElementsByTagName('*').length}`); from = n; count = late = worst = 0; P.cost = 0; P.calls = 0; } };
  // timed(fn): run one frame's drawing and add its script time to the report
  P.cost = 0; P.calls = 0; P.timed = (fn) => { const a = performance.now(); fn(); P.cost += performance.now() - a; P.calls++; };
  P.show(false); shown = false; veil.style.display = 'block';
  return P;
};
