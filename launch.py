"""Use the locally installed Chrome, with optional GitHub CLI integration."""

from pathlib import Path
import os, sys, subprocess, shutil, urllib.request, json

here = Path(__file__).resolve().parent
bundled = here.parent / "Runtime" / "gh.exe"
if bundled.exists() and os.name == "nt":
    os.environ.setdefault("RS_GH", str(bundled))
url = "http://127.0.0.1:17423/"
try:
    with urllib.request.urlopen(url + "config", timeout=1) as response:
        if "repo" not in json.load(response):
            raise RuntimeError("Port busy")
except (OSError, ValueError):
    os.chdir(here)
    sys.path.insert(0, str(here))
    import runpy

    runpy.run_path(str(here / "serve.py"), run_name="__main__")
else:
    chrome = next(
        (
            str(p)
            for p in (
                Path(os.getenv("PROGRAMFILES", "C:/Program Files"))
                / "Google/Chrome/Application/chrome.exe",
                Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
            )
            if p.exists()
        ),
        None,
    )
    if chrome:
        subprocess.Popen([chrome, "--app=" + url])
    else:
        print(url)
