// Trial only: follows the server's choice of theme, pens the map when someone arrives and lifts it before the panel goes dark.
(async () => {
  if (new URLSearchParams(location.search).has('notrial')) return; // for screenshots
  const get = async (u) => { try { return await (await fetch(u, { cache: 'no-store', signal: AbortSignal.timeout(4000) })).json(); } catch { return null; } };
  setInterval(async () => { const r = await get('/api/trial'); if (r && r.url !== location.pathname + location.search) location.replace(r.url || '/dashboard?view=mirror'); }, 15000);
  while (!window.ready) await new Promise((r) => setTimeout(r, 100));
  // Cover with black instead of hiding the page: a hidden page lets the Pi's console show through.
  const veil = document.createElement('div'); veil.style.cssText = 'position:fixed;inset:0;background:#000;z-index:99'; document.body.append(veil);
  const show = (on) => { veil.style.display = on ? 'none' : 'block'; };
  const HOLD = 11.5, LIFT = 11.9, END = 15, SLOW = .75, LEAD = (END - LIFT) / SLOW + 3.5; // farewell, then the Pi's 2 s fade
  // The Pi dims the panel a fixed time after the sensor last saw someone, and tells nobody in advance.
  // So measure that time whenever the panel goes off, and start the farewell that long after the last sighting, less LEAD.
  let wait = +localStorage.getItem('wizard-absence') || 15;
  let mode = 'off', started = 0, seen = 0, wasOn = false, said = '', saw = null;
  const say = (m) => { if (m !== said) { said = m; fetch('/api/trial?log=' + encodeURIComponent(m)).catch(() => {}); } };
  const arrive = (now) => { if (mode !== 'arriving') { mode = 'arriving'; started = now; } };
  show(false);
  setInterval(async () => {
    const [s, h] = await Promise.all([get('/api/sensors'), get('/healthz')]); if (!h) return; const now = performance.now(), on = h.display?.on === true;
    if (s?.present) seen = now;
    if (s && s.present !== saw) { saw = s.present; fetch('/api/trial?log=' + encodeURIComponent('sensor ' + saw)).catch(() => {}); }
    if (!on) { if (wasOn && seen) { wait = Math.min(120, Math.max(8, (now - seen) / 1000)); localStorage.setItem('wizard-absence', wait); } mode = 'off'; }
    else if (!wasOn) { seen = now; arrive(now); }
    else if (s?.present) { if (mode !== 'arriving') arrive(now); }
    else if (mode === 'arriving' && (now - seen) / 1000 > Math.max(3, wait - LEAD)) { mode = 'leaving'; started = now; }
    wasOn = on;
    say(`${mode} panel=${on} wait=${wait.toFixed(1)}`);
  }, 1000);
  let last = 0;
  (function frame(n) {
    requestAnimationFrame(frame); if (n - last < 30) return; last = n; // 30 fps is plenty and halves the Pi's work
    const t = (n - started) / 1000; window.AMBIENT = n / 1000;
    if (mode === 'arriving') { show(true); window.seek(Math.min(t, HOLD)); }
    else if (mode === 'leaving') { const u = LIFT + t * SLOW; if (u >= END) { mode = 'gone'; show(false); say('gone'); } else window.seek(u); }
    else show(false);
  })(performance.now());
})();
