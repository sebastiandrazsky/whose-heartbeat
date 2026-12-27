"""What the AI answers while a baby's heart really is slow and the screen says so. Counted after the locked test.

The scoring stored how many of these seconds were flagged. It did not store how many got "can't tell". On the page both lead to the same
question, "Low number. Whose is it?", so a text that names one share has to name the other.

    python -m heartbeat.slow        writes results/slow_hearts.json

The frozen networks read the births again with the settings of the site. Nothing is trained, set or changed. The flagged share has to be the stored one.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone

from .evaluate import METHODS, POLICY, RESULTS, plain, revision, score_rows, verdicts


def answers(rows: list, policy: dict) -> dict:
    """Of the checked seconds with a slow heart and a low number on the screen: flagged, "can't tell" and passed, for the AI with the settings of the site and for the alarm."""
    out: dict = {"seconds": sum(int((r.keep & r.slow).sum()) for r in rows)}
    for method in METHODS:
        t = {"flagged_seconds": 0, "cannot_tell_seconds": 0, "passed_seconds": 0}
        for r in rows:
            flag, doubt = verdicts(r, policy)[method]
            for k, v in zip(t, (flag, doubt, ~flag & ~doubt), strict=True):
                t[k] += int((r.keep & r.slow & v).sum())
        out[method] = t | {k.removesuffix("_seconds"): n / out["seconds"] for k, n in t.items()}
    return out


def main() -> None:
    now, made, policy = datetime.now(timezone.utc).isoformat(timespec="seconds"), revision(), json.loads(POLICY.read_text())
    out = {
        "what": "Counted after the locked test, outside the plan: the answers in the seconds in which the baby's heart was under 110 and the screen said so. The same frozen networks and thresholds, nothing set or changed.",
        "counted_at": now,
        "revision": made,
        "design births": answers(score_rows("dev", [0]), policy),
        "locked births": answers(score_rows("test", [0]), policy),
    }
    (RESULTS / "slow_hearts.json").write_text(json.dumps(plain(out), indent=1) + "\n")
    with (RESULTS / "scoring_log.txt").open("a") as f:
        f.write(f"{now} dev and test answers to slow hearts (outside the plan, same networks and thresholds, model unchanged) revision {made}\n")
    print(json.dumps(plain(out), indent=1))


if __name__ == "__main__":
    main()
