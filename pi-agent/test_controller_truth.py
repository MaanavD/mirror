import unittest
from unittest.mock import patch

import backlight_controller as module


@patch.object(module, "log", lambda message: None)
@patch.object(module, "MIRROR_URL", "http://dashboard.invalid")
@patch.object(module, "MIRROR_TOKEN", "test")
class ControllerTruth(unittest.TestCase):
    def test_ignored_wake_never_tells_dashboard_it_is_on(self):
        controller = module.Controller()
        with patch.object(controller, "_agent", return_value={
            "ok": False, "ignored": "manual_override", "on": False,
        }), patch.object(controller, "_mirror") as mirror:
            controller._sync_display(True)
        self.assertFalse(controller.display_on)
        self.assertEqual(controller.current_percent, 0)
        mirror.assert_not_called()

    def test_failed_wake_brightness_does_not_mark_display_on(self):
        controller = module.Controller()
        with patch.object(controller, "_agent", return_value={
            "ok": False, "on": False, "brightness": 20, "override": None,
        }), patch.object(controller, "_mirror") as mirror:
            controller._sync_display(True)
        self.assertFalse(controller.display_on)
        mirror.assert_not_called()

    def test_failed_wake_after_brightness_does_not_mark_display_on(self):
        controller = module.Controller()
        replies = [
            {"ok": True, "on": True, "brightness": 1, "override": None},
            {"ok": False, "on": False, "brightness": 1, "override": None},
        ]
        with patch.object(controller, "_agent", side_effect=replies), \
             patch.object(controller, "_mirror") as mirror:
            controller._sync_display(True)
        self.assertFalse(controller.display_on)
        mirror.assert_not_called()

    def test_failed_sleep_does_not_tell_dashboard_it_is_off(self):
        controller = module.Controller()
        controller.display_on = True
        controller.current_percent = 20
        with patch.object(controller, "_agent", return_value={
            "ok": False, "ignored": "manual_override", "on": True,
        }), patch.object(controller, "_mirror") as mirror:
            controller._sync_display(False)
        self.assertTrue(controller.display_on)
        self.assertEqual(controller.current_percent, 20)
        mirror.assert_not_called()

    def test_brightness_write_ignored_does_not_fake_display_on(self):
        controller = module.Controller()
        with patch.object(controller, "_agent", return_value={
            "ok": False, "ignored": "manual_override", "on": False,
        }):
            with self.assertRaises(RuntimeError):
                controller._set_brightness(50)
        self.assertFalse(controller.display_on)
        self.assertEqual(controller.current_percent, 0)

    def test_confirmed_wake_syncs_dashboard_on(self):
        controller = module.Controller()
        with patch.object(controller, "_agent", return_value={
            "ok": True, "on": True, "brightness": 1, "override": None,
        }), patch.object(controller, "_mirror", return_value={"relay": "ok"}) as mirror:
            controller._sync_display(True)
        self.assertTrue(controller.display_on)
        self.assertEqual(controller.current_percent, module.MIN_PERCENT)
        mirror.assert_called_once_with("/api/display/on")

    def test_confirmed_sleep_syncs_dashboard_off(self):
        controller = module.Controller()
        controller.display_on = True
        controller.current_percent = 20
        with patch.object(controller, "_agent", return_value={
            "ok": True, "on": False, "brightness": 20, "override": None,
        }), patch.object(controller, "_mirror", return_value={"relay": "ok"}) as mirror:
            controller._sync_display(False)
        self.assertFalse(controller.display_on)
        self.assertEqual(controller.current_percent, 0)
        mirror.assert_called_once_with("/api/display/off")


if __name__ == "__main__":
    unittest.main()
