import threading
import unittest
from unittest.mock import patch

import backlight_controller as module


@patch.object(module, "log", lambda message: None)
@patch.object(module, "MIRROR_TOKEN", "test")
@patch.object(module, "MIRROR_URL", "http://dashboard.invalid")
class ControllerOutages(unittest.TestCase):
    def test_missing_sensor_falls_back_then_recovers(self):
        controller = module.Controller()
        with patch.object(module, "read_bh1750", side_effect=[36, OSError("missing"), 42, 43]) as read:
            self.assertEqual(controller._sample_lux(100), 36)
            self.assertIsNone(controller._sample_lux(101))
            self.assertIsNone(controller.snapshot()["lux"])
            self.assertIsNone(controller._sample_lux(160.75))
            self.assertEqual(read.call_count, 2)
            self.assertEqual(controller._sample_lux(161), 42)
            self.assertEqual(controller._sample_lux(161.25), 43)

    def test_slow_cue_does_not_block_or_spawn_more_workers(self):
        controller = module.Controller()
        controller.present = True
        controller.last_presence_push = -module.PRESENCE_REFRESH_SECONDS
        started, release = threading.Event(), threading.Event()

        def send(path, payload):
            if path == "/api/presence":
                started.set()
                release.wait(2)
                raise TimeoutError("offline")

        with patch.object(controller, "_mirror", side_effect=send) as post:
            controller._push_sensor_snapshot()
            try:
                self.assertTrue(started.wait(1))
                worker = controller.sensor_push_thread
                self.assertIsNotNone(worker)
                controller._push_sensor_snapshot()
                self.assertIs(controller.sensor_push_thread, worker)
                self.assertEqual(post.call_count, 2)
            finally:
                release.set()
            worker.join(1)
            self.assertIsNone(controller.sensor_push_thread)
            self.assertIn("offline", controller.snapshot()["lastError"])

    def test_no_late_presence_cue_after_departure(self):
        controller = module.Controller()
        controller.present = True
        controller.last_presence_push = -module.PRESENCE_REFRESH_SECONDS
        sent = threading.Event()

        def send(path, payload):
            with controller.lock:
                controller.present = False
            sent.set()

        with patch.object(controller, "_mirror", side_effect=send) as post:
            controller._push_sensor_snapshot()
            self.assertTrue(sent.wait(1))
            with controller.lock:
                worker = controller.sensor_push_thread
            if worker:
                worker.join(1)
            self.assertEqual(post.call_count, 1)
