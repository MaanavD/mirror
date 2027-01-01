// The sample pages (seek(t): 0 to 5.3 pen, hold, 11.9 lift, 13.1 "Mischief managed.", 15 black) driven by presence.js.
(async () => {
  if (new URLSearchParams(location.search).has('notrial')) return; // for screenshots
  while (!window.ready) await new Promise((r) => setTimeout(r, 100));
  const BENCH = new URLSearchParams(location.search).has('bench'), HOLD = 11.5, LIFT = 11.9, END = 15, SLOW = .75, P = window.Presence();
  let last = 0, held = 0;
  (function frame(n) {
    requestAnimationFrame(frame); P.frame(n); if (n - last < 30) return; last = n; // 30 fps is plenty and halves the Pi's work
    const t = (n - P.started) / 1000, V = BENCH ? Math.floor(n / 40000) % 3 : 0; window.AMBIENT = V === 1 ? 50 : V === 2 ? Math.floor(n / 125) / 8 : n / 1000; P.variant = ['smooth', 'still', '8hz'][V]; // bench compares ambient motion at full rate, frozen and at 8 a second
    // Once the map is penned only rain and feet move: 12 updates a second is enough, and every update costs the Pi a repaint of about 40 ms.
    if (P.mode === 'arriving') { P.show(true); if (t > HOLD && n - held < 80) return; held = n; P.timed(() => window.seek(Math.min(t, HOLD))); }
    else if (P.mode === 'leaving') { const u = LIFT + t * SLOW; if (u >= END) { P.mode = 'gone'; P.show(false); } else P.timed(() => window.seek(u)); }
    else P.show(false);
  })(performance.now());
})();
