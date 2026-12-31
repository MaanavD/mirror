# Smart mirror

Every time Maanav asks for a change, finish all of it without asking:

1. Work in `/home/maanav/mirror`, on the branch checked out there. The wall runs from this folder. Do not open branches or pull requests unless asked.
2. Run `npm test`. For live map changes also run `PAGE="http://localhost:8390/dashboard?view=mirror&w=live&preview" bash public/wizard/opts/live/test/fuzz.sh`; `bad` must be 0. A small or imperfect update still ships, but do not put a broken mirror on the wall.
3. Make it live (below).
4. `git add -A`, commit with a short message, and `git push`. If the push is rejected, pull with rebase and push again. Never force-push.
5. Say what is live and confirm that the push worked.

## This repo is public

Look at `git status` before you commit. Never commit keys, tokens, `.env` files, anything in `data/`, or screenshots and samples that hold real calendar, task, health or location data. Use invented data in tests and examples. If something private is new and not ignored, add it to `.gitignore`.

## Make it live

- Live map, `public/wizard/opts/live/`: the open page keeps its old code until it reloads. Wait until `display.on` is false in `/healthz`. Then call `http://localhost:8390/api/trial?set=demo`, wait for the Pi's `[trial] guard` line in `journalctl -u mirror-server`, and call `/api/trial?set=live`. Always end on the theme that was in `data/trial-theme` before.
- Default dashboard, `public/dashboard*`: it reloads by itself.
- `server.js` and `src/`: `sudo systemctl restart mirror-server`, then check `/healthz`.
- `pi-agent/`: this runs on the Raspberry Pi. Follow the README to copy it there.
