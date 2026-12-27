"""Build the demo data in web/public/data from the locked test births.

The archive follows a rule, see archive(). The five cases are picked by hand in cases.json, and the page says so.
"""

from __future__ import annotations

import argparse
import filecmp
import json
import tempfile
from pathlib import Path

import numpy as np
import scipy.io

from .dataset import FS, SPLITS, Second, aligned_electrode, belt_path, electrode_path, load
from .export import SHIPPED, WEB, pack
from .reader import HZ, runs
from .train import saved

ROOT = Path(__file__).resolve().parents[1]
OUT = WEB / "public" / "data"
SHORTEST = 20
MATCH = "DopMHRTrain0157.fhrm"  # the birth of the first page. Its electrode file ships as it was published, so that a visitor can find its place


def has_both(o: Second) -> tuple[bool, bool]:
    """Whether the recording has a mix-up and a correct stretch of at least SHORTEST seconds, away from its ends."""
    long = lambda value: any(b - a >= SHORTEST and a >= 120 and b + 20 < len(o.toco) for a, b in runs(o.truth == value))
    return long(1), long(0)


def archive(rows: list[Second]) -> set[str]:
    """The births in the demo follow a rule, not a choice: every locked birth in which the monitor was both wrong and right for a while."""
    births: dict[str, list] = {}
    for o in rows:
        births.setdefault(o.birth, []).append((o.name.removesuffix(".fhrm"), *has_both(o)))
    return {name for group in births.values() if any(w for _, w, _ in group) and any(r for _, _, r in group) for name, w, r in group if w or r}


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


def lost_file(out: Path, births: dict) -> dict:
    """The public electrode file of the first birth, not merged with anything, and how many files there were to compare."""
    [(name, position)] = next(b["electrode"][MATCH] for b in births.values() if MATCH in b["electrode"])
    raw = electrode_path(name).read_bytes()
    (out / "match").mkdir(exist_ok=True)
    (out / "match" / name).write_bytes(bytes(4) + raw[4:])  # without the time field, like the others
    count = lambda kind: sum(len(list((ROOT / "data").rglob(f"{kind}{part}*.fhrm"))) for part in ("Train", "Val"))
    return {"clip": MATCH.removesuffix(".fhrm"), "file": name, "position": position, "belts": count("DopMHR"), "electrodes": count("Scalp"), "births": sum(b["role"] in ("dev", "test") for b in births.values())}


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


def second_stage(mat: Path) -> dict[str, float]:
    """The second in which the second stage of labour begins, for each recording that names one.

    The dataset keeps it as a 1-based sample at 4 Hz: FHRMA.m turns minutes into minutes * 240 + 1 and marks everything from there on.
    Who set it, and whether it means full dilation or the first push, the dataset does not say. A recording without a value has none here.
    """
    out = {}
    for d in np.atleast_1d(scipy.io.loadmat(mat, squeeze_me=True)["DB"]):
        a = np.asarray(d["Stage2_Start"])
        if a.size == 1 and a.dtype.kind in "iuf":
            out[str(d["filename"])] = (float(a) - 1) / HZ
    return out


def build(out: Path) -> str:
    births = {b["id"]: b for b in json.loads(SPLITS.read_text())["births"]}
    rows = [o for o in load(("test",)) if o.electrode.any()]
    picks = json.loads((ROOT / "cases.json").read_text())
    wanted = archive(rows)
    if missing := {c["clip"] for c in picks["cases"]} - wanted:
        raise SystemExit(f"cases.json names recordings that are not in the archive: {sorted(missing)}")
    clips = out / "clips"
    clips.mkdir(parents=True, exist_ok=True)
    for old in clips.glob("*.fhrm"):
        old.unlink()
    entries = []
    stage = second_stage(FS / "expertAnnotations.mat")
    for o in rows:
        clip = o.name.removesuffix(".fhrm")
        if clip not in wanted:
            continue
        links = births[o.birth]["electrode"][o.name]
        (clips / o.name).write_bytes(merged_file(o, links))
        entries.append({"id": clip, "file": o.name, "model": o.fold, "birth": o.birth, "source": {"belt": o.name, "electrode": ", ".join(e[0] for e in links)}, "seconds": len(o.belt.ravel()) // HZ, "secondStage": stage.get(o.name)})
    policy = json.loads((ROOT / "policy.json").read_text())
    (out / "library.json").write_text(json.dumps({"policy": policy, "births": len(births), "chosen": picks["chosen"], "cases": picks["cases"], "match": lost_file(out, births), "clips": entries}, indent=1, ensure_ascii=False))
    manifest, weights = pack([saved(name)[0] for name in SHIPPED])
    (out / "model.json").write_text(json.dumps(manifest))
    (out / "model.bin").write_bytes(weights)
    for name in ("test", "opponents", "experiments", "published_network", "counts", "ordinary", "dev_short_memory", "ordinary_test", "opponents_test", "sensors", "slow_hearts"):
        (out / f"{name}.json").write_bytes((ROOT.parent / "results" / f"{name}.json").read_bytes())
    hours = sum(e["seconds"] for e in entries) / 3600
    return f"{len(entries)} recordings, {hours:.1f} hours, {len(picks['cases'])} cases, {len(weights) // 1024} KB of weights"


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
