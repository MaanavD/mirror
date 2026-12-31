// The generated map driven by presence.js (shared with the sample pages), plus its own two extras:
// the linger layer after standing 8 s, and lifting one map to pen the next when wind-down or bedtime begins.
export function wall({ events, build, tick, phase, seek }) {
  const HOLD = 11.5, LIFT = 11.9, END = 15, LIFTLEN = 1.2, EASY = .6, SLOW = .85, LINGER = 8;
  let stay = null, turn = false, last = 0;
  const P = window.Presence({ events, build: () => { if (turn || !build()) return false; stay = null; return true; } });
  P.onPoll = (now, on) => { if (!on) turn = false; if (P.mode !== 'arriving') return; tick(now / 1000);
    if (stay == null && P.since != null && now - P.since >= LINGER * 1000 && now - P.started > 6000) stay = now;
    if (phase() && now - P.started > 15000) { P.mode = 'leaving'; P.started = now; turn = true; } };
  (function frame(n) {
    requestAnimationFrame(frame); P.frame(n); if (n - last < 30) return; last = n; // 30 fps is plenty and halves the Pi's work
    const t = (n - P.started) / 1000, amb = n / 1000, linger = stay == null ? -1 : (n - stay) / 1000;
    if (P.mode === 'arriving') { P.show(true); P.timed(() => seek(Math.min(t, HOLD), { linger, amb })); }
    else if (P.mode === 'leaving') { const u = t * EASY < LIFTLEN ? LIFT + t * EASY : LIFT + LIFTLEN + (t - LIFTLEN / EASY) * SLOW;
      if (turn && u >= 13.1) { turn = false; P.mode = 'gone'; P.arrive(n); } else if (u >= END) { P.mode = 'gone'; P.show(false); } else { P.show(true); P.timed(() => seek(u, { linger: stay == null ? -1 : 99, amb })); } }
    else P.show(false);
  })(performance.now());
}
