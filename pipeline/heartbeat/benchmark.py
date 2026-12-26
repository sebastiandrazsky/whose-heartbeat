"""Measure any method on the births in which the baby's own sensor knows the answer.

    python -m heartbeat.benchmark --inputs DIR     what a method may see: one table per recording, one row per second
    python -m heartbeat.benchmark DIR              measure the answers in DIR, one file per recording, one number per second
    python -m heartbeat.benchmark --births         write benchmark/births.csv again, the list of births and matching files

All three use the 25 design births, on which anyone may try things out. With --test they use the 50 test births.
Those are for the end, once. The higher the number, the surer the method is that the screen was not showing the baby.
The measure is the one of docs/PROTOCOL.md: which share of the wrong seconds is found when a method makes exactly as many
false flags as the simulated alarm.
"""

from __future__ import annotations

import argparse
import csv
import json
from pathlib import Path

import numpy as np

from .dataset import SPLITS, Second, belt_path, electrode_path, load
from .evaluate import RESULTS, ROOT, Scored, coincidence, matched, matched_interval, score_rows
from .reader import HZ, read

FOLDER = ROOT.parent / "benchmark"
TABLE = FOLDER / "births.csv"
COLUMNS = [*(f"{who}{k}" for who in ("belt", "mother") for k in range(1, HZ + 1)), "contractions"]
SETS = {"dev": "design", "test": "test"}


def recordings(role: str) -> list[Second]:
    return [o for o in load((role,)) if o.electrode.any()]


def file_of(folder: Path, name: str) -> Path:
    return folder / f"{Path(name).stem}.csv"


def write_inputs(folder: Path, role: str) -> int:
    """Never the electrode: whoever reads these tables cannot use the answer by accident."""
    folder.mkdir(parents=True, exist_ok=True)
    rows = recordings(role)
    for o in rows:
        table = np.concatenate([o.belt, o.mother, o.toco[:, None]], 1)
        np.savetxt(file_of(folder, o.name), table, "%g", ",", header=",".join(COLUMNS), comments="")
    return len(rows)


def read_answers(folder: Path, o: Second) -> np.ndarray:
    path = file_of(folder, o.name)
    if not path.exists():
        raise SystemExit(f"{path} is missing. Every recording needs an answer.")
    p = np.loadtxt(path, ndmin=1)
    if p.shape != o.truth.shape or not np.isfinite(p).all():
        raise SystemExit(f"{path}: {len(o.truth)} seconds need {len(o.truth)} numbers, one per line. Found: {p.shape[0]}.")
    return p


def answered(o: Second, p: np.ndarray) -> Scored:
    """Someone else's answers in the form in which my own are scored. What only my demo uses stays empty."""
    none = np.zeros(len(p), bool)
    return Scored(o.birth, o.name, o.truth == 1, none, none, p, p, coincidence(o), {t: coincidence(o, t) for t in range(3, 16)}, (o.mother > 0).any(1), none, o.truth >= 0)


def measure(folder: Path, role: str) -> dict:
    rows = [answered(o, read_answers(folder, o)) for o in recordings(role)]
    checked, wrong = (sum(int(f(r).sum()) for r in rows) for f in (lambda r: r.keep, lambda r: r.keep & r.wrong))
    return {
        "births": len({r.birth for r in rows}),
        "minutes_checked": checked / 60,
        "minutes_wrong": wrong / 60,
        "same_false_flags": matched(rows),
        "same_false_flags_interval_95": matched_interval(rows),
    }


def report(m: dict, kept: dict, role: str) -> str:
    per = lambda v: f"{100 * v:.0f}%"
    lines = [f"{m['births']} {SETS[role]} births, {m['minutes_checked']:.0f} minutes checked, the monitor was wrong in {m['minutes_wrong']:.0f} of them.", ""]
    for mine, own in zip(m["same_false_flags"], kept["same_false_flags"], strict=True):
        lines += [
            f"Wrong seconds found, with false flags in {100 * mine['false_flag']:.1f}% of the correct seconds:",
            f"  simulated alarm   {per(mine['alarm_caught'])}",
            f"  Whose Heartbeat?  {per(own['model_caught'])}",
            f"  your method       {per(mine['model_caught'])}",
            "",
        ]
    span, ahead = m["same_false_flags_interval_95"], m["same_false_flags_interval_95"]["births_where_more_was_caught_by"]
    low, high = (100 * v for v in span["difference"])
    lines += [
        f"With as many false flags as the alarm, your lead over it is {low:.0f} to {high:.0f} points when the births are drawn again (95%).",
        f"Your method found more in {ahead['model']} births, the alarm in {ahead['alarm']}, and in {ahead['equal']} they were equal.",
    ]
    if role == "test":
        lines += ["", "Beside a result on the test births belong two facts: what your method had learned from, and how often you ran it on these 50."]
    return "\n".join(lines)


def births() -> list[dict]:
    """One row for every belt file and the electrode file that belongs to it."""
    seconds, out = {o.name: o for role in SETS for o in recordings(role)}, []
    for b in json.loads(SPLITS.read_text())["births"]:
        for name in b["belt"] if b["role"] in SETS else ():
            for electrode, offset in b["electrode"].get(name, []):
                belt, e, o = read(belt_path(name)), read(electrode_path(electrode)), seconds[name]
                start, end = max(0, offset), min(len(belt), len(e) + offset)
                inside = slice(start // HZ, end // HZ)
                out.append(
                    {
                        "birth": b["id"],
                        "set": SETS[b["role"]],
                        "group": b["fold"],
                        "belt_file": name,
                        "electrode_file": electrode,
                        "electrode_starts_at_sample": offset,
                        "contraction_values_compared": end - start,
                        "identical": int((belt.toco[start:end] == e.toco[start - offset : end - offset]).sum()),
                        "seconds_checked": int((o.truth[inside] >= 0).sum()),
                        "seconds_wrong": int((o.truth[inside] == 1).sum()),
                    }
                )
    return out


def write_births(path: Path = TABLE) -> list[dict]:
    rows = births()
    path.parent.mkdir(exist_ok=True)
    with path.open("w", newline="") as f:
        w = csv.DictWriter(f, rows[0], lineterminator="\n")
        w.writeheader()
        w.writerows(rows)
    return rows


def write_own(folder: Path, role: str) -> int:
    """The answers of the frozen networks, as an example of what to hand in. Nothing is trained or chosen here."""
    folder.mkdir(parents=True, exist_ok=True)
    rows = score_rows(role, [0])
    for r in rows:
        np.savetxt(file_of(folder, r.name), r.p, "%.4f")
    return len(rows)


def main() -> None:
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("answers", nargs="?", type=Path, help="folder with one file of answers per recording")
    a.add_argument("--test", action="store_true", help="the 50 test births instead of the 25 design births")
    a.add_argument("--inputs", type=Path, metavar="DIR", help="write what a method may see")
    a.add_argument("--births", action="store_true", help="write the list of births again")
    a.add_argument("--own", type=Path, metavar="DIR", help="write the answers of my own frozen networks")
    args = a.parse_args()
    role = "test" if args.test else "dev"
    if args.births:
        print(f"{len(write_births())} matches in {TABLE}")
    if args.inputs:
        print(f"{write_inputs(args.inputs, role)} recordings in {args.inputs}")
    if args.own:
        print(f"{write_own(args.own, role)} recordings in {args.own}")
    if args.answers:
        print(report(measure(args.answers, role), json.loads((RESULTS / f"{role}.json").read_text()), role))
    elif not (args.births or args.inputs or args.own):
        a.print_help()


if __name__ == "__main__":
    main()
