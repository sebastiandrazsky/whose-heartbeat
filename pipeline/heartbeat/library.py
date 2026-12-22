"""Build the demo data in web/public/data from the locked test births.

The random game uses a rule, not a choice: from every test birth, up to three mix-ups that last at
least 20 s and as many stretches where the screen was right, drawn with a fixed seed. The short guided
tour and the replay list are picked by hand in tour.json and the page says so.
"""

from __future__ import annotations

import argparse
import filecmp
import json
import tempfile
from pathlib import Path

import numpy as np

from .dataset import SPLITS, Second, aligned_electrode, belt_path, load
from .export import WEB, pack
from .reader import HZ, runs
from .train import saved

ROOT = Path(__file__).resolve().parents[1]
OUT = WEB / "public" / "data"
FOLDS = 5
STRETCH = 40  # longest stretch asked about, in seconds
SHORTEST = 20
PER_BIRTH = 3
HISTORY = 120  # a moment needs some strip before it


def stretches(o: Second, value: int) -> list[tuple[int, int]]:
    out = []
    for a, b in runs(o.truth == value):
        if b - a >= SHORTEST and a >= HISTORY and b + 20 < len(o.toco):
            out.append((int(a), int(min(b, a + STRETCH))))
    return out


def pool(rows: list[Second]) -> list[dict]:
    rng = np.random.default_rng(2026)
    out = []
    for birth in sorted({o.birth for o in rows}):
        mine = [o for o in rows if o.birth == birth]
        wrong = [(o.name, *s) for o in mine for s in stretches(o, 1)]
        right = [(o.name, *s) for o in mine for s in stretches(o, 0)]
        n = min(PER_BIRTH, len(wrong), len(right))
        for kind, options in ((True, wrong), (False, right)):
            for i in rng.permutation(len(options))[:n]:
                name, a, b = options[i]
                out.append({"clip": name.removesuffix(".fhrm"), "from": a, "to": b, "wrong": kind})
    return out


def merged_file(o: Second, links: list) -> bytes:
    """The public belt file with the matching public electrode curve written into its empty electrode field."""
    raw = bytearray(belt_path(o.name).read_bytes())
    n = (len(raw) - 4) // 8
    raw = raw[: 4 + n * 8]
    raw[:4] = bytes(4)  # the time field, empty in the public files as well
    body = np.frombuffer(raw, np.uint8, offset=4).reshape(n, 8).copy()
    electrode = (aligned_electrode(n, links) * 4).round().astype("<u2")
    body[:, 2:4] = electrode.view(np.uint8).reshape(n, 2)
    return bytes(raw[:4]) + body.tobytes()


def excerpt(seconds: int = 1500) -> str:
    """For the tests of the web app: a piece of a real design birth with right and wrong seconds and a silent mother's sensor."""
    births = {b["id"]: b for b in json.loads(SPLITS.read_text())["births"]}
    best: tuple = (0,)
    for o in load(("dev",)):
        for a in range(0, len(o.toco) - seconds, 60):
            w, silent = o.truth[a : a + seconds], (o.mother[a : a + seconds] <= 0).all(1)
            score = min(int((w == 1).sum()), int((w == 0).sum()), int(silent.sum()))
            if score > best[0]:
                best = (score, a, o)
    _, a, o = best
    raw = merged_file(o, births[o.birth]["electrode"][o.name])
    out = WEB / "test" / "fixtures" / "design-birth.fhrm"
    out.write_bytes(raw[:4] + raw[4 + a * HZ * 8 : 4 + (a + seconds) * HZ * 8])
    return f"{out.name}: birth {o.birth}, seconds {a} to {a + seconds} of {o.name}, at least {best[0]} right, wrong and silent seconds each"


def build(out: Path) -> str:
    births = {b["id"]: b for b in json.loads(SPLITS.read_text())["births"]}
    rows = [o for o in load(("test",)) if o.electrode.any()]
    moments, picks = pool(rows), json.loads((ROOT / "tour.json").read_text())
    truth = {o.name.removesuffix(".fhrm"): o.truth for o in rows}
    for m in picks["tour"]:
        if m["clip"] in truth and not (truth[m["clip"]][m["from"] : m["to"]] == int(m["wrong"])).all():
            raise SystemExit(f"tour.json: the electrode does not confirm {m}")
    wanted = {m["clip"] for m in [*moments, *picks["tour"]]} | {w["clip"] for w in picks["ward"]} | {picks["sample"]}
    clips = out / "clips"
    clips.mkdir(parents=True, exist_ok=True)
    for old in clips.glob("*.fhrm"):
        old.unlink()
    entries = []
    for o in rows:
        clip = o.name.removesuffix(".fhrm")
        if clip not in wanted:
            continue
        links = births[o.birth]["electrode"][o.name]
        (clips / o.name).write_bytes(merged_file(o, links))
        entries.append({"id": clip, "file": o.name, "model": o.fold, "birth": o.birth, "source": {"belt": o.name, "electrode": ", ".join(e[0] for e in links)}, "seconds": len(o.belt.ravel()) // HZ})
    missing = wanted - {e["id"] for e in entries}
    if missing:
        raise SystemExit(f"tour.json names recordings that are not locked test births: {sorted(missing)}")
    policy = json.loads((ROOT / "policy.json").read_text())
    (out / "library.json").write_text(json.dumps({"policy": policy, "clips": entries, "tour": picks["tour"], "ward": picks["ward"], "sample": picks["sample"], "births": len(births), "pool": moments}, indent=1))
    manifest, weights = pack([*(saved(f"test{f}s0")[0] for f in range(FOLDS)), saved("alls0")[0]])
    (out / "model.json").write_text(json.dumps(manifest))
    (out / "model.bin").write_bytes(weights)
    (out / "results.json").write_bytes((ROOT.parent / "results" / "test.json").read_bytes())
    return f"{len(entries)} recordings, {len(moments)} random moments ({sum(m['wrong'] for m in moments)} mix-ups), {len(weights) // 1024} KB of weights"


def main() -> None:
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("--check", action="store_true", help="build it again elsewhere and compare every byte with what the demo ships")
    a.add_argument("--excerpt", action="store_true", help="write the piece of a design birth that the web tests use")
    args = a.parse_args()
    if args.excerpt:
        print(excerpt())
        return
    if not args.check:
        print(build(OUT))
        return
    with tempfile.TemporaryDirectory() as folder:
        fresh = Path(folder)
        note = build(fresh)
        names = lambda base: sorted(str(f.relative_to(base)) for f in base.rglob("*") if f.is_file())
        if names(fresh) != names(OUT):
            raise SystemExit("The demo ships other files than the builder makes.")
        _, differ, failed = filecmp.cmpfiles(fresh, OUT, names(fresh), shallow=False)
        if differ or failed:
            raise SystemExit(f"The demo differs from the tested networks and recordings: {differ + failed}")
        print(f"identical to a fresh build: {note}")


if __name__ == "__main__":
    main()
