"""Offline dataset checks and frame-level MOT diagnostics."""

import json, hashlib, collections, random, math, re, statistics, sys
from pathlib import Path


def inspect(folder, seed=42):
    """Group by sequence directory. Identical copies share the same split."""
    root = Path(folder).resolve()
    if not root.is_dir():
        raise ValueError("Folder missing")
    files = []
    hashes = collections.defaultdict(list)
    groups = {}

    def find(x):
        while groups[x] != x:
            x = groups[x]
        return x

    for p in sorted(root.rglob("*")):
        if (
            p.suffix.lower() not in [".jpg", ".jpeg", ".png", ".bmp", ".webp"]
            or p.is_symlink()
        ):
            continue
        rel = p.relative_to(root)
        seq = str(rel.parent)
        groups.setdefault(seq, seq)
        with p.open("rb") as f:
            h = hashlib.file_digest(f, "sha256").hexdigest()
        if hashes[h]:
            groups[find(seq)] = find(hashes[h][0]["sequence"])
        item = {
            "file": str(rel),
            "sequence": seq,
            "sha256": h,
            "original_split": next(
                (s for s in rel.parts if s in ["train", "test", "val", "valid"]), ""
            ),
        }
        hashes[h].append(item)
        files.append(item)
    seqs = sorted(set(map(find, groups)))
    random.Random(seed).shuffle(seqs)
    splits = {
        s: (
            "test"
            if i < round(len(seqs) * 0.1)
            else "val" if i < round(len(seqs) * 0.3) else "train"
        )
        for i, s in enumerate(seqs)
    }
    for row in files:
        row["suggested_split"] = splits[find(row["sequence"])]
    return {
        "images": len(files),
        "sequences": len(groups),
        "duplicates": sum(len(g) - 1 for g in hashes.values()),
        "leakage": [
            [r["file"] for r in g]
            for g in hashes.values()
            if len({r["original_split"] for r in g if r["original_split"]}) > 1
        ],
        "counts": dict(collections.Counter(x["suggested_split"] for x in files)),
        "manifest": files,
    }


def mot(file):
    rows = collections.defaultdict(list)
    for line in Path(file).read_text(encoding="utf-8-sig").splitlines():
        if not line.strip():
            continue
        row = list(map(float, re.split(r"[\s,]+", line.strip())))
        frame, track, x, y, w, h = row[:6]
        rows[int(frame)].append((int(track), x, y, w, h))
    return rows


def iou(a, b):
    _, x, y, w, h = a
    _, u, v, s, t = b
    inter = max(0, min(x + w, u + s) - max(x, u)) * max(
        0, min(y + h, v + t) - max(y, v)
    )
    return inter / max(1e-9, w * h + s * t - inter)


def diagnose(gt, pred, threshold=0.5):
    """Greedy IoU for investigation only. Do not report as TrackEval scores."""
    a, b = mot(gt), mot(pred)
    last = {}
    result = []
    for frame in sorted(set(a) | set(b)):
        pairs = sorted(
            [
                (iou(x, y), i, j)
                for i, x in enumerate(a[frame])
                for j, y in enumerate(b[frame])
            ],
            reverse=True,
        )
        left = set(range(len(a[frame])))
        right = set(range(len(b[frame])))
        row = {"frame": frame, "IDSW": [], "overlap": []}
        for score, i, j in pairs:
            if score < threshold:
                break
            if i not in left or j not in right:
                continue
            left.remove(i)
            right.remove(j)
            x, y = a[frame][i][0], b[frame][j][0]
            if last.get(x, y) != y:
                row["IDSW"].append([x, last[x], y])
            last[x] = y
        row["FP"] = [b[frame][j] for j in right]
        row["FN"] = [a[frame][i] for i in left]
        row["overlap"] = [
            [x[0], y[0]]
            for i, x in enumerate(a[frame])
            for y in a[frame][:i]
            if iou(x, y) > 0.3
        ]
        if any(row[k] for k in ("FP", "FN", "IDSW", "overlap")):
            result.append(row)
    return result


def trajectory(gt, pred):
    a, b = mot(gt), mot(pred)
    errors = collections.defaultdict(list)
    for f in sorted(a):
        ref = {i: (x + w / 2, y + h / 2) for i, x, y, w, h in a[f]}
        for i, x, y, w, h in b[f]:
            if i in ref:
                errors[i].append((f, math.dist(ref[i], (x + w / 2, y + h / 2))))
    if not errors:
        raise ValueError("No shared frame and target IDs")
    return {
        "ADE": statistics.mean(v for rows in errors.values() for _, v in rows),
        "FDE": statistics.mean(rows[-1][1] for rows in errors.values()),
        "pixel_errors": dict(errors),
    }


if __name__ == "__main__":
    result = {"inspect": inspect, "diagnose": diagnose, "trajectory": trajectory}[
        sys.argv[1]
    ](*sys.argv[2:])
    print(json.dumps(result, ensure_ascii=False, indent=2))
