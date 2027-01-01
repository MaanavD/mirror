// What the plaque does when lamps change in front of someone. window.CASE picks the moment that is left on screen.
(() => { const m = map.moment, L = m.lamps, set = (f, extra) => ({ ...m, ...extra, lamps: L.map(f) }), out = (l) => ({ ...l, on: false, level: 0 }), S = (a) => map.seek(9, { amb: a }), C = window.CASE;
  S(20); if (C === 'nox') { map.tick(set(out), 20); S(26); } if (C === 'smoke') { map.tick(set(out), 20); S(20.9); } if (C === 'lit') { map.tick(set(out), 20); S(26); map.tick(m, 30); S(34); }
  if (C === 'warm') { map.tick(set((l, i) => ({ ...l, on: true, level: [1, 1, .5, .15][i], rgb: [255, 168, 90] })), 20); S(26); }
  if (C === 'lost') { map.tick({ ...m, lamps: null }, 20); S(26); } if (C === 'said') { map.say('An invented sentence, spoken by nobody in particular, long enough to need a second line at the foot of the glass while it is being said.', 20); S(28); }
  return [...document.querySelectorAll('text')].map((t) => t.textContent).filter((t) => /Lumos|Nox/.test(t)); })()
