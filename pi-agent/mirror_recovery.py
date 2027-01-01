"""One local check per timer tick. Keep counters in RAM and never reboot on network loss."""
import json
import re
import subprocess
import time
import urllib.request
from pathlib import Path
from urllib.parse import urlsplit

STATE = Path("/run/smart-mirror-recovery/status.json")
SERVER = "http://100.94.66.103:8390"
KIOSK = "smart-mirror-kiosk.service"
COOLDOWN = 900
MISSES = 4


def command(*args, timeout=4):
    try:
        result = subprocess.run(args, capture_output=True, text=True, timeout=timeout)
        if result.returncode == 0:
            return result.stdout.strip()
    except (OSError, subprocess.TimeoutExpired):
        pass
    return None


def get_json(url):
    try:
        with urllib.request.urlopen(url, timeout=4) as response:
            return json.loads(response.read(32768))
    except (OSError, ValueError):
        return None


def due(state, key, failed, now):
    count = state.get(key + "_misses", 0) + 1 if failed else 0
    state[key + "_misses"] = count
    if count < MISSES or now < state.get(key + "_next", 0):
        return False
    state[key + "_next"] = now + COOLDOWN
    state[key + "_misses"] = 0
    return True


def wifi_failed(state, server_ok):
    if server_ok and state.get("router_verified"):
        return False
    info = command("nmcli", "-g", "GENERAL.STATE,GENERAL.CON-UUID,IP4.GATEWAY",
                   "device", "show", "wlan0")
    if not info:
        return False
    rows = info.splitlines()
    code = rows[0].split()[0]
    if code == "30":
        return not server_ok and bool(state.get("profile"))
    if code != "100" or len(rows) < 3 or not re.fullmatch(r"[a-f0-9-]{36}", rows[1]):
        return False
    profile, router = rows[1:3]
    if profile != state.get("profile") or router != state.get("router"):
        state.update(profile=profile, router=router, router_verified=False, wifi_misses=0)
    if not re.fullmatch(r"[0-9.]+", router):
        return False
    if command("ping", "-I", "wlan0", "-c", "2", "-W", "1", router) is not None:
        state["router_verified"] = True
        return False
    # Never cycle Wi-Fi just because Surface or Tailscale is unavailable.
    return not server_ok and state["router_verified"]


def dashboard_tab(pages):
    return isinstance(pages, list) and any(
        p.get("type") == "page" and urlsplit(p.get("url", "")).path == "/dashboard"
        for p in pages if isinstance(p, dict))


def power_sample(state):
    level = command("pinctrl", "get", "17") or ""
    mode = "on" if "| hi" in level else "off" if "| lo" in level else "unknown"
    for alarm in Path("/sys/class/hwmon").glob("hwmon*/in0_lcrit_alarm"):
        if (alarm.parent / "name").read_text().strip() != "rpi_volt":
            continue
        low = int(alarm.read_text().strip())
        group = state.setdefault("power", {}).setdefault(mode, {"samples": 0, "low": 0})
        group["samples"] += 1
        group["low"] += low
        state.update(backlight=mode, undervoltage=bool(low))
        break


def check(state, now):
    try:
        power_sample(state)
    except (OSError, ValueError):
        state["undervoltage"] = None
    server_ok = isinstance(get_json(SERVER + "/api/frontend-version"), dict)
    state["server_ok"] = server_ok
    reconnect = due(state, "wifi", wifi_failed(state, server_ok), now)
    pages = get_json("http://127.0.0.1:9222/json/list")
    tab = dashboard_tab(pages)
    state["dashboard_tab"] = tab
    if tab:
        state["tab_verified"] = True
    kiosk_failed = (server_ok and not tab and state.get("tab_verified")
                    and command("systemctl", "is-active", KIOSK) == "active")
    restart = due(state, "kiosk", kiosk_failed, now)
    if reconnect:
        return ["nmcli", "--wait", "25", "connection", "up", "uuid", state["profile"], "ifname", "wlan0"]
    if restart:
        return ["systemctl", "--no-block", "try-restart", KIOSK]
    return None


def main():
    state = json.loads(STATE.read_text()) if STATE.exists() else {}
    now = int(time.monotonic())
    action = check(state, now)
    state["uptime_s"] = now
    # Persist the cooldown before attempting recovery, even if the command stalls.
    tmp = STATE.with_suffix(".tmp")
    tmp.write_text(json.dumps(state, sort_keys=True) + "\n")
    tmp.replace(STATE)
    if action:
        print("Recovering", "Wi-Fi" if action[0] == "nmcli" else "kiosk", flush=True)
        if command(*action, timeout=30) is None:
            print("Recovery failed or timed out; cooldown remains in effect", flush=True)


if __name__ == "__main__":
    main()
