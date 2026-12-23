"""Counts from the recorded numbers alone. No network is loaded.

1. In how many wrong seconds was the screen within 10 beats of the mother's pulse? Only there can comparing two numbers help.
2. When the simulated alarm rang although the screen was right: were both hearts beating almost equally fast? Then nobody can say whose number it was.
3. Do screen and mother fit best at the same moment, or if her numbers came 5 or 12 seconds later? Counted on the design births only.
4. The reminder and the alarm's five-minute record, as they were scored and as their descriptions sound. Counted on the design births only.

    python -m heartbeat.counts             writes results/counts.json
    python -m heartbeat.counts --design    counts the design births again and keeps the stored counts of the locked ones
"""

from __future__ import annotations

import json
import sys

import numpy as np

from .dataset import RIGHT_BPM, Second, load
from .evaluate import ALARM_BPM, RESULTS, coincidence, mother_age, rate
from .experiments import BLOCK, ENOUGH, LONG
from .model import DELAY

SILENT = 60  # seconds without her number until the reminder comes up


def alike(o: Second) -> np.ndarray:
    """Both hearts beat almost equally fast. Then a right number does not say whose it was."""
    return (((o.electrode > 0) & (o.mother > 0)) & (np.abs(o.electrode - o.mother) < RIGHT_BPM)).sum(1) >= 2


def count(role: str) -> dict:
    wrong, right, near, alarm, same = [], [], [], [], []
    for o in load((role,)):
        seen = (o.belt > 0).any(1)
        wrong.append((o.truth == 1) & seen)
        right.append((o.truth == 0) & seen)
        near.append((((o.belt > 0) & (o.mother > 0)) & (np.abs(o.belt - o.mother) <= 10)).sum(1) >= 2)
        alarm.append(coincidence(o))
        same.append(alike(o))
    w, r, n, a, s = map(np.concatenate, (wrong, right, near, alarm, same))
    return {
        "wrong_seconds": int(w.sum()),
        "wrong_seconds_near_the_mother": float((w & n).sum() / w.sum()),
        "false_alarm_seconds": int((r & a).sum()),
        "false_alarms_with_both_hearts_alike": float((r & a & s).sum() / (r & a).sum()),
    }


def later(seconds: int) -> float:
    """Share of the wrong quarter seconds with the screen within 5 beats of the number her sensor gave some seconds later."""
    near = both = 0
    for o in load(("dev",)):
        mother = np.vstack([o.mother[seconds:], np.zeros((seconds, o.mother.shape[1]))])
        ok = (o.belt > 0) & (mother > 0) & (o.truth == 1)[:, None]
        near, both = near + int(((np.abs(o.belt - mother) <= ALARM_BPM) & ok).sum()), both + int(ok.sum())
    return near / both


def reminder(look_ahead: int) -> dict:
    """What the alarm with the reminder lets pass, and how often the reminder comes up beside a right number. With a look-ahead it is switched off that many seconds before her sensor returns."""
    misleading = passed = right = reminded = 0
    for o in load(("dev",)):
        rings, silent = coincidence(o).astype(bool), mother_age(o, look_ahead) > SILENT
        baby = rate(o.electrode)
        worst = (o.truth == 1) & (rate(o.belt) >= 110) & (baby > 0) & (baby < 100)
        misleading, passed = misleading + int(worst.sum()), passed + int((worst & ~rings & ~silent).sum())
        right, reminded = right + int((o.truth == 0).sum()), reminded + int(((o.truth == 0) & ~rings & silent).sum())
    return {"misleading_seconds": misleading, "passed": passed / misleading, "right_seconds": right, "reminded_beside_a_right_number": reminded / right}


def cleared(both_numbers: bool) -> dict:
    """Blocks of the alarm's five-minute record without a mark. A second is clear if both sensors gave a number in it, or else until her sensor has been silent for a minute."""
    out = {"blocks": 0, "with_a_mixup": 0}
    for o in load(("dev",)):
        rings, on = coincidence(o).astype(bool), (o.belt > 0).any(1)
        clear = on & ~rings & ((o.mother > 0).any(1) if both_numbers else mother_age(o) <= SILENT)
        for a in range(0, len(on) - BLOCK + 1, BLOCK):
            w = slice(a, a + BLOCK)
            if (o.truth[w] >= 0).sum() >= ENOUGH and rings[w].sum() < LONG and clear[w].sum() >= ENOUGH:
                out["blocks"] += 1
                out["with_a_mixup"] += int((o.truth[w] == 1).sum() >= LONG)
    return out


def main() -> None:
    kept = json.loads((RESULTS / "counts.json").read_text())["locked births"] if "--design" in sys.argv else count("test")
    out = {"what": "Counted on 23 December 2026 from the recorded numbers, after the locked test. No network was run.", "design births": count("dev"), "locked births": kept, "design births, screen within 5 beats of the mother": {f"{s} seconds later": later(s) for s in (0, 5, 12)},
           "design births, alarm with reminder": {"as scored": reminder(DELAY), "on until her sensor returns": reminder(0)},
           "design births, blocks the alarm clears": {"as scored": cleared(True), "until her sensor was silent for a minute": cleared(False)}}  # fmt: skip
    (RESULTS / "counts.json").write_text(json.dumps(out, indent=1) + "\n")
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
