// The generated map driven by presence.js (shared with the sample pages), plus its own two extras:
// the linger layer after standing 8 s, and lifting one map to pen the next when wind-down or bedtime begins.
export function wall({ events, build, tick, phase, seek, penned, held }) {
  const HOLD = 11.5, LIFT = 11.9, END = 15, LIFTLEN = 1.2, EASY = .6, SLOW = .85, LINGER = 8;
  let stay = null, turn = false, kick = () => {};
  const P = window.Presence({ events, held, build: () => { if (turn || !build()) return false; stay = null; kick(); return true; } });
  P.onPoll = (now, on) => { if (!on) turn = false; if (P.mode !== 'arriving') return; tick(now / 1000);
    if (stay == null && P.since != null && now - P.since >= LINGER * 1000 && now - P.started > 6000) stay = now;
    if (phase() && now - P.started > 15000) { P.mode = 'leaving'; P.started = now; turn = true; } };
  // The Pi is short of power, and every frame asked for costs it a full commit even when nothing moved. So it asks for 30 a second while the
  // pen moves, ten while only feet, rain and flames do, and none behind the dark glass until an arrival. Asked for 28 ms after the last, a
  // frame lands exactly two beats of the screen later (measured on the Pi); the time Chromium hands over is then a beat off, so read the clock.
  let asked = 0, timer = 0, due = 0; const ask = () => { asked ||= requestAnimationFrame(frame); };
  kick = () => { clearTimeout(timer); ask(); };
  function frame() {
    const n = performance.now(); asked = 0; P.frame(n, due); due = 100 / 3;
    const t = (n - P.started) / 1000, amb = n / 1000, linger = stay == null ? -1 : (n - stay) / 1000;
    if (P.mode === 'arriving') { P.show(true); P.timed(() => seek(Math.min(t, HOLD), { linger, amb })); const [map, more] = penned(); if (t > map + 1 && !(linger >= 0 && linger < more + 1)) due = 100; }
    else if (P.mode === 'leaving') { const u = t * EASY < LIFTLEN ? LIFT + t * EASY : LIFT + LIFTLEN + (t - LIFTLEN / EASY) * SLOW;
      if (turn && u >= 13.1) { turn = false; P.mode = 'gone'; P.arrive(n); } else if (u >= END) { P.mode = 'gone'; P.show(false); } else { P.show(true); P.timed(() => seek(u, { linger: stay == null ? -1 : 99, amb })); } }
    else { P.show(false); P.frame(n); return; }
    clearTimeout(timer); timer = setTimeout(ask, Math.max(0, n + due - 5 - performance.now()));
  }
  ask();
}
