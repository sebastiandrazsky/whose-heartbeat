"""Two counts from the recorded numbers alone. No network is loaded.

1. In how many wrong seconds was the screen within 10 beats of the mother's pulse? Only there can comparing two numbers help.
2. When the simulated alarm rang although the screen was right: were both hearts beating almost equally fast? Then nobody can say whose number it was.

    python -m heartbeat.counts        writes results/counts.json
"""

from __future__ import annotations

import json

import numpy as np

from .dataset import RIGHT_BPM, load
from .evaluate import RESULTS, coincidence


def count(role: str) -> dict:
    wrong, right, near, alarm, same = [], [], [], [], []
    for o in load((role,)):
        seen = (o.belt > 0).any(1)
        wrong.append((o.truth == 1) & seen)
        right.append((o.truth == 0) & seen)
        near.append((((o.belt > 0) & (o.mother > 0)) & (np.abs(o.belt - o.mother) <= 10)).sum(1) >= 2)
        alarm.append(coincidence(o))
        same.append((((o.electrode > 0) & (o.mother > 0)) & (np.abs(o.electrode - o.mother) < RIGHT_BPM)).sum(1) >= 2)
    w, r, n, a, s = map(np.concatenate, (wrong, right, near, alarm, same))
    return {
        "wrong_seconds": int(w.sum()),
        "wrong_seconds_near_the_mother": float((w & n).sum() / w.sum()),
        "false_alarm_seconds": int((r & a).sum()),
        "false_alarms_with_both_hearts_alike": float((r & a & s).sum() / (r & a).sum()),
    }


def main() -> None:
    out = {"what": "Counted on 23 December 2026 from the recorded numbers, after the locked test. No network was run.", "design births": count("dev"), "locked births": count("test")}
    (RESULTS / "counts.json").write_text(json.dumps(out, indent=1) + "\n")
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
