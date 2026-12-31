import { readRing } from './eight-sleep.js';
import { haStates } from './lights.js';

/*
  What will wake Maanav, from Eight Sleep and Home Assistant. Read-only. "Wake me up at 8" sets a
  pair: Eight Sleep at 7:55, the Echo at 8. The choice of time and the lamps'
  15 minutes copy next_alarm() in ~/homeassistant/surface-voice/bedroom_lights.py.
*/
export const ALARM_IDS = Object.freeze({
  echo: 'sensor.bedroom_echo_next_scheduled_alarm', label: 'sensor.bedroom_echo_next_alarm',
  sunrise: 'automation.bedroom_hue_sunrise', mode: 'input_text.bedroom_lighting_mode',
});
const MINUTE = 60_000;

export function shapeAlarm(states, now, ring) {
  const value = (key) => key === 'bed' ? ring : states.find((s) => s?.entity_id === ALARM_IDS[key])?.state;
  const time = (key) => { const at = Date.parse(value(key) ?? ''); return at > now ? at : 0; };
  // Home Assistant says "unknown" for no alarm. Anything else without a time
  // means nobody knows, and "no alarm set" is only worth reading if it is true.
  const answered = (key) => value(key) === 'unknown' || Number.isFinite(Date.parse(value(key) ?? ''));
  // The Echo also has ordinary alarms; only the wake one counts.
  const echo = String(value('label') ?? '').includes('Bedroom wake') ? time('echo') : 0, bed = time('bed');
  const paired = Boolean(echo && bed) && Math.abs(echo - bed - 5 * MINUTE) < 5000;
  const at = echo && (!bed || echo <= bed || paired) ? echo : bed;
  const iso = (t) => (t ? new Date(t).toISOString() : null);
  const lamps = at && value('sunrise') === 'on' && value('mode') !== 'guest' ? at - 15 * MINUTE : 0;
  return { known: Boolean(at) || (answered('echo') && answered('bed')), at: iso(at), echo: iso(echo), bed: iso(bed),
    alone: Boolean(at) && !(echo && bed) && answered('echo') && answered('bed'), lampsAt: iso(lamps) };
}

export const alarmModule = {
  name: 'alarm',
  refreshMs: 30_000,
  staleAfterMs: 3 * MINUTE,
  async fetch({ config, now, log, readAlarm = readRing }) {
    const [states, ring] = await Promise.all([
      haStates(config, Object.values(ALARM_IDS)).catch(() => {
        log?.warn?.('Home Assistant alarm states unavailable');
        return [];
      }),
      readAlarm(config, now).then(at => at ?? 'unknown').catch(() => {
        log?.warn?.('Eight Sleep alarm unavailable');
        return 'unavailable';
      }),
    ]);
    return shapeAlarm(states, now.getTime(), ring);
  },
  mock({ now }) {
    return shapeAlarm([{ entity_id: ALARM_IDS.echo, state: 'unknown' }], now.getTime(), 'unknown');
  },
};

export default alarmModule;
