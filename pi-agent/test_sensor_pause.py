"""The controller must stop sensing while the mirror is dark for the night."""
import unittest
from datetime import datetime, timedelta
from unittest.mock import patch

import backlight_controller as module


def replay(sleep_schedule=None, sleep_entry=None, override=None, present=True,
           initially_on=False, loops=8):
    clock = [100.0]
    controller = module.Controller()
    controller.sleep_schedule = sleep_schedule
    controller.sleep_entry = sleep_entry
    controller.manual_override = override
    controller.display_on = initially_on
    controller.current_percent = 20 if initially_on else 0
    controller.present = True if initially_on else None
    controller.last_presence_at = 100.0 if initially_on else None
    controller.lux = 50.0
    reads = {'presence': 0, 'lux': 0}
    actions = []
    snapshots = []

    first_sync = [True]

    def sync(on):
        # run() always turns the panel off once at startup; replay starts after that.
        if first_sync[0]:
            first_sync[0] = False
            return
        controller.display_on = on
        controller.current_percent = module.MIN_PERCENT if on else 0
        actions.append(('on' if on else 'off', controller.current_percent))

    def brightness(value):
        controller.current_percent = value
        actions.append(('brightness', value))

    def read_presence():
        reads['presence'] += 1
        return present

    def sample_lux(now):
        reads['lux'] += 1
        return 50.0

    def push_snapshot():
        snapshots.append(controller.snapshot())

    class Stop:
        count = 0

        def is_set(self):
            return self.count >= loops

        def wait(self, seconds):
            self.count += 1
            clock[0] += seconds

    controller.stop = Stop()
    controller._refresh_manual_override = lambda now: override
    controller._refresh_sleep_state = lambda now: None
    controller._read_presence = read_presence
    controller._sample_lux = sample_lux
    controller._sync_display = sync
    controller._set_brightness = brightness
    controller._push_sensor_snapshot = push_snapshot
    with patch.object(module.time, 'monotonic', side_effect=lambda: clock[0]), \
         patch.object(module, 'POLL_SECONDS', .25), \
         patch.object(module, 'MIRROR_URL', ''), \
         patch.object(module, 'brightness_for_lux', return_value=20), \
         patch.object(module, 'in_quiet_hours', return_value=False), \
         patch.object(module, 'log'):
        controller.run()
    return controller, reads, actions, snapshots


class SensorPause(unittest.TestCase):
    def test_schedule_lock_covers_only_until_wake(self):
        now = datetime(2026, 12, 31, 2, 0).astimezone()
        self.assertTrue(module.schedule_lock_active(
            {'locked': True, 'wakeAt': (now + timedelta(hours=1)).isoformat()}, now))
        self.assertFalse(module.schedule_lock_active(
            {'locked': True, 'wakeAt': now.isoformat()}, now))
        self.assertFalse(module.schedule_lock_active(
            {'locked': False, 'wakeAt': (now + timedelta(hours=1)).isoformat()}, now))
        self.assertFalse(module.schedule_lock_active(None, now))

    def test_dark_schedule_stops_presence_and_lux_sampling(self):
        schedule = {'locked': True, 'wakeAt': (datetime.now().astimezone() + timedelta(hours=1)).isoformat()}
        controller, reads, actions, snapshots = replay(sleep_schedule=schedule)
        self.assertEqual(reads, {'presence': 0, 'lux': 0})
        self.assertEqual(actions, [])
        self.assertTrue(controller.resting)
        self.assertEqual(controller.current_percent, 0)
        self.assertTrue(snapshots, 'the dashboard is told the sensors are clear')
        self.assertEqual(snapshots[0]['present'], None)
        self.assertEqual(snapshots[0]['lux'], None)

    def test_manual_off_hold_stops_sensing_immediately(self):
        controller, reads, actions, _ = replay(override={'mode': 'off'})
        self.assertEqual(reads, {'presence': 0, 'lux': 0})
        self.assertEqual(actions, [])
        self.assertTrue(controller.resting)

    def test_someone_still_using_the_mirror_past_bedtime_is_not_interrupted(self):
        schedule = {'locked': True, 'wakeAt': (datetime.now().astimezone() + timedelta(hours=1)).isoformat()}
        controller, reads, actions, _ = replay(
            sleep_schedule=schedule, present=True, initially_on=True, loops=3)
        self.assertGreater(reads['presence'], 0)
        self.assertFalse(controller.resting)
        self.assertTrue(controller.display_on)
        self.assertFalse(any(action == 'off' for action, _ in actions))

    def test_sensing_resumes_when_the_off_hold_lifts(self):
        clock = [100.0]

        def refresh(_now):
            controller.manual_override = None if clock[0] >= 101.0 else {'mode': 'off'}
            return controller.manual_override

        controller = module.Controller()
        controller.present = None
        controller.lux = 50.0
        reads = {'presence': 0, 'lux': 0}
        actions = []

        def sync(on):
            controller.display_on = on
            controller.current_percent = module.MIN_PERCENT if on else 0
            actions.append(('on' if on else 'off', controller.current_percent))

        def brightness(value):
            controller.current_percent = value
            actions.append(('brightness', value))

        class Stop:
            count = 0

            def is_set(self):
                return self.count >= 12

            def wait(self, seconds):
                self.count += 1
                clock[0] += seconds

        controller.stop = Stop()
        controller._refresh_manual_override = refresh
        controller._refresh_sleep_state = lambda now: None
        controller._read_presence = lambda: (
            reads.__setitem__('presence', reads['presence'] + 1) or True)
        controller._sample_lux = lambda now: (
            reads.__setitem__('lux', reads['lux'] + 1) or 50.0)
        controller._sync_display = sync
        controller._set_brightness = brightness
        controller._push_sensor_snapshot = lambda: None
        with patch.object(module.time, 'monotonic', side_effect=lambda: clock[0]), \
             patch.object(module, 'POLL_SECONDS', .25), \
             patch.object(module, 'MIRROR_URL', ''), \
             patch.object(module, 'brightness_for_lux', return_value=20), \
             patch.object(module, 'in_quiet_hours', return_value=False), \
             patch.object(module, 'log'):
            controller.run()
        self.assertGreater(reads['presence'], 0)
        self.assertTrue(any(action == 'on' for action, _ in actions))
        self.assertTrue(controller.display_on)

if __name__ == '__main__':
    unittest.main()
