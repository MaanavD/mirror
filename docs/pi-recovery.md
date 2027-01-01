# Smart mirror recovery

## Check deployment

On Surface, the delivery job tries the known Tailscale SSH host for up to two hours. It stops on authentication failure, a changed host key, an installation error or a completed status check. A running delivery job alone does not establish that anything has changed on the Pi.

```sh
journalctl --user -u mirror-recovery-delivery.service -n 30 --no-pager
```

On the Pi, verify the timer and the actual watchdog separately.

```sh
systemctl is-active smart-mirror-recovery.timer
sudo journalctl -u mirror-recovery-install -u smart-mirror-recovery.service -n 30 --no-pager
sudo cat /run/smart-mirror-recovery/status.json
systemctl show -p RuntimeWatchdogUSec
cat /sys/class/watchdog/watchdog0/{identity,state,timeout}
```

## What recovers

The timer checks every 45 seconds. Four consecutive failed checks trigger at most one attempt per component every 15 minutes.

* For Wi-Fi, the Pi needs a known profile. While associated, it must lose both the dashboard and a previously responsive router. When disconnected it can reactivate the last observed profile. It leaves the Wi-Fi band and credentials alone.
* For Chromium, the Pi first has to observe the dashboard tab on the local debugging endpoint. If the tab or endpoint subsequently disappears while the dashboard server is reachable, the Pi asks systemd to restart the running kiosk. A hung renderer that still reports its tab may escape detection.
* The installer requests a 60 second systemd runtime watchdog only if it detects an idle Broadcom watchdog that can be stopped and no existing runtime watchdog policy. The actual timeout depends on the hardware and kernel. An active watchdog resets a Pi if systemd stops servicing it. Neither loss of connectivity nor undervoltage directly triggers a reset. The watchdog cannot restore missing power or repair a corrupt SD card.

## Power observations

The status file lives in RAM and resets at boot. In each backlight group, `low` counts samples where the Pi's voltage alarm was active. `samples` is the total sample count. The readings cannot quantify current, locate voltage drop or catch every brief dip. A power-only USB load may be absent from `lsusb`. An inline USB meter on an accessible external USB accessory can measure that accessory's current. Keep the powered enclosure closed.

## Undo

To cancel pending delivery on Surface, run `systemctl --user stop mirror-recovery-delivery.service`. This does not reverse an installation that has already started on the Pi.

On the Pi, stop the timer with `sudo systemctl disable --now smart-mirror-recovery.timer`. To remove this installer's runtime watchdog policy, inspect `/etc/systemd/system.conf.d/80-smart-mirror-watchdog.conf` first. If it contains only the installed setting, remove that file, run `sudo systemctl daemon-reload` and recheck the watchdog state above.
