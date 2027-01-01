import unittest
from unittest.mock import patch
import mirror_recovery as r


class Recovery(unittest.TestCase):
    def setUp(self):
        self.state = {}
        self.server = True
        self.ping = True
        self.code = "100 (connected)"
        self.tab = True
        self.active = True
        self.profile = "a" * 8 + "-1234-1234-1234-1234567890ab"
        for name, fake in [("get_json", self.get_json), ("command", self.command),
                           ("power_sample", lambda state: None)]:
            helper = patch.object(r, name, fake)
            helper.start()
            self.addCleanup(helper.stop)

    def get_json(self, url):
        if url.startswith(r.SERVER):
            return {} if self.server else None
        return [{"type":"page", "url": r.SERVER + "/dashboard?view=mirror"}] if self.tab else None

    def command(self, op, *args):
        if op == "nmcli":
            return self.code + "\n" + self.profile + "\n192.168.4.1"
        if op == "ping":
            return "ok" if self.ping else None
        if op == "systemctl":
            return "active" if self.active else "inactive"
        self.fail(op)

    def tick(self, n=1):
        return r.check(self.state, 100 + 45*n)

    def test_healthy(self):
        self.assertIsNone(self.tick())
        self.assertTrue(self.state["router_verified"])
        self.assertTrue(self.state["dashboard_tab"])

    def test_surface_down_does_not_touch_radio_or_kiosk(self):
        self.tick()
        self.tab = self.server = False
        for n in range(2, 10):
            self.assertIsNone(self.tick(n))

    def test_blocked_icmp_does_not_cycle_wifi(self):
        self.ping = False
        self.tick()
        self.server = False
        for n in range(2, 10):
            self.assertIsNone(self.tick(n))

    def test_retries_only_known_profile_and_obeys_cooldown(self):
        self.tick()
        self.ping = self.server = False
        for n in range(2, 5):
            self.assertIsNone(self.tick(n))
        self.assertEqual(self.tick(5), ["nmcli", "--wait", "25", "connection", "up",
                                      "uuid", self.profile, "ifname", "wlan0"])
        for n in range(6, 25):
            self.assertIsNone(self.tick(n))
        self.assertEqual(self.tick(25)[0], "nmcli")

    def test_disconnected(self):
        self.tick()
        self.code = "30 (disconnected)"
        self.server = False
        for n in range(2, 5):
            self.assertIsNone(self.tick(n))
        self.assertEqual(self.tick(5)[0], "nmcli")

    def test_do_not_interrupt_authentication(self):
        self.tick()
        self.code = "60 (need auth)"
        self.ping = self.server = False
        for n in range(2, 10):
            self.assertIsNone(self.tick(n))

    def test_intermittent_loss_does_not_trigger(self):
        self.tick()
        for n in range(2, 14):
            self.ping = self.server = (n % 4 == 0)
            self.assertIsNone(self.tick(n))

    def test_kiosk_stopped_intentionally(self):
        self.tick()
        self.tab = self.active = False
        for n in range(2, 10):
            self.assertIsNone(self.tick(n))

    def test_missing_tab_only_restarts_kiosk(self):
        self.tick()
        self.tab = False
        for n in range(2, 5):
            self.assertIsNone(self.tick(n))
        self.assertEqual(self.tick(5), ["systemctl", "--no-block", "try-restart", r.KIOSK])
        for n in range(6, 12):
            self.assertIsNone(self.tick(n))

    def test_no_restart_if_debugging_disabled(self):
        self.tab = False
        for n in range(1, 12):
            self.assertIsNone(self.tick(n))


class Sampling(unittest.TestCase):
    def test_count_on_off_and_keep_unknown_separate(self):
        import tempfile
        from pathlib import Path
        with tempfile.TemporaryDirectory() as folder:
            alarm = Path(folder) / "in0_lcrit_alarm"
            (alarm.parent / "name").write_text("rpi_volt")
            state = {}
            with patch.object(r.Path, "glob", return_value=[alarm]):
                for level, value in [("hi", 1), ("lo", 0), ("hi", 0), ("?", 1)]:
                    alarm.write_text(str(value))
                    with patch.object(r, "command", return_value="17: op -- pd | " + level):
                        r.power_sample(state)
            self.assertEqual(state["power"]["on"], {"samples": 2, "low": 1})
            self.assertEqual(state["power"]["off"], {"samples": 1, "low": 0})
            self.assertEqual(state["power"]["unknown"], {"samples": 1, "low": 1})
