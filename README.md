# mirror

Smart mirror dashboard for a 40" 1080×1920 panel behind two-way glass.

A Raspberry Pi runs Chromium in kiosk mode pointed at **this server**, which
runs on a tailnet host — not on the Pi. The Pi renders; the server owns every
API call, every secret and the last-good cache.

```
┌────────────── tailnet host ──────────────┐        ┌──────── raspberry pi ────────┐
│  node server.js  :8390                   │        │  chromium --kiosk            │
│    /api/state  · /api/events (SSE)       │◀───────│    http://<host>:8390        │
│    /api/display/on|off                   │        │                              │
│    data/cache.json (last-good)           │───────▶│  pi-agent :8420              │
│    open-meteo · google cal · zenquotes   │        │    wlr-randr / vcgencmd/xset │
└──────────────────────────────────────────┘        └──────────────────────────────┘
```

Node 22, Express, vanilla frontend. No build step. Dependencies: `express` and
`dotenv` — that's the whole budget. The pi-agent has none.

---

## Quick start (mock data, no secrets)

```bash
npm install
npm run dev            # MOCK=1, watch mode
```

- `http://localhost:8390/` — the dashboard (looks correct only at 1080×1920)
- `http://localhost:8390/dashboard` — the same canvas scaled to fit any window
- `http://localhost:8390/dashboard?example=<kind>` — pinned scenarios: `day`, `now`,
  `soon`, `morning`, `winddown`, `bedtime`, `quiet`, `threads`, `linger`, `leave`,
  `alarm`, `stale`
- `http://localhost:8390/healthz` — per-module fetch status

Mock mode serves a full varied day: all-day + timed events across today and
tomorrow, a Seattle afternoon of rain, 7 todos across 3 areas, a quote. No
network calls, no credentials.

```bash
npm test               # node --test, no test framework
```

---

## Install on the tailnet host

```bash
node --version                     # must be >= 22
git clone <this repo> ~/mirror && cd ~/mirror
npm ci --omit=dev
cp .env.example .env               # then edit — see Configuration
mkdir -p secrets                   # OAuth files live here (gitignored)

sudo cp systemd/mirror-server.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now mirror-server
journalctl -u mirror-server -f
```

Adjust `User=`, `WorkingDirectory=` and `ReadWritePaths=` in the unit if you did
not check out to `/home/hermes/mirror`.

Verify:

```bash
curl -fsS localhost:8390/api/state | head -c 400
curl -fsS localhost:8390/healthz
```

---

## Configuration

Everything lives in `.env` (gitignored). `.env.example` is the annotated
reference; the table below is the summary.

| Key | Default | Notes |
| --- | --- | --- |
| `PORT` | `8390` | Kiosk URL is `http://<host>:8390` |
| `LAT` / `LON` | San Francisco | Passed straight to Open-Meteo |
| `TIMEZONE` | `America/Los_Angeles` | Drives today/tomorrow, 4am rotation, schedule |
| `GOOGLE_CLIENT_SECRET_FILE` | `secrets/client_secret.json` | `{installed:{client_id,client_secret}}` |
| `GOOGLE_TOKEN_FILE` | `secrets/token.json` | `{refresh_token}` |
| `GOOGLE_CALENDAR_IDS` | — | Comma-separated; merged chronologically |
| `NOTION_TOKEN` | — | Empty ⇒ todos module is a stub |
| `NOTION_DATABASE_ID` | `881a4949…b939` | |
| `HA_URL` | `http://127.0.0.1:8123` | Home Assistant REST endpoint for the lamps |
| `HA_TOKEN_FILE` | `/home/hermes/.hermes/ha_token` | Read server-side; never exposed to the browser |
| `ZENQUOTES_MODE` | `today` | `today` or `random` |
| `DISPLAY_TOKEN` | — | Bearer token for `/api/display/*`; empty ⇒ 503 |
| `PI_AGENT_URL` | — | e.g. `http://pi.tailnet:8420`; empty ⇒ soft state only |
| `PI_AGENT_TOKEN` | — | Must match the Pi's |
| `SLEEP_LATEST_BED` | `00:30` | Latest planned bed time (falls back to `DISPLAY_OFF_TIME`) |
| `SLEEP_LOCK_GRACE_MIN` | `30` | Minutes after bed before presence stops waking the panel |
| `SLEEP_HOURS` | `8` | Wake = bed + this, unless an Eight Sleep alarm is enabled |
| `SLEEP_GUARD` | `1` | `0` keeps the night schedule on the glass but never holds the panel dark |
| `MOCK` | `0` | `1` ⇒ every module serves mock data |

Refresh cadences are code, not config: weather 15 min, calendar 5 min, notion
5 min, lights 15 sec, quote once daily at 04:00 local.

---

## Google Calendar

Raw Calendar v3 REST with refresh-token OAuth. No `googleapis` SDK.

1. **Project + API** — in [Google Cloud Console](https://console.cloud.google.com/),
   create (or pick) a project and enable **Google Calendar API**.
2. **OAuth consent screen** — External, publishing status *Testing* is fine. Add
   your own Google account under **Test users**. Scope:
   `https://www.googleapis.com/auth/calendar.readonly`.
3. **Client** — Credentials → Create credentials → **OAuth client ID** →
   *Desktop app*. Download the JSON to `secrets/client_secret.json`. It has the
   `{"installed": {"client_id": ..., "client_secret": ...}}` shape the server
   expects.
4. **Get a refresh token, once.** Open this URL in a browser (substitute your
   client id), approve, and copy the `code=` value out of the address bar of the
   page you land on (it will fail to load — that is fine):

   ```
   https://accounts.google.com/o/oauth2/v2/auth
     ?client_id=YOUR_CLIENT_ID
     &redirect_uri=http://localhost:8391
     &response_type=code
     &scope=https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fcalendar.readonly
     &access_type=offline
     &prompt=consent
   ```

   Add `http://localhost:8391` as an **Authorised redirect URI** on the client
   first. Then exchange the code:

   ```bash
   curl -s https://oauth2.googleapis.com/token \
     -d client_id=YOUR_CLIENT_ID \
     -d client_secret=YOUR_CLIENT_SECRET \
     -d code=THE_CODE \
     -d grant_type=authorization_code \
     -d redirect_uri=http://localhost:8391
   ```

   Save just the refresh token:

   ```bash
   printf '{ "refresh_token": "1//0g..." }\n' > secrets/token.json
   chmod 600 secrets/token.json
   ```

   `access_type=offline` + `prompt=consent` is what makes Google return a
   `refresh_token`; without `prompt=consent` a re-authorisation of the same
   client returns only an access token.
5. **Calendar ids** — `primary` for the authorising account. For shared or
   family calendars: Google Calendar → calendar settings → *Integrate calendar*
   → **Calendar ID** (`...@group.calendar.google.com`). Comma-separate them in
   `GOOGLE_CALENDAR_IDS`.

The server refreshes the access token itself and keeps it in memory only. If one
calendar id fails, the rest still render; only an all-calendars failure marks
the module stale.

---

## Notion todos

**Currently a stub — the database has not been shared with the integration.**
See [SETUP_TODO.md](SETUP_TODO.md). The full read path (schema introspection,
grouping by area, incomplete-only, 8-visible cap) is already implemented in
`src/modules/notion.js`; it starts working the moment the share and token exist.

1. Create an internal integration at
   [notion.so/my-integrations](https://www.notion.so/my-integrations); copy the
   token into `NOTION_TOKEN`.
2. Open the todo database in Notion → `···` → **Connections** → add the
   integration. *This is the blocked step.*
3. Restart the server. It introspects the DB schema at startup and picks:
   - the `title` property for the todo text,
   - a `select`/`status`/`multi_select` property whose name looks like an area or
     category (e.g. "Career / BFL", "Health / sleep", "SF / life") to group by,
   - a `checkbox` named done/complete, or a `status` property, to filter out
     finished items.

   Nothing is hard-coded to specific column names.

---

## Quote

ZenQuotes `/api/today`, fetched **once per day at 04:00 local** on the server —
not per page refresh, not per client. Quotes are preferred when they read like
work/discipline/effort/persistence/grind/build/courage/action; otherwise the
day's quote is used as-is. If the API is unreachable or rate-limited, a local
list of hard-work quotes (`src/modules/quotes-fallback.json`) is used, chosen
deterministically from the date so a restart cannot re-roll it.

The dashboard carries the ZenQuotes credit required by their terms, at ~9%
white — legible at arm's length, invisible across the room.

---

## Raspberry Pi kiosk

Raspberry Pi OS **Bookworm**, Wayland (labwc). Do this on the Pi.

### 1. Autologin to the desktop session

`sudo raspi-config` → *System Options* → *Boot / Auto Login* → **Desktop
Autologin**. The kiosk and pi-agent are *user* services and need a graphical
session to attach to.

### 2. Portrait rotation

Rotation is the compositor's job, not a Chromium flag. Confirm the output name
and set the transform:

```bash
wlr-randr                                              # lists outputs, e.g. HDMI-A-1
wlr-randr --output HDMI-A-1 --transform 90             # or 270, depending on mount
```

Persist it (labwc runs this on session start):

```bash
mkdir -p ~/.config/labwc
printf 'wlr-randr --output HDMI-A-1 --transform 90 &\n' >> ~/.config/labwc/autostart
chmod +x ~/.config/labwc/autostart
```

On a wayfire-based image instead, set `transform = 90` under the output section
of `~/.config/wayfire.ini`. On a legacy X11 image, use
`xrandr --output HDMI-1 --rotate left`.

After rotating, `wlr-randr` should report the logical size as 1080×1920.

### 3. Kiosk service

```bash
sed -i 's/MIRROR_HOST/your-tailnet-host/' systemd/mirror-kiosk.service
mkdir -p ~/.config/systemd/user
cp systemd/mirror-kiosk.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now mirror-kiosk
sudo loginctl enable-linger "$USER"      # survives a headless reboot
journalctl --user -u mirror-kiosk -f
```

The unit runs Chromium with `--kiosk --noerrdialogs
--disable-session-crashed-bubble --disable-features=Translate` plus a few
quality-of-life flags. It deliberately does **not** use `--incognito`: the
dashboard keeps its last state in `localStorage` so a reboot with no network
still shows yesterday's data instead of an empty screen.

### 4. Hide the cursor and screen blanking

The CSS already sets `cursor: none`, so there is nothing to install. Disable the
compositor's own blanking so only the mirror decides when the panel is dark:

```bash
# labwc / wlroots
printf 'export WLR_NO_HARDWARE_CURSORS=1\n' >> ~/.profile
sudo raspi-config nonint do_blanking 1     # 1 = disable blanking
```

### 5. pi-agent (display power)

```bash
sudo mkdir -p /opt/mirror && sudo cp -r pi-agent /opt/mirror/
mkdir -p ~/.config/systemd/user ~/.config/mirror
cp systemd/pi-agent.service ~/.config/systemd/user/
printf 'PI_AGENT_TOKEN=%s\n' "$(openssl rand -hex 32)" > ~/.config/mirror/pi-agent.env
chmod 600 ~/.config/mirror/pi-agent.env
sudo usermod -aG video "$USER"             # for the vcgencmd fallback
systemctl --user daemon-reload
systemctl --user enable --now pi-agent
curl -fsS localhost:8420/health
```

Put the same token in the server's `PI_AGENT_TOKEN`, and the Pi's URL in
`PI_AGENT_URL`.

The agent tries `wlr-randr --output HDMI-A-1 --off/--on`, then
`vcgencmd display_power 0/1`, then `xset dpms force off/on`, and remembers the
first backend that works. `GET /health` reports which one it settled on.

---

## Display control

```bash
# on
curl -fsS -X POST http://HOST:8390/api/display/on \
  -H "Authorization: Bearer $DISPLAY_TOKEN"

# off
curl -fsS -X POST http://HOST:8390/api/display/off \
  -H "Authorization: Bearer $DISPLAY_TOKEN"
```

Response: `{"ok":true,"on":true,"source":"api","relay":"ok"}`. `relay` is `ok`,
`unreachable` (Pi asleep or offline — soft state still flipped), `disabled` (no
`PI_AGENT_URL`) or `mock`. `ignored` means a manual hold on the Pi refused the
write, and `failed` means the panel reported the opposite state; both return the
panel's real `on` value and leave soft state matching it.

Soft state is what the mirror actually obeys: display off fades the whole
dashboard to pure black, pushed to every client instantly over SSE. On a two-way
mirror, black **is** off — the panel relay is a power optimisation on top. The
server also polls `/display/status` every 30s (`DISPLAY_RECONCILE_MS`) and
corrects soft state if the panel and dashboard ever disagree.

### Walk-by lighting

Set `BEDROOM_WALK_BY=1` to send fresh clear-to-occupied transitions from
`/api/sensors` to the local bedroom bridge on port 8875. The bridge checks
occupancy, daylight, sleep and manual overrides before turning on lights.
Mock mode and display animation pings never trigger lighting.

Hue sometimes reports a lamp as on and drops it again within seconds. After
lighting the room the server therefore asks the bridge to `retry` every 10
seconds, up to three times, until no lamp had to be sent again. The bridge
(`~/homeassistant/surface-voice/bedroom_lights.py`) tells those drops from a
person's switch-off, which still keeps the room dark for 30 minutes.

### Magnesium reminder

Ten hours before the alarm (Echo or Eight Sleep), or before the planned wake time
without one, `src/reminder.js` lights the mirror for about 30 seconds and puts
"Magnesium glycinate" at the top of the live map. It happens once a night, and
only when Home Assistant says Maanav is home, out of bed and awake; until then it
waits, and gives up at bed time. It lights through the dark hold of an armed
alarm, but not through an "off" given by hand. The note stays on the map until bed.

### Presence → full-intensity motion

The kiosk idles in `calm`: every ambient animation runs, at ~40% intensity on
slow cycles. A presence ping switches it to `active` for 90 seconds — same
animations, roughly double tempo, full brightness. A Spotify track change and a
`/api/say` push do the same thing on their own.

```bash
curl -fsS -X POST http://HOST:8390/api/presence \
  -H "Authorization: Bearer $DISPLAY_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"source":"mmwave"}'
```

The server keeps no presence state: the ping is normalised and relayed to the
kiosk over SSE, nothing more. Body fields are all optional — `present` (default
`true`), `source`, `holdMs`. Between 22:30 and 05:00 the mirror is in `night` and
ignores the escalation, and `prefers-reduced-motion` disables it everywhere.

### The night lock

`src/night-guard.js` keeps the panel dark while you sleep. The schedule
(`public/sleep-model.js`, shared with the dashboard) is:

- **bed** = first meeting tomorrow − 8.5h, never later than `SLEEP_LATEST_BED` (00:30).
  `SLEEP_PLAN` changes that latest time from a given evening on. Meetings where
  you are an optional guest are ignored
- **night** starts `SLEEP_LOCK_GRACE_MIN` after bed and lasts until **wake**: the
  enabled Eight Sleep alarm, or bed + `SLEEP_HOURS`

During the night the guard parks a manual "off" hold on the pi-agent that
expires at wake time. It only arms once the panel is already off, so being at
the mirror past bedtime never blanks it; walking away does. Waking in the
night, lights, getting up — none of it wakes the glass. Only a manual
`POST /api/display/manual {"mode":"on"}` releases a night early.
`/api/state.sleep` and `/healthz` show the current phase.

While the panel is dark for the night (the off hold or the schedule's locked
window), the Pi's backlight controller stops reading the presence sensor and
the BH1750 lux sensor, sends no walk-by telemetry, and cannot wake the
backlight. It starts sensing again at wake or when an off hold is released.

### Eight Sleep summaries and alarms

Run `python3 scripts/eight_sleep.py login` as the mirror service user.
Open the printed URL in a browser on that machine and grant sleep and device
reads. The loopback callback stores renewable credentials in
`~/.config/smart-mirror/eight-sleep-oauth.json` with mode 0600. Keep this file
private. The client uses Python 3.10+ and the standard library.

The mirror uses [Eight Sleep’s official server](https://public-api.8slp.net/connectors)
for wake time, sleep fitness score, up to seven nights of daily HRV and score
averages, and the next scheduled Pod alarm. Home Assistant supplies Echo and
light states. An unavailable Pod alarm does not count as proof of no alarm.

Repeat login to renew a revoked connection. Eight Sleep groups local clients
under “Tools on your computer”, so disconnecting that entry also affects
other local clients.

### Eight Sleep → display on

Eight Sleep has no first-party webhook, so trigger it from whatever already
watches your bed. Any of these work:

```bash
# Home Assistant automation (sleep tracking integration)
# configuration.yaml
rest_command:
  mirror_on:
    url: "http://HOST:8390/api/display/on"
    method: POST
    headers:
      authorization: !secret mirror_display_token

# automation
- alias: mirror on when I get up
  trigger:
    - platform: state
      entity_id: binary_sensor.eight_sleep_bed_presence
      to: "off"
      for: "00:02:00"
  action:
    - service: rest_command.mirror_on
```

```bash
# IFTTT / Shortcuts / anything that can make an HTTP request
curl -fsS -X POST http://HOST:8390/api/display/on \
  -H "Authorization: Bearer REDACTED"
```

```bash
# belt and braces: a cron wake at 06:00 local
0 6 * * * curl -fsS -X POST http://HOST:8390/api/display/on -H "Authorization: Bearer $DISPLAY_TOKEN"
```

---

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/` | The dashboard (kiosk target) |
| `GET` | `/api/state` | One JSON blob: all modules + display state |
| `GET` | `/api/events` | SSE; pushes the same blob on change |
| `POST` | `/api/display/on` | Bearer `DISPLAY_TOKEN` |
| `POST` | `/api/display/off` | Bearer `DISPLAY_TOKEN` |
| `POST` | `/api/say` | Push a line of Hermy dialogue. Bearer `DISPLAY_TOKEN` |
| `POST` | `/api/presence` | "Someone is at the mirror" — runs the animations at full intensity for 90s. Bearer `DISPLAY_TOKEN` |
| `GET` | `/healthz` | Per-module ok/error/age, SSE client count |
| `POST` | `/api/display/manual` | `{mode:on|off|auto, duration_s?, percent?}` hold. Bearer `DISPLAY_TOKEN` |
| `GET` | `/dashboard` | The mirror page; `?view=mirror` is the kiosk, `?example=` scenarios |

`/api/state`:

```json
{
  "generatedAt": "2026-08-23T07:42:11.004Z",
  "modules": {
    "weather":  { "data": { "current": { "temp": 13, "text": "rain", "glyph": "⋮⋮" } }, "fetchedAt": 1787..., "stale": false },
    "calendar": { "data": { "today": [], "tomorrow": [] }, "fetchedAt": 1787..., "stale": false },
    "quote":    { "data": { "text": "…", "author": "…", "source": "zenquotes" }, "fetchedAt": 1787..., "stale": false },
    "notion":   { "data": { "groups": [], "more": 0, "stub": true }, "fetchedAt": 1787..., "stale": false }
  },
  "display": { "on": true }
}
```

---

## Offline behaviour

This is the part that matters on a wall.

- The clock is client-side and never waits for anything.
- Every module writes its last-good payload to `data/cache.json`; the server
  serves that at boot before the first fetch returns.
- The browser also keeps the last state in `localStorage`, so a Pi that reboots
  with the network down paints real content immediately.
- A module whose data has aged past its window is served with `stale: true`. The
  only UI for that is **one dot at 25% opacity** in the corner. No text, no
  "reconnecting", no spinner, ever.
- Every outbound request has a hard 10s timeout. A module failure is logged and
  otherwise invisible; the process does not exit.
- SSE drops are handled by falling back to 60s polling and retrying SSE every
  30s in the background.

---

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Blank black screen | `curl HOST:8390/api/state`; then `journalctl --user -u mirror-kiosk` |
| Dashboard but no data | `/healthz` — each module reports `ok` and `error` |
| Everything shifted a few px | Intentional: burn-in mitigation nudges the layout every ~10 min |
| Landscape, not portrait | `wlr-randr` transform not applied — see *Portrait rotation* |
| Calendar empty | `GOOGLE_CALENDAR_IDS` set? `/healthz` calendar error? token file readable? |
| `invalid_grant` in logs | Refresh token revoked or the consent screen is still in *Testing* with an expired grant — redo step 4 |
| Todos empty | Expected until the Notion DB is shared — see SETUP_TODO.md |
| `/api/display/*` 503 | `DISPLAY_TOKEN` is empty; the endpoint fails closed |
| `relay: unreachable` | pi-agent down or `PI_AGENT_URL` wrong; soft state still flipped |
| Panel never sleeps | pi-agent `/health` shows which backend it chose; check `video` group |

---

## Repo layout

```
server.js              express app, routes, boot, graceful shutdown
src/
  config.js            .env -> config (with defaults)
  cache.js             disk cache + staleness logic
  store.js             the /api/state blob, subscribers, refresh orchestration
  scheduler.js         interval + wall-clock cadences
  sse.js               GET /api/events
  display.js           bearer auth, soft state, Pi relay and holds
  night-guard.js       keeps the panel dark during the night phase
  http.js              fetch with hard timeouts
  time.js              Intl-only timezone math
  logger.js
  modules/
    index.js           module registry
    weather.js         open-meteo -> what the panel shows
    wmo.js             WMO code -> text + line glyph
    calendar.js        google calendar v3, merge + today/tomorrow
    google-auth.js     refresh-token OAuth
    quote.js           zenquotes + tone filter + local fallback
    quotes-fallback.json
    notion.js          todos (stub until the DB is shared)
    threads.js         T3 Code threads that are not settled, on every machine in T3_SERVERS
    lights.js          the four bedroom lamps, from Home Assistant
    alarm.js           the next wake alarm from Home Assistant and Eight Sleep
    year.js            trips, weddings, birthdays: Notion Goals Tracker + calendar
public/
  dashboard.html/.css/.js         the mirror page (hot-reloads on deploy)
  day-model.js                    headline + "rest of today" stream (pure)
  sleep-model.js                  the night schedule, shared with the server
  attention.js                    freshness + calendar helpers
  dashboard-examples.js           ?example= scenarios
pi-agent/agent.js      zero-dep display power relay for the Pi
systemd/               mirror-server · mirror-kiosk · pi-agent units
test/                  node --test: wmo, quote fallback, cache staleness
data/                  runtime cache (gitignored)
```

See [DESIGN.md](DESIGN.md) for the layout system and how to add a module, and
[SETUP_TODO.md](SETUP_TODO.md) for what is still blocked.
