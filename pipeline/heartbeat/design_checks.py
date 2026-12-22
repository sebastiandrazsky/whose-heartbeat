"""Side numbers quoted in the texts, all from the 25 design births. No locked birth is read here.

- the same network trained from three random starts, and the average of the three
- how often the hospital experts and the electrode disagree

Writes results/design_checks.json and one log line per scoring.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone

import numpy as np

from .dataset import load
from .evaluate import RESULTS, matched, plain, revision, score_rows


def main() -> None:
    out: dict = {"role": "dev", "revision": revision(), "scored_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "random_starts": {}}
    lines = []
    for seeds in ("0", "1", "2", "0,1,2"):
        rows = score_rows("dev", [int(s) for s in seeds.split(",")])
        same, at5 = matched(rows)[:2]
        out["random_starts"][seeds] = {"false_flag": same["false_flag"], "model_caught": same["model_caught"], "alarm_caught": same["alarm_caught"], "slow_baby_flagged_at_5_percent": at5["slow_baby_flagged"]}
        lines.append(f"{out['scored_at']} dev design checks seeds {seeds} revision {out['revision']}\n")
        print(seeds, out["random_starts"][seeds], flush=True)
    both = [(o.truth[k], o.expert[k]) for o in load(("dev",)) for k in [(o.truth >= 0) & (o.expert >= 0)]]
    truth, expert = (np.concatenate(x) for x in zip(*both, strict=True))
    out["experts_against_electrode"] = {
        "wrong_seconds": int((truth == 1).sum()), "experts_called_it_right": float((expert[truth == 1] == 0).mean()),
        "right_seconds": int((truth == 0).sum()), "experts_called_it_wrong": float((expert[truth == 0] == 1).mean()),
    }
    print(out["experts_against_electrode"])
    (RESULTS / "design_checks.json").write_text(json.dumps(plain(out), indent=1) + "\n")
    with (RESULTS / "scoring_log.txt").open("a") as f:
        f.writelines(lines)


if __name__ == "__main__":
    main()
