"""Three stronger opponents for the model: two rules without any learning, and boosted decision trees.

The simulated alarm decides within the second and forgets the mother's last pulse, while the model may wait 18 seconds
and remembers. The patient rule and the trees get the same waiting time and a memory of her pulse. The third opponent is a
rule that looks both ways: the recording is finished, so a rule may use the numbers long after a second as well. All
settings are picked on the very births they are compared on, which favours the opponents.

The settings are picked on the 25 design births. With them the patient rule and the trees were later, on 24 December, also
run on the 50 locked births, outside the plan. --locked repeats that run and stores it. It picks nothing: the settings come
from results/opponents.json, and the model's answers are the frozen ones. The rule that looks both ways was never run on
these births. The end of docs/PROTOCOL.md tells the story.

    python -m heartbeat.opponents               everything on the design births
    python -m heartbeat.opponents --both-ways   only the rule that looks both ways, added to the stored results
    python -m heartbeat.opponents --locked      the patient rule and the trees on the locked births

Growing the trees takes the longest. With --grow FOLD each fold can be grown in its own process first.
"""

from __future__ import annotations

import argparse
import itertools
import json
import pickle
from collections import Counter
from datetime import datetime, timezone

import numpy as np

from .dataset import Second, load
from .evaluate import RESULTS, ROOT, plain, rate, revision, score_rows
from .model import DELAY
from .ordinary import GROUPS, group

CACHE = ROOT / "data" / "trees"
NEVER = -1000.0  # the score of a second in which the rule cannot say anything
GRID = {"half_window": (0, 3, 5, 8, 11, 15), "memory": (1, 15, 30, 60, 180, 600), "double": (False, True)}
BOTH_WAYS = {"half_window": (30, 60, 120, 180, 300), "longest_gap": (0, 60, 300)}
TREES = ({"max_iter": 250, "max_leaf_nodes": 31}, {"max_iter": 500, "max_leaf_nodes": 15}, {"max_iter": 400, "max_leaf_nodes": 63})


def held(v: np.ndarray, seconds: int) -> np.ndarray:
    """Her last number, kept for some seconds after the sensor went silent."""
    i = np.arange(len(v))
    last = np.maximum.accumulate(np.where(v > 0, i, -1))
    return np.where((last >= 0) & (i - last < seconds), v[last], 0)


def bridged(v: np.ndarray, longest_gap: int) -> np.ndarray:
    """Her numbers, with a straight line across every gap of at most so many seconds. It needs the number after the gap."""
    i, known = np.arange(len(v)), np.flatnonzero(v > 0)
    if not len(known):
        return v
    after = np.searchsorted(known, i)
    inside = (v == 0) & (after > 0) & (after < len(known))
    silent = known[np.minimum(after, len(known) - 1)] - known[np.maximum(after - 1, 0)] - 1
    return np.where(inside & (silent <= longest_gap), np.interp(i, known, v[known]), v)


def closeness(gap: np.ndarray, ok: np.ndarray, half_window: int) -> np.ndarray:
    """Minus the average distance over the seconds before and after, where there are two numbers to compare."""
    box = np.ones(2 * half_window + 1)
    total, n = (np.convolve(x, box, "full")[half_window : half_window + len(gap)] for x in (np.where(ok, gap, 0), ok.astype(float)))
    return np.where(n > 0, -total / np.maximum(n, 1), NEVER)


def rule_both_ways(o: Second, half_window: int, longest_gap: int) -> np.ndarray:
    """Minus the average distance between the screen and her pulse, over up to five minutes before and after. For finished recordings only."""
    screen, hers = rate(o.belt), bridged(rate(o.mother), longest_gap)
    return closeness(np.abs(screen - hers), (screen > 0) & (hers > 0), half_window)


def patient_rule(o: Second, half_window: int, memory: int, double: bool) -> np.ndarray:
    """Minus the average distance between the screen and her last known pulse, over seconds before and after."""
    assert half_window <= DELAY
    screen, hers = rate(o.belt), held(rate(o.mother), memory)
    gap = np.abs(screen - hers)
    if double:
        gap = np.minimum(gap, np.abs(screen - 2 * hers))
    return closeness(gap, (screen > 0) & (hers > 0), half_window)


def forest(o: Second, role: str, which: int, everything: dict) -> np.ndarray:
    """Trees trained without the ten or so births of this fold, on the same births as the network and with the same labels and weights."""
    from .trees import fit, predict  # scikit-learn is only needed here

    path = CACHE / f"{role}{o.fold}_{which}.pkl"
    if path not in everything:
        if not path.exists():
            rows = [x for x in everything.setdefault("rows", load(("train", "dev") if role == "dev" else ("train", "dev", role))) if not (x.role == role and x.fold == o.fold)]
            CACHE.mkdir(parents=True, exist_ok=True)
            path.write_bytes(pickle.dumps(fit(rows, **TREES[which])))
            print("grown", path.name, flush=True)
        everything[path] = pickle.loads(path.read_bytes())
    return predict(everything[path], o)


def share(score: np.ndarray, wrong: np.ndarray, budget: float) -> float:
    return float((score[wrong] > np.quantile(score[~wrong], 1 - budget)).mean())


def redrawn(birth: np.ndarray, wrong: np.ndarray, alarm: np.ndarray, scores: list[np.ndarray]) -> np.ndarray:
    """What each method finds at the alarm's share of false flags when the births are drawn again 1,000 times."""
    where, rng, draws = {b: np.flatnonzero(birth == b) for b in np.unique(birth)}, np.random.default_rng(1), []
    names = sorted(where)
    for _ in range(1000):
        k = np.concatenate([where[names[i]] for i in rng.integers(0, len(names), len(names))])
        w, budget = wrong[k], float(alarm[k][~wrong[k]].mean())
        draws.append([share(s[k], w, budget) for s in scores])
    return np.array(draws)


def limits(v: np.ndarray) -> list[float]:
    return [float(x) for x in np.percentile(v, [2.5, 97.5])]


def without_the_scored_birth(rules: list[np.ndarray], birth: np.ndarray, wrong: np.ndarray, alarm: np.ndarray) -> tuple[np.ndarray, dict[str, int]]:
    """Each birth gets its score from the setting that finds most in the other births. All scores are distances in beats, so they can stand side by side."""
    out, chosen = np.zeros(len(birth)), {}
    for b in np.unique(birth):
        k = birth != b
        budget = float(alarm[k][~wrong[k]].mean())
        chosen[str(b)] = best = int(np.argmax([share(s[k], wrong[k], budget) for s in rules]))
        out[~k] = rules[best][~k]
    return out, chosen


def looking_both_ways(rows: list, seconds: dict[str, Second]) -> dict:
    """The rule for finished recordings against the model, on the same births and at the same false flags as the others."""
    cat = lambda f: np.concatenate([np.asarray(f(r))[r.keep] for r in rows])
    wrong, alarm, p, birth = cat(lambda r: r.wrong), cat(lambda r: r.alarm), cat(lambda r: r.p), cat(lambda r: np.full(len(r.p), r.birth))
    main_budget = float(alarm[~wrong].mean())
    settings = [dict(zip(BOTH_WAYS, v, strict=True)) for v in itertools.product(*BOTH_WAYS.values())]
    rules = [cat(lambda r: rule_both_ways(seconds[r.name], **s)) for s in settings]
    tried = [{**s, "caught": share(x, wrong, main_budget)} for s, x in zip(settings, rules, strict=True)]
    best = int(np.argmax([t["caught"] for t in tried]))
    held_out, chosen = without_the_scored_birth(rules, birth, wrong, alarm)
    methods = {"Rule that looks both ways": rules[best], "The same, setting chosen without the scored birth": held_out, "This model": p}
    few = np.isin(birth, [b for b in np.unique(birth) if group(int((wrong & (birth == b)).sum()), int((~wrong & (birth == b)).sum())) == GROUPS[0]])
    over = {m: s > np.quantile(s[~wrong], 1 - main_budget) for m, s in methods.items()}  # one threshold for all births
    d = redrawn(birth, wrong, alarm, list(methods.values()))
    names = list(methods)
    return {
        "births": len(np.unique(birth)),
        "tried": tried,
        "settings": settings[best],
        "settings_chosen_without_the_scored_birth": [{**settings[i], "births": n} for i, n in sorted(Counter(chosen.values()).items())],
        "same_false_flags": [{"budget": n, "false_flag": b, "caught": {m: share(s, wrong, b) for m, s in methods.items()}} for n, b in (("the alarm's own share", main_budget), ("5%", 0.05))],
        "births_with_few_wrong_numbers": {"births": len(np.unique(birth[few])), "wrong_seconds": int((few & wrong).sum()), "caught": {m: float(z[few & wrong].mean()) for m, z in over.items()}, "false_flag": {m: float(z[few & ~wrong].mean()) for m, z in over.items()}},
        "interval_95": {m: limits(d[:, i]) for i, m in enumerate(names)},
        "model_minus": {m: limits(d[:, 2] - d[:, i]) for i, m in enumerate(names) if i < 2},
    }  # fmt: skip


def on_the_locked_births() -> dict:
    """The patient rule and the trees with the settings of the design births. Nothing is picked here."""
    settings = json.loads((RESULTS / "opponents.json").read_text())["settings"]
    rows, seconds, everything = score_rows("test", [0]), {o.name: o for o in load(("test",))}, {}
    cat = lambda f: np.concatenate([np.asarray(f(r))[r.keep] for r in rows])
    wrong, alarm, birth = cat(lambda r: r.wrong), cat(lambda r: r.alarm), cat(lambda r: np.full(len(r.p), r.birth))
    methods = {
        "Patient rule": cat(lambda r: patient_rule(seconds[r.name], **settings["rule"])),
        "Decision trees": cat(lambda r: forest(seconds[r.name], "test", settings["trees"], everything)),
        "This model": cat(lambda r: r.p),
    }
    d = redrawn(birth, wrong, alarm, list(methods.values()))
    return {
        "role": "test",
        **stamp(),
        "what": "Outside the plan. Repeats the run of 24 December 2026 with the settings picked on the design births.",
        "settings": {"rule": settings["rule"], "trees": TREES[settings["trees"]]},
        "births": len({r.birth for r in rows}),
        "same_false_flags": [{"budget": n, "false_flag": b, "caught": {m: share(s, wrong, b) for m, s in methods.items()}} for n, b in (("the alarm's own share", float(alarm[~wrong].mean())), ("5%", 0.05))],
        "interval_95": {m: limits(d[:, i]) for i, m in enumerate(methods)},
        "model_minus": {m: limits(d[:, 2] - d[:, i]) for i, m in enumerate(methods) if i < 2},
    }  # fmt: skip


def stamp() -> dict:
    return {"revision": revision(), "scored_at": datetime.now(timezone.utc).isoformat(timespec="seconds")}


def save(out: dict, when: dict, role: str, what: str, name: str = "opponents.json") -> None:
    RESULTS.mkdir(exist_ok=True)
    (RESULTS / name).write_text(json.dumps(plain(out), indent=1) + "\n")
    with (RESULTS / "scoring_log.txt").open("a") as f:
        f.write(f"{when['scored_at']} {role} opponents ({what}, model unchanged) revision {when['revision']}\n")


def main() -> None:
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("--grow", type=int, metavar="FOLD", help="only grow the trees of this fold, so that several folds can be grown at once")
    a.add_argument("--both-ways", action="store_true", help="compute only the rule that looks both ways and add it to the stored results")
    a.add_argument("--locked", action="store_true", help="the 50 locked births, with the settings picked on the design births")
    args = a.parse_args()
    role = "test" if args.locked else "dev"
    if args.grow is not None:
        one = next(o for o in load((role,)) if o.fold == args.grow)
        picked = [json.loads((RESULTS / "opponents.json").read_text())["settings"]["trees"]] if args.locked else range(len(TREES))
        for i in picked:
            forest(one, role, i, {})
        return
    if args.locked:
        save(out := on_the_locked_births(), out, role, "rule and trees, settings from the design births, repeats the unplanned run of 2026-12-24", "opponents_test.json")
        print(json.dumps(plain(out), indent=1))
        return
    scored = score_rows(role, [0])
    seconds = {o.name: o for o in load((role,))}
    both_ways = {**(when := stamp()), **looking_both_ways(scored, seconds)}
    if args.both_ways:
        save(json.loads((RESULTS / "opponents.json").read_text()) | {"looking_both_ways": both_ways}, when, role, "rule that looks both ways")
        print(json.dumps(plain(both_ways), indent=1))
        return
    cat = lambda f: np.concatenate([np.asarray(f(r))[r.keep] for r in scored])
    wrong, alarm, hers = cat(lambda r: r.wrong), cat(lambda r: r.alarm), cat(lambda r: r.hers)
    budgets = {"the alarm's own share": float(alarm[~wrong].mean()), "5%": 0.05}
    main_budget = budgets["the alarm's own share"]
    everything: dict = {}
    out: dict = {"role": role, **when}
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
    d = redrawn(birth, wrong, alarm, list(methods.values()))
    out["interval_95"] = {m: limits(d[:, i]) for i, m in enumerate(methods)}
    out["model_minus"] = {m: limits(d[:, 2] - d[:, i]) for i, m in enumerate(methods) if i < 2}
    out["looking_both_ways"] = both_ways
    save(out, when, role, "rules and trees")
    print(json.dumps({k: v for k, v in plain(out).items() if k != "rules_tried"}, indent=1))


if __name__ == "__main__":
    main()
