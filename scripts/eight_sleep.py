"""Read-only Eight Sleep client for the mirror and local calendar."""
import base64
import fcntl
import hashlib
import json
import os
from pathlib import Path
import secrets
import sys
import tempfile
import time
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlencode, urlsplit
from urllib.request import Request, urlopen

RESOURCE = "https://public-api.8slp.net/mcp"
ISSUER = "https://auth-api.8slp.net"
AUTH = ISSUER + "/v1"
STORE = Path.home() / ".config/smart-mirror/eight-sleep-oauth.json"


def post(url, data, headers=None):
    body = data if isinstance(data, bytes) else json.dumps(data).encode()
    headers = headers or {"Content-Type": "application/json"}
    with urlopen(Request(url, body, headers), timeout=6) as response:
        if response.headers.get_content_type() == "text/event-stream":
            for line in response:
                if line.startswith(b"data:"):
                    return json.loads(line[5:])
            raise ValueError("Missing MCP response")
        return json.load(response)


def exchange(client, **grant):
    result = post(AUTH + "/tokens", urlencode(dict(client_id=client, resource=RESOURCE, **grant)).encode(),
                  {"Content-Type": "application/x-www-form-urlencoded"})
    record = dict(client=client, access=result["access_token"],
                  refresh=result.get("refresh_token") or grant["refresh_token"],
                  expires=time.time() + int(result["expires_in"]))
    STORE.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode="w", dir=STORE.parent, delete=False) as out:
        json.dump(record, out)
    os.replace(out.name, STORE)
    return record


def login():
    from http.server import BaseHTTPRequestHandler, HTTPServer
    state = secrets.token_urlsafe(32)
    verifier = secrets.token_urlsafe(64)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")

    class Callback(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_GET(self):
            url = urlsplit(self.path)
            query = parse_qs(url.query)
            if url.path != "/callback" or query.get("state") != [state]:
                return self.send_error(400)
            if query.get("iss", [ISSUER]) != [ISSUER] or not query.get("code"):
                return self.send_error(403)
            exchange(client, grant_type="authorization_code", code=query["code"][0],
                     redirect_uri=redirect, code_verifier=verifier)
            self.send_response(200)
            self.send_header("Content-Type", "text/plain")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(b"Eight Sleep connected. You can close this tab.")
            self.server.done = True

    with HTTPServer(("127.0.0.1", 0), Callback) as server:
        redirect = f"http://127.0.0.1:{server.server_port}/callback"
        client = post(AUTH + "/oauth/register", dict(client_name="Smart Mirror",
                      redirect_uris=[redirect], grant_types=["authorization_code", "refresh_token"],
                      response_types=["code"], token_endpoint_auth_method="none"))["client_id"]
        print(AUTH + "/ui/authorize?" + urlencode(dict(client_id=client, response_type="code",
              redirect_uri=redirect, resource=RESOURCE, scope="read_sleep read_device",
              state=state, code_challenge=challenge, code_challenge_method="S256")), flush=True)
        server.timeout = 5
        deadline = time.monotonic() + 600
        while not getattr(server, "done", False):
            if time.monotonic() > deadline:
                raise TimeoutError()
            server.handle_request()


def access_token(rejected=None):
    # Serialize rotating refresh tokens across the mirror and calendar processes.
    with STORE.with_suffix(".lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        record = json.loads(STORE.read_text())
        if record["expires"] <= time.time() + 45 or record["access"] == rejected:
            record = exchange(record["client"], grant_type="refresh_token",
                              refresh_token=record["refresh"])
        return record["access"]


def read(name, **args):
    if name not in ("get_sleep_days", "list_alarms"):
        raise ValueError("Unsupported read")
    token = access_token()
    for attempt in range(2):
        try:
            result = post(RESOURCE, dict(jsonrpc="2.0", id=1, method="tools/call",
                          params=dict(name=name, arguments=args)),
                          {"Authorization": "Bearer " + token, "Content-Type": "application/json",
                           "Accept": "application/json, text/event-stream"})["result"]
            if result.get("isError"):
                raise ValueError("Eight Sleep read failed")
            return result.get("structuredContent") or json.loads(result["content"][0]["text"])
        except HTTPError as exc:
            if attempt or exc.code != 401:
                raise
            token = access_token(token)


def sleep_days(today, count=14):
    from datetime import timedelta
    start = today - timedelta(days=count - 1)
    rows = read("get_sleep_days", **{"from": start.isoformat(), "to": today.isoformat()})["days"]
    return sorted((row for row in rows if start.isoformat() <= row["date"] <= today.isoformat()),
                  key=lambda row: row["date"])


def wellness(days):
    from statistics import mean

    def average(values):
        known = [v for v in values if v is not None]
        return mean(known) if known else None

    nights = [d for d in days if d.get("wakeUpAt")][-7:]
    if not nights:
        raise ValueError("No wake time")
    last = nights[-1]
    scores = [(d.get("scores") or {}).get("sleepFitnessScore") for d in nights]
    hrv = [((d.get("biometrics") or {}).get("hrv") or {}).get("current") for d in nights]
    seconds = (last.get("durations") or {}).get("sleepDurationSeconds")
    return dict(readiness=dict(sleep_score_avg=average(scores),
                               hrv_rmssd_avg=average(hrv),
                               nights_analyzed=len(nights)),
                wake=dict(wake_utc=last["wakeUpAt"], sleep_score=scores[-1],
                          incomplete=bool(last.get("incomplete") or last.get("processing")),
                          sleep_duration_h=seconds / 3600 if seconds is not None else None))


if __name__ == "__main__":
    from datetime import datetime
    from zoneinfo import ZoneInfo
    try:
        if sys.argv[1:] == ["login"]:
            login()
        elif sys.argv[1] == "sleep":
            print(json.dumps(wellness(sleep_days(datetime.now(ZoneInfo(sys.argv[2])).date()))))
        elif sys.argv[1] == "alarms":
            print(json.dumps(read("list_alarms")))
        else:
            raise ValueError()
    except Exception as exc:
        sys.exit("Eight Sleep command failed: " + type(exc).__name__)
