# DESIGN

How the mirror is laid out, why, and how to add to it.

## The constraint that decides everything

The panel is behind two-way glass. **Black pixels are a mirror; lit pixels are a
screen.** The question is never "what else could we show", it is "what is the
least that answers the question I have while standing here".

| Rule | Where it lives |
| --- | --- |
| `#000` is the only fill. No cards, no panels | `dashboard.css` |
| The corridor x 340–740, y 300–1552 is empty — that's you | `dashboard.css` header comment |
| One thing is said once. Whatever the headline names is not repeated in a rail | `renderStream` in `dashboard.js` |
| No spinners, no error text. Stale data disappears or says so in one muted line | every renderer returns early |
| Change fades in, identical data causes no visual event | `replace()` signatures |
| Burn-in: the canvas drifts ±3px every 10 min | bottom of `dashboard.js` |

## Geometry (1080×1920)

```
┌──────────────────────────────── 1080 ────────────────────────────────┐
│ 2:10 PM       │ ◐ 14°                                                │  column
│ Sunday, Sep 27│ Rain around 5 PM                                     │  x 56–496
│                      │                                               │  y 34–1540
│ ▌NEXT                │                                               │
│ ▌FLUX demo dry run   │                                               │
│ ▌4:00 PM · in 1h 50m │                 (reflection)                  │
│ REST OF TODAY        │                                               │
│ □ 7:00 PM            │                                               │
│ ◆ 12:30 AM           │                                               │
│   Bed → alarm 8:00   │                                               │
│ WORTH YOUR TIME      │                                               │
│ COMING UP            │                                               │
│ Cabin       40 days  │                                               │
├──────────────────────┴───────────────────────────────────────────────┤
│ threads · now playing · Hermy + quote                                │  y 1566–1876
└──────────────────────────────────────────────────────────────────────┘
```

Maanav's face lands on the right, a little below the top. Nothing goes there: the
weather sits beside the clock, and only that row may run on to about x 640.

**Relevance.** A glance shows what matters at that hour and nothing else:

| What | When |
| --- | --- |
| Rain | It is coming, or when it stops |
| UV | From 3 hours before it reaches 3 until it drops below |
| High and low | Morning, if neither of those has something to say |
| Tomorrow's high | Wind-down, in place of the current temperature |
| Headline | Something is on, next, or missing; a free evening has none |
| Lamps, the day's range | Lingering only |

- **Headline** (`headlineFor` in `day-model.js`) — the single answer to "what
  matters right now". Priority: time to leave (own plans only, never work) →
  starting within 15 min → happening now → the
  sleep phase (wind-down / bedtime / morning) → next event. A free evening has none. The thing
  itself in large type, its context under it. It never repeats a row below it.
- **Rest of today** (`streamFor`) — one chronological list on one spine: events,
  free stretches ≥ 1h between them, the *next* sleep cutoff, bed. When nothing
  is left before bed, tomorrow's first two events take the space.
- **Bed row** (`alarmFor`) — the alarm that is actually set, from Home Assistant.
  At wind-down a missing one takes the headline. When Home Assistant can't say,
  neither does the glass.
- **Coming up** (`aheadFor`) — flights, trips, weddings and birthdays, three at most.
- When a full day outgrows the column, `fitColumn` drops the least urgent rows whole.
- **Footer** — ambient: open T3 Code threads (a sprite for each one
  running or waiting on you), music, Hermy's line.

## Context: phase and linger

`public/sleep-model.js` turns the calendar and Eight Sleep into one night
schedule, shared by the browser and `src/night-guard.js`, so the bed time on the
glass is the bed time the hardware obeys.

| Phase | When | What changes |
| --- | --- | --- |
| `morning` | wake → +3h | Headline: last night's sleep + first commitment |
| `day` | — | Default |
| `winddown` | bed − 2h → bed | Warm palette (no blue), tasks and threads hidden, rail becomes "Tonight" with every remaining cutoff |
| `bedtime` | bed → bed + 30m | Clock and "Sleep now: 7h 40m" only, dimmed |
| `night` | → wake | Panel held dark by the guard; if released, the same minimal face, dimmer |

**Linger**: standing at the mirror for 8s (`sensors.present`) adds a second
layer — more stream rows, all four tasks, when each thread started, the lamps.
Everything in the first layer must stand on its own.

## Type and colour

VT323 for everything read, Press Start 2P only for small section labels and the
headline keyword. Palette tokens in `:root`; `body.warm` swaps them for the
evening. Sizes: clock 140, temperature 90, headline 48, titles 28–31, meta 22–25. Nothing
below 20px except pixel-font labels (13–14px, which read larger).

## Data flow

```
scheduler ──▶ store.refresh(name) ──▶ module.fetch({config, now, previous, log})
night-guard ─▶ store.setSleep()             └── throws ⇒ keep last-good, age into stale
                    ▼
              store (/api/state) ──▶ SSE ──▶ dashboard.js render() every 5s + on change
```

## Adding a module

1. `src/modules/<name>.js` exporting `{ name, refreshMs, staleAfterMs, fetch, mock }`.
   Keep shaping pure; **throw** on an unusable payload so last-good survives.
2. Register it in `src/modules/index.js`; add its freshness window to
   `WINDOWS` in `public/attention.js`.
3. Render it in `dashboard.js` with `replace(id, signature, build)` into a
   container in `dashboard.html`. Pick the band by the question it answers:
   *now* → headline, *later today* → stream row, *ambient* → bottom band.
   Never the corridor.
4. Add an `?example=` scenario in `dashboard-examples.js` and a pure test.
