import { createLogger } from './logger.js';
import { WAKE_CUTOFFS, wakeTimeFor } from '../public/day-model.js';
import { MINUTE } from '../public/attention.js';
import { haStates } from './modules/lights.js';

/*
  Lights the mirror for a moment, once a night, to say it is time for the
  magnesium: ten hours before the alarm, or the planned wake time without one.

  - Only for someone who is home and up. If Maanav is out, or in bed by the bed's
    own account, it waits, and gives up at bed time. No answer from the sensors counts as no.
  - An armed alarm keeps the glass dark for walk-bys, but not for this: it is
    the one thing the mirror was asked to light up for.
  - A person's own "off" wins, and so does a person's "on" (the panel is lit
    already, and a short lease here would cut theirs short).
  - The Pi turns the panel off by itself when the lease ends, so a server that
    dies in between cannot leave it lit.
*/

const TICK_MS = 15_000;
export const SHOW_MS = 25_000;
// The page wipes the map away once the reminder is over; the panel outlasts that.
export const LEASE_S = 34;
// The Pi caps itself at 1% from 22:30, which nobody would notice from across the room.
export const PERCENT = 25;

export const HOME = 'input_boolean.bedroom_home';
export const BED = 'binary_sensor.maanav_s_eight_sleep_side_bed_presence';
export const STAGE = 'sensor.maanav_s_eight_sleep_side_sleep_stage';
const ASLEEP = new Set(['light', 'deep', 'rem', 'asleep', 'nap']);

/** Why not now, or '' when Maanav is home and up. */
export function notNow(states) {
  const of = (id) => states.find((s) => s?.entity_id === id)?.state;
  if (of(HOME) !== 'on') return of(HOME) === 'off' ? 'not home' : 'no word on who is home';
  if (of(BED) !== 'off') return of(BED) === 'on' ? 'in bed' : 'no word from the bed';
  return ASLEEP.has(of(STAGE)) ? 'asleep' : '';
}

export class Reminder {
  #zone; #store; #display; #night; #cache; #read; #log;
  #what = WAKE_CUTOFFS[0];
  #timer = null;
  #ending = null;
  #busy = false;
  #said = '';

  constructor({ config, store, display, night, cache, read = () => haStates(config, [HOME, BED, STAGE]), log = createLogger('reminder') }) {
    this.#zone = config.timezone; this.#store = store; this.#display = display; this.#night = night; this.#cache = cache; this.#read = read; this.#log = log;
  }

  #wait(why) {
    if (why !== this.#said) this.#log.info(`${this.#what.id} waits: ${why}`);
    this.#said = why;
    return false;
  }

  /** True when this tick lit the mirror. */
  async tick(now = Date.now()) {
    if (this.#busy || this.#ending) return false;
    const s = this.#night.schedule(now), at = wakeTimeFor(this.#store.snapshot(), now, s, this.#zone) - this.#what.hoursBefore * 60 * MINUTE;
    // A late alarm can put it after bed time; then it gets half an hour.
    if (!(now >= at && now < Math.max(s.bedAt, at + 30 * MINUTE))) return false;
    if (this.#cache.get('reminder')?.night === s.night) return false;
    this.#busy = true;
    try {
      const why = notNow(await this.#read());
      if (why) return this.#wait(why);
      const panel = await this.#display.status();
      if (!panel) return this.#wait('the Pi does not answer');
      const held = panel.override?.mode;
      if (held === 'off' && !this.#night.holding) return this.#wait('switched off by hand');

      const wasOn = this.#store.displayOn;
      // The words first: the page draws them on the sheet the panel lights up.
      this.#store.setReminder({ id: this.#what.id, title: this.#what.label, until: new Date(now + SHOW_MS).toISOString() });
      if (held !== 'on') {
        const { relay } = await this.#display.manual('on', { percent: PERCENT, durationSec: LEASE_S });
        if (relay !== 'ok') {
          this.#store.setReminder(null);
          if (!wasOn) this.#store.setDisplay(false);
          return this.#wait('the Pi does not answer');
        }
        this.#night.lapse();
      }
      this.#cache.set('reminder', { night: s.night, fetchedAt: now });
      this.#ending = setTimeout(() => this.end(), SHOW_MS);
      this.#ending.unref?.();
      this.#said = '';
      this.#log.info(`${this.#what.id} shown`);
      return true;
    } finally {
      this.#busy = false;
    }
  }

  end() {
    clearTimeout(this.#ending);
    this.#ending = null;
    this.#store.setReminder(null);
  }

  start() {
    this.#timer ??= setInterval(() => this.tick().catch((err) => this.#log.warn(`tick failed: ${err.message}`)), TICK_MS);
    this.#timer.unref?.();
  }

  stop() {
    clearInterval(this.#timer);
    this.#timer = null;
    clearTimeout(this.#ending);
  }
}

export default Reminder;
