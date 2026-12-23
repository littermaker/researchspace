"""Local stdio server. No remote execution or cloud writes."""

import json, csv, os, datetime, statistics
from pathlib import Path
import researchspace as rs
from mcp.server.fastmcp import FastMCP
from analysis_tools import inspect

mcp = FastMCP("ResearchSpace")


def audit(name):
    rs.HOME.mkdir(exist_ok=True, parents=True)
    with (rs.HOME / "audit.jsonl").open("a", encoding="utf8") as log:
        log.write(json.dumps({"time": rs.now(), "action": name}) + "\n")


def allowed(path):
    root = (rs.HOME / "inbox").resolve()
    p = (root / path).resolve()
    if not p.is_relative_to(root):
        raise ValueError("Only RS_HOME/inbox is allowed")
    return p


def brief(r):
    return {
        k: v
        for k, v in r.items()
        if k not in ["series", "parents", "history", "pages", "translations", "body"]
    }


def search(kind, key):
    return [
        brief(r)
        for r in rs.records(kind)
        if key.lower() in json.dumps(r, ensure_ascii=False).lower()
    ][:100]


def create(kind, title, body, project, **kwargs):
    audit("create_" + kind)
    return rs.save(dict(type=kind, title=title, body=body, project=project, **kwargs))


@mcp.tool()
def search_papers(query: str = "") -> list:
    return search("paper", query)


@mcp.tool()
def import_paper(filename: str) -> dict:
    """Import one PDF from the local inbox."""
    p = allowed(filename)
    if p.suffix.lower() != ".pdf":
        raise ValueError("PDF required")
    audit("import_paper")
    return brief(rs.import_pdf(p))


@mcp.tool()
def read_paper(id: str, page: int = 1) -> dict:
    r = rs.read(id)
    if r["type"] != "paper" or page < 1:
        raise ValueError("Invalid paper or page")
    return dict(
        title=r["title"],
        page=page,
        body=r.get("body"),
        text=(r.get("pages") or [r.get("abstract", "")])[page - 1],
    )


@mcp.tool()
def annotate_paper(id: str, page: int, text: str) -> dict:
    read_paper(id, page)
    r = rs.read(id)
    r["body"] = r.get("body", "") + f"\n[p.{page}] " + text
    audit("annotate_paper")
    return brief(rs.save(r))


@mcp.tool()
def compare_papers(ids: list[str]) -> list:
    return [brief(r) for r in rs.records("paper") if r["id"] in ids]


@mcp.tool()
def search_notes(query: str = "") -> list:
    return [
        {**brief(r), "body": r.get("body", "")}
        for r in rs.records()
        if r["type"] in ["note", "idea", "failure"] and query.lower() in str(r).lower()
    ][:60]


@mcp.tool()
def create_idea(title: str, body: str, project: str = "") -> dict:
    return create("idea", title, body, project, stage="灵感")


@mcp.tool()
def create_task(title: str, date: str, project: str = "", body: str = "") -> dict:
    datetime.date.fromisoformat(date)
    return create("task", title, body, project, date=date, done=False)


@mcp.tool()
def list_experiments(project: str = "") -> list:
    return [
        brief(r)
        for r in rs.records("run")
        if not project or r.get("project") == project
    ]


@mcp.tool()
def compare_experiments(
    ids: list[str], metric: str = "IDF1", lower: bool = False
) -> list:
    rows = [r for r in list_experiments() if r["id"] in ids and metric in r["metrics"]]
    if not rows or any(
        len({r.get(k) for r in rows}) != 1 or not rows[0].get(k)
        for k in ("dataset", "split", "protocol")
    ):
        raise ValueError("Missing or unequal evaluation conditions")
    return sorted(rows, key=lambda r: r["metrics"][metric], reverse=not lower)


@mcp.tool()
def get_best_model(project: str, metric: str = "IDF1", lower: bool = False) -> dict:
    return compare_experiments(
        [x["id"] for x in list_experiments(project) if x.get("stage") == "已完成"],
        metric,
        lower,
    )[0]


@mcp.tool()
def get_training_logs(id: str, last: int = 100) -> list:
    return rs.read(id).get("series", [])[-min(10000, max(1, last)) :]


@mcp.tool()
def analyze_metrics(id: str, metric: str = "IDF1") -> dict:
    a = [x[metric] for x in get_training_logs(id, 10000) if metric in x]
    return dict(
        count=len(a), mean=statistics.mean(a), min=min(a), max=max(a), last=a[-1]
    )


def export_path(ext):
    audit("export_" + ext)
    out = rs.HOME / "exports" / (rs.ident() + "." + ext)
    out.parent.mkdir(exist_ok=True, parents=True)
    return out


@mcp.tool()
def create_chart(ids: list[str], metric: str = "IDF1") -> str:
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    fig, ax = plt.subplots()
    for key in ids:
        r = rs.read(key)
        rows = [p for p in r.get("series", []) if metric in p]
        ax.plot([p["epoch"] for p in rows], [p[metric] for p in rows], label=r["title"])
    ax.set(xlabel="Epoch", ylabel=metric)
    ax.legend()
    p = export_path("svg")
    fig.savefig(p)
    plt.close(fig)
    return str(p)


@mcp.tool()
def export_table(ids: list[str]) -> str:
    rows = [rs.read(i) for i in ids]
    p = export_path("csv")
    keys = sorted({k for r in rows for k in r.get("metrics", {})})

    def safe(s):
        return (
            "'" + s if isinstance(s, str) and s.startswith(("=", "+", "-", "@")) else s
        )

    with p.open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f)
        w.writerow(["Method", *map(safe, keys)])
        for r in rows:
            w.writerow(
                [safe(r["title"]), *[safe(r.get("metrics", {}).get(k)) for k in keys]]
            )
    return str(p)


@mcp.tool()
def inspect_dataset(folder: str) -> dict:
    """Inspect images below RS_HOME/inbox."""
    result = inspect(allowed(folder))
    result.pop("manifest")
    return result


@mcp.tool()
def get_gpu_status() -> str:
    return rs.gpu() or "No local NVIDIA data"


@mcp.tool()
def create_report(days: int = 7) -> str:
    start = datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(days=days)
    return "\n".join(
        r["type"] + " · " + r["title"] + " " + str(r.get("metrics", ""))
        for r in rs.records()
        if datetime.datetime.fromisoformat(r["updated"]) >= start
    )


@mcp.tool()
def get_project_context(project: str) -> list:
    return [brief(r) for r in rs.records() if project in (r.get("project"), r["title"])]


if __name__ == "__main__":
    mcp.run(transport="stdio")
