"""Two stronger opponents for the model: a patient rule without any learning, and boosted decision trees.

The simulated alarm decides within the second and forgets the mother's last pulse, while the model may wait 18 seconds
and remembers. These two get the same waiting time and a memory of her pulse, and their settings are picked on the very
births they are compared on, which favours them. This runs on the design births only: the locked births were scored once.

    python -m heartbeat.opponents

Growing the trees takes the longest. With --grow FOLD each fold can be grown in its own process first.
"""

from __future__ import annotations

import argparse
import itertools
import json
import pickle
from datetime import datetime, timezone

import numpy as np

from .dataset import Second, load
from .evaluate import RESULTS, ROOT, plain, rate, revision, score_rows
from .model import DELAY

CACHE = ROOT / "data" / "trees"
NEVER = -1000.0  # the score of a second in which the rule cannot say anything
GRID = {"half_window": (0, 3, 5, 8, 11, 15), "memory": (1, 15, 30, 60, 180, 600), "double": (False, True)}
TREES = ({"max_iter": 250, "max_leaf_nodes": 31}, {"max_iter": 500, "max_leaf_nodes": 15}, {"max_iter": 400, "max_leaf_nodes": 63})


def held(v: np.ndarray, seconds: int) -> np.ndarray:
    """Her last number, kept for some seconds after the sensor went silent."""
    i = np.arange(len(v))
    last = np.maximum.accumulate(np.where(v > 0, i, -1))
    return np.where((last >= 0) & (i - last < seconds), v[last], 0)


def patient_rule(o: Second, half_window: int, memory: int, double: bool) -> np.ndarray:
    """Minus the average distance between the screen and her last known pulse, over seconds before and after."""
    assert half_window <= DELAY
    screen, hers = rate(o.belt), held(rate(o.mother), memory)
    gap = np.abs(screen - hers)
    if double:
        gap = np.minimum(gap, np.abs(screen - 2 * hers))
    ok = (screen > 0) & (hers > 0)
    box = np.ones(2 * half_window + 1)
    total, n = (np.convolve(x, box, "full")[half_window : half_window + len(screen)] for x in (np.where(ok, gap, 0), ok.astype(float)))
    return np.where(n > 0, -total / np.maximum(n, 1), NEVER)


def forest(o: Second, role: str, which: int, everything: dict) -> np.ndarray:
    """Trees trained without the ten or so births of this fold, with the same labels and weights as the network."""
    from .trees import fit, predict  # scikit-learn is only needed here

    path = CACHE / f"{role}{o.fold}_{which}.pkl"
    if path not in everything:
        if not path.exists():
            rows = [x for x in everything.setdefault("rows", load(("train", "dev"))) if not (x.role == role and x.fold == o.fold)]
            CACHE.mkdir(parents=True, exist_ok=True)
            path.write_bytes(pickle.dumps(fit(rows, **TREES[which])))
            print("grown", path.name, flush=True)
        everything[path] = pickle.loads(path.read_bytes())
    return predict(everything[path], o)


def share(score: np.ndarray, wrong: np.ndarray, budget: float) -> float:
    return float((score[wrong] > np.quantile(score[~wrong], 1 - budget)).mean())


def main() -> None:
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("--grow", type=int, metavar="FOLD", help="only grow the trees of this fold, so that several folds can be grown at once")
    args = a.parse_args()
    role = "dev"
    if args.grow is not None:
        one = next(o for o in load((role,)) if o.fold == args.grow)
        for i in range(len(TREES)):
            forest(one, role, i, {})
        return
    scored = score_rows(role, [0])
    seconds = {o.name: o for o in load((role,))}
    cat = lambda f: np.concatenate([np.asarray(f(r))[r.keep] for r in scored])
    wrong, alarm, hers = cat(lambda r: r.wrong), cat(lambda r: r.alarm), cat(lambda r: r.hers)
    budgets = {"the alarm's own share": float(alarm[~wrong].mean()), "5%": 0.05}
    main_budget = budgets["the alarm's own share"]
    everything: dict = {}
    out: dict = {"role": role, "revision": revision(), "scored_at": datetime.now(timezone.utc).isoformat(timespec="seconds")}
    tried = []
    for values in itertools.product(*GRID.values()):
        s = dict(zip(GRID, values, strict=True))
        tried.append({**s, "caught": share(cat(lambda r: patient_rule(seconds[r.name], **s)), wrong, main_budget)})
    best = max(tried, key=lambda t: t["caught"])
    print("best rule", best, flush=True)
    grown = [share(cat(lambda r: forest(seconds[r.name], role, i, everything)), wrong, main_budget) for i in range(len(TREES))]
    settings = {"rule": {k: best[k] for k in GRID}, "trees": int(np.argmax(grown))}
    out |= {"rules_tried": tried, "trees_tried": [{**t, "caught": g} for t, g in zip(TREES, grown, strict=True)]}
    methods = {
        "Patient rule": cat(lambda r: patient_rule(seconds[r.name], **settings["rule"])),
        "Decision trees": cat(lambda r: forest(seconds[r.name], role, settings["trees"], everything)),
        "This model": cat(lambda r: r.p),
    }
    out |= {"settings": settings, "births": len({r.birth for r in scored})}
    out["same_false_flags"] = [{"budget": n, "false_flag": b, "caught": {m: share(s, wrong, b) for m, s in methods.items()}} for n, b in budgets.items()]
    # one threshold for all seconds, then split by whether her sensor gives a number
    out["split_at_the_alarms_share"] = {n: {m: float((s[wrong & k] > np.quantile(s[~wrong], 1 - main_budget)).mean()) for m, s in methods.items()} for n, k in (("her sensor gives a number", hers), ("her sensor gives no number", ~hers))}
    birth = cat(lambda r: np.full(len(r.p), r.birth))
    where, rng, draws = {b: np.flatnonzero(birth == b) for b in np.unique(birth)}, np.random.default_rng(1), []
    names = sorted(where)
    for _ in range(1000):
        k = np.concatenate([where[names[i]] for i in rng.integers(0, len(names), len(names))])
        w, budget = wrong[k], float(alarm[k][~wrong[k]].mean())
        draws.append([share(s[k], w, budget) for s in methods.values()])
    d = np.array(draws)
    limits = lambda v: [float(x) for x in np.percentile(v, [2.5, 97.5])]
    out["interval_95"] = {m: limits(d[:, i]) for i, m in enumerate(methods)}
    out["model_minus"] = {m: limits(d[:, 2] - d[:, i]) for i, m in enumerate(methods) if i < 2}
    RESULTS.mkdir(exist_ok=True)
    (RESULTS / "opponents.json").write_text(json.dumps(plain(out), indent=1) + "\n")
    with (RESULTS / "scoring_log.txt").open("a") as f:
        f.write(f"{out['scored_at']} {role} opponents (rule and trees, model unchanged) revision {out['revision']}\n")
    print(json.dumps({k: v for k, v in plain(out).items() if k != "rules_tried"}, indent=1))


if __name__ == "__main__":
    main()
