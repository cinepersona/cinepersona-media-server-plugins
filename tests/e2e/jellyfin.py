#!/usr/bin/env python3
"""Run a real Jellyfin server with a CinePersona plugin build against a fake CinePersona API.

jellyfin.py <server-dir> <plugin-dir> <port> <work-dir>

<server-dir>: an unpacked official server build (repo.jellyfin.org), <plugin-dir>: an unpacked
release zip, <work-dir>: scratch folder, wiped on every run. Needs ffmpeg.
"""
import http.server, json, os, pathlib, shutil, subprocess, sys, threading, time, urllib.error, urllib.request
server, plugin, port, work = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]), int(sys.argv[3]), pathlib.Path(sys.argv[4])
GUID = "f62e8471-469b-43d8-b57f-f4a4d7d10002"
seen = []

class Fake(http.server.BaseHTTPRequestHandler):
    def reply(self, body):
        raw = json.dumps(body).encode(); self.send_response(200); self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw))); self.end_headers(); self.wfile.write(raw)
    def handle_any(self):
        n = int(self.headers.get("Content-Length") or 0); raw = self.rfile.read(n)
        seen.append((self.command, self.path.split("?")[0], json.loads(raw) if raw else None, self.headers.get("X-API-Key")))
        if self.path.startswith("/open/v1/sync"):
            return self.reply({"success": True, "paging": {"hasMore": False}, "activities": [
                {"status": "WATCHED", "rating": 9, "watchedAt": "2026-01-02T00:00:00Z", "movie": {"imdbId": "tt0111161", "tmdbId": 278}}]})
        self.reply({"success": True, "matched": 2, "status": "ok"})
    do_GET = do_POST = do_PUT = handle_any
    def log_message(self, *a): pass

fake = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Fake); threading.Thread(target=fake.serve_forever, daemon=True).start()
fake_url = f"http://127.0.0.1:{fake.server_port}"
base = f"http://127.0.0.1:{port}"
shutil.rmtree(work, ignore_errors=True)
data, media = work / "data", work / "media"
for name, imdb, tmdb in (("The Shawshank Redemption (1994)", "tt0111161", 278), ("Rear Window (1954)", "tt0047396", 567)):
    d = media / name; d.mkdir(parents=True)
    subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=c=black:s=1920x1080:d=2", "-y", str(d / f"{name}.mkv")], check=True)
    title = name[:-7]
    (d / "movie.nfo").write_text(f'<movie><title>{title}</title><uniqueid type="imdb" default="true">{imdb}</uniqueid><uniqueid type="tmdb">{tmdb}</uniqueid><imdbid>{imdb}</imdbid><tmdbid>{tmdb}</tmdbid></movie>')
shutil.copytree(plugin, data / "plugins" / "CinePersona")
(data / "config").mkdir(parents=True)
(data / "config" / "network.xml").write_text(f'<?xml version="1.0"?><NetworkConfiguration><InternalHttpPort>{port}</InternalHttpPort><PublicHttpPort>{port}</PublicHttpPort><AutoDiscovery>false</AutoDiscovery></NetworkConfiguration>')
exe = next(p for p in server.rglob("jellyfin") if p.is_file() and os.access(p, os.X_OK))
token = ""
def call(method, path, body=None, ok_fail=False):
    req = urllib.request.Request(base + path, method=method, data=None if body is None else json.dumps(body).encode())
    req.add_header("Content-Type", "application/json")
    req.add_header("Authorization", f'MediaBrowser Client="e2e", Device="e2e", DeviceId="e2e", Version="1"' + (f', Token="{token}"' if token else ""))
    try:
        with urllib.request.urlopen(req, timeout=15) as r: raw = r.read(); return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        if ok_fail: return None
        raise RuntimeError(f"{method} {path}: {e.code} {e.read()[:200]}")
log = open(work / "server.log", "w")
def start():
    p = subprocess.Popen([str(exe), "--datadir", str(data), "--configdir", str(data / "config"), "--cachedir", str(work / "cache"), "--logdir", str(work / "log"), "--nowebclient", "--ffmpeg", shutil.which("ffmpeg")], stdout=log, stderr=log)
    for _ in range(120):
        if p.poll() is not None: raise RuntimeError("server exited")
        try:
            info = call("GET", "/System/Info/Public")
            if "Version" in info: return p, info
        except Exception: pass
        time.sleep(.5)
    raise RuntimeError("server did not start")
def stop(p):
    p.terminate()
    try: p.wait(8)
    except subprocess.TimeoutExpired: p.kill(); p.wait()
proc, info = start(); print("server", info["Version"])
try:
    for _ in range(40):
        try: call("GET", "/Startup/User"); break
        except Exception: time.sleep(.5)
    call("POST", "/Startup/Configuration", {"UICulture": "en-US", "MetadataCountryCode": "US", "PreferredMetadataLanguage": "en"})
    call("POST", "/Startup/User", {"Name": "e2e", "Password": "e2e-local-only"}); call("POST", "/Startup/Complete")
    auth = call("POST", "/Users/AuthenticateByName", {"Username": "e2e", "Pw": "e2e-local-only"}); token = auth["AccessToken"]; uid = auth["User"]["Id"]
    opts = {"LibraryOptions": {"EnableInternetProviders": False, "PathInfos": [{"Path": str(media)}], "TypeOptions": [{"Type": "Movie", "MetadataFetchers": [], "ImageFetchers": []}]}}
    call("POST", "/Library/VirtualFolders?name=Movies&collectionType=movies&refreshLibrary=true", opts)
    items = []
    for n in range(80):
        if n and n % 12 == 0: call('POST', '/Library/Refresh')
        items = call("GET", f"/Items?userId={uid}&includeItemTypes=Movie&recursive=true&fields=ProviderIds")["Items"]
        if len(items) == 2 and all(i.get("ProviderIds", {}).get("Imdb") for i in items): break
        time.sleep(.5)
    if len(items) != 2: raise RuntimeError('test library was not scanned')
    print("library", [(i["Name"], i.get("ProviderIds")) for i in items])
    pl = [p for p in call("GET", "/Plugins") if p["Id"].replace("-", "") == GUID.replace("-", "")]
    print("plugin", [(p["Version"], p["Status"]) for p in pl])
    if not pl: raise RuntimeError("plugin not listed")
    cfg = call("GET", f"/Plugins/{GUID}/Configuration")
    cfg.update({"ServerUrl": fake_url, "SyncUserId": uid, "ApiKey": "local-test-key", "UserProfiles": [{"UserId": uid, "ApiKey": "local-test-key", "Enabled": True}]})
    call("POST", f"/Plugins/{GUID}/Configuration", cfg)
    stop(proc); seen.clear()
    proc, _ = start()
    for _ in range(100):
        if any(s[1].startswith("/open/v1/media-library") for s in seen) or "reverse sync failed" in (work / "server.log").read_text(): break
        time.sleep(.5)
    time.sleep(1.5)
    items = {i["Name"]: i for i in call("GET", f"/Items?userId={uid}&includeItemTypes=Movie&recursive=true&enableUserData=true")["Items"]}
    ud = items["The Shawshank Redemption"]["UserData"]
    call("POST", f"/UserPlayedItems/{items['Rear Window']['Id']}?userId={uid}"); time.sleep(2)
    lib = [s for s in seen if s[1].startswith("/open/v1/media-library")]
    checks = {
        "pulls history": any(s[0] == "GET" and s[1] == "/open/v1/sync" for s in seen),
        "marks film played and rated": bool(ud.get("Played")) and ud.get("Rating") == 9,
        "uploads owned films": bool(lib) and sorted(i["tmdb"] for i in lib[0][2]["items"]) == [278, 567],
        "quality tag": bool(lib) and {i["quality"] for i in lib[0][2]["items"]} == {"1080p"},
        "logs a film marked watched": any(s[1] == "/v1/webhook/jellyfin" for s in seen),
        "sends the key": bool(seen) and all(s[3] == "local-test-key" for s in seen),
    }
    for k, v in checks.items(): print("PASS" if v else "FAIL", k)
    errs = [l for l in (work / "server.log").read_text().splitlines() if "CinePersona" in l and ("[ERR]" in l or "[WRN]" in l) or "TypeLoadException" in l or "MissingMethod" in l]
    print("\n".join(dict.fromkeys(e[:260] for e in errs[:8])))
    sys.exit(0 if all(checks.values()) else 1)
finally:
    stop(proc)
