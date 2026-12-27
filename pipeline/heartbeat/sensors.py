"""What the network goes by: one input is taken away for the whole birth, on the 25 design births. Counted after the locked test.

The page "Take a sensor away" does this with one half minute, which was chosen. Here the same question is asked of all the design births.
An input is taken away as on the page: its curve is silent (zero) from the first second to the last. Each network gets its own threshold
for every line, set so that it raises the simulated alarm's share of false flags.

    python -m heartbeat.sensors        writes results/sensors.json

No locked birth is opened, and nothing is trained, set or changed.
"""

from __future__ import annotations

import json
from dataclasses import replace
from datetime import datetime, timezone

import numpy as np

from .dataset import load
from .evaluate import RESULTS, coincidence, plain, revision
from .train import fingerprint, predict, saved

silent, level = (lambda o: np.zeros_like(o.toco)), (lambda o: np.full_like(o.toco, o.toco.mean()))
#: her pulse is there, and what replaces the contractions
INPUTS = {
    "everything": (True, None),
    "without mother": (False, None),
    "without toco": (True, silent),
    "without both": (False, silent),
    "toco held at the mean of each birth": (True, level),
}
ROUNDS = 1000


def found(p: np.ndarray, alarm: np.ndarray, wrong: np.ndarray) -> tuple[float, float]:
    """The share of the wrong seconds above the threshold that flags as many right ones as the alarm does, and that share."""
    flag = p > np.quantile(p[~wrong], 1 - alarm[~wrong].mean())
    return float(flag[wrong].mean()), float(flag[~wrong].mean())


def design() -> dict:
    rows = load(("dev",))
    nets = {f: saved(f"dev{f}s0") for f in sorted({o.fold for o in rows})}
    for o in rows:
        run = nets[o.fold][1]
        if o.birth not in run["births_held"] or run.get("fingerprint", fingerprint()) != fingerprint():
            raise SystemExit(f"{o.name}: its network was trained on this birth or with other code. Refusing to score.")
    join = lambda f: np.concatenate([f(o)[o.truth >= 0] for o in rows])
    wrong, alarm = join(lambda o: o.truth == 1), join(coincidence).astype(bool)
    births = sorted({o.birth for o in rows})
    birth = np.concatenate([np.full(int((o.truth >= 0).sum()), births.index(o.birth)) for o in rows])
    p = {n: join(lambda o: predict(nets[o.fold][0], replace(o, toco=toco(o)) if toco else o, hers)) for n, (hers, toco) in INPUTS.items()}
    where, rng, gap = [np.flatnonzero(birth == i) for i in range(len(births))], np.random.default_rng(1), {n: [] for n in INPUTS}
    for _ in range(ROUNDS):
        k = np.concatenate([where[i] for i in rng.integers(0, len(births), len(births))])
        full = found(p["everything"][k], alarm[k], wrong[k])[0]
        for n in INPUTS:
            gap[n].append(found(p[n][k], alarm[k], wrong[k])[0] - full)
    out = {"births": len(births), "wrong_seconds": int(wrong.sum()), "alarm": {"found": float(alarm[wrong].mean()), "false_flag": float(alarm[~wrong].mean())}}
    for n in INPUTS:
        share, false = found(p[n], alarm, wrong)
        out[n] = {"found": share, "false_flag": false}
        if n != "everything":
            out[n]["minus_everything_95"] = [float(x) for x in np.percentile(gap[n], [2.5, 97.5])]
    return out


def main() -> None:
    now, made = datetime.now(timezone.utc).isoformat(timespec="seconds"), revision()
    out = {
        "what": "Counted after the locked test, on the 25 design births only, with the frozen networks: the share of the wrong seconds the network finds when one input is silent for the whole birth. Every line raises the simulated alarm's share of false flags. minus_everything_95: where the difference to everything lands in 95 of 100 draws of the births.",
        "counted_at": now,
        "revision": made,
        "design births": design(),
    }
    (RESULTS / "sensors.json").write_text(json.dumps(plain(out), indent=1) + "\n")
    with (RESULTS / "scoring_log.txt").open("a") as f:
        f.write(f"{now} dev one input taken away (outside the plan, same networks, model unchanged) revision {made}\n")
    print(json.dumps(plain(out), indent=1))


if __name__ == "__main__":
    main()
