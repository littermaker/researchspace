"""ResearchSpace SDK. No network traffic unless sync/publish is requested."""

import base64, datetime, hashlib, json, os, pathlib, re, subprocess, sys, time, uuid, platform, shutil
from pathlib import Path

HOME = Path(os.getenv("RS_HOME", "./.researchspace")).resolve()


def ident():
    return str(uuid.uuid4())


def now():
    return (
        datetime.datetime.now(datetime.timezone.utc).isoformat().replace("+00:00", "Z")
    )


def path(key):
    if not re.fullmatch(r"[\w-]{1,90}", key):
        raise ValueError("Invalid id")
    return HOME / "records" / (key + ".json")


def write(filename, value):
    filename.parent.mkdir(parents=True, exist_ok=True)
    tmp = filename.with_suffix("." + ident() + ".tmp")
    tmp.write_text(
        json.dumps(value, ensure_ascii=False, allow_nan=False), encoding="utf8"
    )
    tmp.replace(filename)


def read(key):
    return json.loads(path(key).read_text(encoding="utf8"))


def records(kind=None, include_deleted=False):
    for filename in (HOME / "records").glob("*.json"):
        row = read(filename.stem)
        if (not kind or row["type"] == kind) and (
            include_deleted or not row.get("deleted")
        ):
            yield row


def save(row):
    row = dict(row)
    row.setdefault("id", ident())
    filename = path(row["id"])
    if filename.exists() and read(row["id"])["rev"] != row.get("rev"):
        raise RuntimeError("Record changed on disk")
    parents = row.get("parents", []) + ([row["rev"]] if row.get("rev") else [])
    row.update(parents=parents, rev=ident(), updated=now())
    write(filename, row)
    return row


def command(args):
    try:
        return subprocess.check_output(
            args, stderr=subprocess.DEVNULL, text=True, timeout=5
        ).strip()
    except (OSError, subprocess.SubprocessError):
        return ""


def gpu():
    return command(
        [
            "nvidia-smi",
            "--query-gpu=name,utilization.gpu,memory.used,memory.total",
            "--format=csv,noheader",
        ]
    )


def api(route, body=None):
    repo = os.environ.get("RS_REPO", "")
    if not re.fullmatch(r"[\w-]+/[\w.-]+", repo):
        raise ValueError("Set RS_REPO to owner/private-repository")
    args = [os.getenv("RS_GH", "gh"), "api", "repos/" + repo + route]
    if body:
        args += ["--method", "PUT", "--input", "-"]
    out = subprocess.run(
        args,
        input=json.dumps(body).encode() if body else None,
        capture_output=True,
        timeout=120,
    )
    if out.returncode:
        raise RuntimeError(
            "GitHub CLI failed. Verify login, access and network. "
            + out.stderr.decode(errors="replace")[:200]
        )
    return json.loads(out.stdout)


def sync(only=None):
    """Merge by ancestry. Concurrent updates stay untouched until reconciled."""
    info = api("")
    if (
        info.get("private") is not True
        or info["full_name"].lower() != os.environ["RS_REPO"].lower()
    ):
        raise ValueError("Private repository required")
    tree = api("/git/trees/" + info["default_branch"] + "?recursive=1")
    if tree.get("truncated"):
        raise ValueError("Incomplete repository tree")
    remote = {x["path"]: x["sha"] for x in tree["tree"] if x["type"] == "blob"}
    paths = {p[8:-5] for p in remote if re.fullmatch(r"records/[\w-]+\.json", p)}
    local = {r["id"]: r for r in records(include_deleted=True)}
    stats = {"pushed": 0, "pulled": 0, "conflicts": []}

    def getblob(p):
        return base64.b64decode(api("/git/blobs/" + remote[p])["content"])

    def put(p, data):
        req = {
            "message": "ResearchSpace SDK · " + p,
            "content": base64.b64encode(data).decode(),
        }
        if p in remote:
            req["sha"] = remote[p]
        remote[p] = api("/contents/" + p, req)["content"]["sha"]

    for key in ([only] if only else paths | set(local)):
        p = "records/" + key + ".json"
        a = local.get(key)
        b = json.loads(getblob(p)) if p in remote else None
        if b and b["id"] != key:
            raise ValueError("Unexpected ID")
        if not a and not b:
            continue
        if a and b and a["rev"] == b["rev"]:
            continue
        if a and b and a["rev"] not in b["parents"] and b["rev"] not in a["parents"]:
            stats["conflicts"].append(key)
            continue
        pull = not a or (b and a["rev"] in b["parents"])
        row = b if pull else a
        if row.get("file"):
            digest = row["file"]
            if not re.fullmatch("[0-9a-f]{64}", digest):
                raise ValueError("Invalid PDF")
            file = "pdf/" + digest + ".pdf"
            if pull and not (HOME / file).exists():
                content = getblob(file)
                if hashlib.sha256(content).hexdigest() != digest:
                    raise ValueError("Bad PDF checksum")
                (HOME / file).parent.mkdir(exist_ok=True, parents=True)
                (HOME / file).write_bytes(content)
            if not pull and file not in remote:
                put(file, (HOME / file).read_bytes())
        if pull:
            if a and read(key)["rev"] != a["rev"]:
                raise RuntimeError("Local update in progress")
            write(path(key), b)
            stats["pulled"] += 1
        else:
            put(p, json.dumps(a, ensure_ascii=False).encode())
            stats["pushed"] += 1
    return stats


class Run:
    def __init__(self, project, name, config=None, publish=False, interval=300, **meta):
        config = config or {}
        self.publish = publish
        self.interval = interval
        self.last = 0
        self.row = save(
            dict(
                type="run",
                title=name,
                project=project,
                stage="训练中",
                method=meta.get("method", name),
                config=json.dumps(config, ensure_ascii=False, default=str),
                gpu=gpu(),
                commit=command(["git", "rev-parse", "HEAD"]),
                environment=platform.platform()
                + " / Python "
                + platform.python_version(),
                series=[],
                metrics={},
                **{
                    k: str(meta.get(k, config.get(k, "")))
                    for k in [
                        "dataset",
                        "split",
                        "protocol",
                        "seed",
                        "weights",
                        "baseline",
                    ]
                }
            )
        )
        self.id = self.row["id"]

    def log(self, values):
        values = {str(k): float(v) for k, v in values.items()}
        values.setdefault("epoch", len(self.row["series"]) + 1)
        self.row["series"].append(values)
        self.row["metrics"].update({k: v for k, v in values.items() if k != "epoch"})
        self._save(time.monotonic() - self.last >= self.interval)

    def _save(self, send):
        if send:
            self.row["gpu"] = gpu()
        self.row = save(self.row)
        if self.publish and send:
            self.last = time.monotonic()
            try:
                if sync(self.id)["conflicts"]:
                    raise RuntimeError("Remote edits detected")
            except Exception as exc:
                print("Local log saved; sync pending:", exc, file=sys.stderr)

    def finish(self, conclusion="", failed=False):
        self.row.update(stage="失败" if failed else "已完成", body=conclusion)
        if failed:
            case = save(
                dict(
                    type="failure",
                    title=self.row["title"],
                    links=self.row["title"],
                    project=self.row["project"],
                    commit=self.row["commit"],
                    body=conclusion,
                )
            )
            if self.publish:
                try:
                    sync(case["id"])
                except Exception as exc:
                    print("Failure record pending sync:", exc, file=sys.stderr)
        self._save(True)
        return path(self.id)

    def __enter__(self):
        return self

    def __exit__(self, t, v, tb):
        self.finish(str(v) if t else "", bool(t))


def init(project, name, config=None, **kwargs):
    return Run(project, name, config, **kwargs)


def import_pdf(filename):
    import pymupdf

    f = Path(filename)
    content = f.read_bytes()
    if len(content) > 32 * 1024 * 1024:
        raise ValueError("Maximum PDF size 32 MiB")
    sha = hashlib.sha256(content).hexdigest()
    for x in records("paper"):
        if x.get("file") == sha:
            return x
    with pymupdf.open(stream=content, filetype="pdf") as doc:
        pages = [p.get_text() for p in doc]
        m = doc.metadata
    t = "\n".join(pages[:2])
    doi = re.search(r"10\.\d{4,9}/[-._;()/:A-Z0-9]+", t, re.I)
    folder = HOME / "pdf"
    folder.mkdir(exist_ok=True, parents=True)
    (folder / (sha + ".pdf")).write_bytes(content)
    return save(
        dict(
            type="paper",
            title=m.get("title") or f.stem,
            authors=m.get("author", ""),
            pages=pages,
            file=sha,
            doi=doi[0] if doi else "",
            stage="待读",
        )
    )


if __name__ == "__main__":
    if sys.argv[1:] == ["sync"]:
        print(sync())
    elif sys.argv[1:2] == ["watch"]:
        folder = Path(sys.argv[2])
        seen = {}
        if not folder.is_dir():
            raise ValueError("Specify an existing PDF inbox")
        while True:
            for f in folder.glob("*.pdf"):
                if seen.get(f) == f.stat().st_mtime:
                    continue
                try:
                    print(import_pdf(f)["title"], flush=True)
                    seen[f] = f.stat().st_mtime
                except Exception as exc:
                    print(exc, file=sys.stderr)
            time.sleep(12)
    else:
        print("researchspace.py sync | watch FOLDER")
