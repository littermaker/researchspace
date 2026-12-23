"""Local PWA host. The optional bridge only accepts fixed repository operations."""

import http.server, json, os, re, shutil, subprocess, sys, pathlib, webbrowser
from functools import partial

root = pathlib.Path(__file__).resolve().parent
port = int(os.getenv("RS_PORT", "17423"))
url = f"http://127.0.0.1:{port}"
gh = os.getenv("RS_GH") or shutil.which("gh")
repo = os.getenv("RS_REPO", "")
if gh and not repo:
    try:
        repo = (
            subprocess.check_output(
                [gh, "api", "user", "--jq", ".login"], timeout=12, text=True
            ).strip()
            + "/researchspace-data"
        )
    except Exception:
        pass
enabled = bool(gh and re.fullmatch(r"[\w-]+/[\w.-]+", repo))


class App(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".mjs": "text/javascript",
        ".js": "text/javascript",
        ".webmanifest": "application/manifest+json",
    }

    def end_headers(self):
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def send_json(self, obj, status=200):
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps(obj).encode())

    def do_GET(self):
        if self.path == "/config":
            return self.send_json({"repo": repo if enabled else ""})
        super().do_GET()

    def do_POST(self):
        if not (
            enabled
            and self.path == "/bridge"
            and self.headers.get("X-RS") == "1"
            and self.headers.get("Origin") == url
            and self.headers.get("Host") == url[7:]
        ):
            return self.send_error(403)
        try:
            n = int(self.headers["Content-Length"])
            if n > 50000000:
                return self.send_error(413)
            req = json.loads(self.rfile.read(n))
            path = req["path"]
            body = req.get("body")
            if body is None:
                if path and not re.fullmatch(
                    r"/git/(trees/main\?recursive=1|blobs/[a-f0-9]{40})", path
                ):
                    return self.send_error(403)
            elif not re.fullmatch(
                r"/contents/(records/[\w-]+\.json|pdf/[0-9a-f]{64}\.pdf)", path
            ) or set(body) - {"content", "message", "sha"}:
                return self.send_error(403)
            endpoint = "repos/" + repo

            def call(p, data=None):
                args = [gh, "api", endpoint + p] + (
                    ["-X", "PUT", "--input", "-"] if data else []
                )
                result = subprocess.run(
                    args,
                    input=json.dumps(data).encode() if data else None,
                    capture_output=True,
                    timeout=105,
                )
                if result.returncode:
                    match = re.search(rb"HTTP (\d{3})", result.stderr)
                    raise ConnectionError(int(match[1]) if match else 502)
                return json.loads(result.stdout)

            if body and not call("")["private"]:
                return self.send_error(403)
            self.send_json(call(path, body))
        except ConnectionError as e:
            self.send_json({}, e.args[0])
        except Exception:
            self.send_json({}, 502)


if __name__ == "__main__":
    try:
        server = http.server.ThreadingHTTPServer(
            ("127.0.0.1", port), partial(App, directory=str(root / "web"))
        )
    except OSError:
        print("Port already in use. Check " + url)
        sys.exit(1)
    print(url, flush=True)
    if "--quiet" not in sys.argv:
        chrome = shutil.which("google-chrome") or next(
            (
                str(x)
                for x in [
                    pathlib.Path(os.getenv("PROGRAMFILES", "C:/Program Files"))
                    / "Google/Chrome/Application/chrome.exe",
                    pathlib.Path(
                        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
                    ),
                ]
                if x.exists()
            ),
            None,
        )
        if chrome:
            subprocess.Popen([chrome, "--app=" + url])
    server.serve_forever()
