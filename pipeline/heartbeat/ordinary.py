"""How good is the AI in births with few wrong numbers, and how many moments on its list are real? Counted after the locked test.

1. The 50 locked births in groups, by the share of the checked seconds in which the screen was wrong. This only adds up the counts per birth in results/test.json: no recording is opened and no network is run.
2. The list of the site for the 25 design births, in the same groups: how many moments, how many of them the electrode could check, and in how many the screen was wrong.
3. When both hearts beat almost equally fast, a right number does not say whose it was. The comparison on the design births again, without these seconds.
4. The mother's sensor drops out and comes back. Seconds in which the screen stayed close to a straight line across that gap, on the design births.
5. What "noticed" holds: the wrong seconds of the design births with a number under 110 on the screen, where the site only asks whose it is, and those with 110 or more.
6. What "caught" holds: the wrong stretches of the design births that the AI caught, and how many of them had already ended when its answer came.
7. The dangerous seconds of the design births, a normal number over a slow heart: how many of them the AI flagged, answered with "can't tell" and let pass.

    python -m heartbeat.ordinary             writes results/ordinary.json
    python -m heartbeat.ordinary --locked    counts 2 to 7 once more on the locked births and writes results/ordinary_test.json

The second command runs the frozen networks over the locked births again, with nothing set or changed. Its counts have to add up to results/test.json.
"""

from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from types import SimpleNamespace

import numpy as np

from .counts import alike
from .dataset import Second, load
from .evaluate import ANSWER, CLEAN, RESULTS, ROOT, SENSOR_SILENT, SLOW, coincidence, mixups, mother_age, plain, rate, revision, score_rows, verdicts
from .experiments import BLOCK, ENOUGH, FOLDS, GAP, LONG, moments
from .model import DELAY
from .reader import runs
from .train import predict, saved

GROUPS = ("under 5%", "5 to 30%", "30% or more")
LEAST = 5  # seconds the electrode needs to judge a moment, as on the site
ROW = 5  # seconds in a row that have to be flagged until a stretch counts as caught, as in events()
BRIDGE, CLOSE = 300, 10  # the longest gap in her pulse that a line is drawn across, in seconds, and how many beats from it count as close


def group(wrong: int, right: int) -> str:
    share = wrong / (wrong + right)
    return GROUPS[0] if share < 0.05 else GROUPS[1] if share < 0.3 else GROUPS[2]


def locked(births: list[dict]) -> dict:
    """Takes the counts per birth from results/test.json, where both raise the same share of false flags."""
    total = lambda rows, k: sum(b[k] for b in rows)

    def block(rows: list[dict]) -> dict:
        wrong, right, mine = total(rows, "wrong_s"), total(rows, "right_s"), total(rows, "model_caught_s")
        return {
            "births": len(rows), "wrong_seconds": wrong, "right_seconds": right,
            "model_caught": mine / wrong, "alarm_caught": total(rows, "alarm_caught_s") / wrong,
            "model_false": total(rows, "model_false_s") / right, "alarm_false": total(rows, "alarm_false_s") / right,
            "share_of_all_wrong_seconds": wrong / total(births, "wrong_s"), "share_of_all_the_model_caught": mine / total(births, "model_caught_s"),
        }  # fmt: skip

    return {name: block([b for b in births if group(b["wrong_s"], b["right_s"]) == name]) for name in GROUPS} | {"all": block(births)}


def listed(flagged: np.ndarray, sure: np.ndarray) -> list[tuple[int, int, bool]]:
    """Twin of suspects() in web/src/core/moments.ts: the moments, and at least one in every block marked "look again"."""
    out, n, a = moments(flagged, sure), len(flagged), 0
    moment = lambda s: (int(s[0]), int(s[-1]) + 1, bool(sure[s].sum() * 2 >= len(s)))
    while a < n:
        z = n if n - a - BLOCK < ENOUGH else a + BLOCK
        own = np.flatnonzero((flagged & sure)[a:z]) + a
        if len(own) >= LONG and not any(known and start < z and end > a for start, end, known in out):
            own = max(np.split(own, np.flatnonzero(np.diff(own) > GAP) + 1), key=len)
            for m in [m for m in out if m[0] <= own[-1] and m[1] > own[0]]:  # no second is asked about twice
                out.remove(m)
                hits = np.flatnonzero(flagged[m[0] : m[1]]) + m[0]
                out += [moment(rest) for rest in (hits[hits < own[0]], hits[hits > own[-1]]) if len(rest) >= LONG]
            out.append(moment(own))
        a = z
    return sorted(out)


def on_the_list(rows: list[Second], p: dict[str, np.ndarray], policy: dict) -> dict:
    cell = lambda: {"moments": 0, "checked": 0, "real": 0, "never_wrong": 0}
    out = {name: {"births": 0, "hours": 0.0, **cell(), "with_her_sensor": cell()} for name in (*GROUPS, "all")}
    for o in rows:
        found = listed((o.belt > 0).any(1) & (p[o.name] > policy["flag"]), mother_age(o, DELAY) <= policy["motherSilent"])
        for t in (out[group(int((o.truth == 1).sum()), int((o.truth == 0).sum()))], out["all"]):
            t["births"] += 1
            t["hours"] += len(o.truth) / 3600
            for a, z, known in found:
                wrong, right = int((o.truth[a:z] == 1).sum()), int((o.truth[a:z] == 0).sum())
                checked = wrong + right >= LEAST
                for c in (t, t["with_her_sensor"])[: 1 + known]:
                    c["moments"] += 1
                    c["checked"] += checked
                    c["real"] += checked and wrong >= right
                    c["never_wrong"] += checked and not wrong
    return out


def across(o: Second) -> np.ndarray:
    """Her sensor gives no number, had one before and has one again after at most BRIDGE seconds, and the screen is close to the straight line between the two."""
    hers, screen, i = rate(o.mother), rate(o.belt), np.arange(len(o.truth))
    known = np.flatnonzero(hers > 0)
    if not len(known):
        return np.zeros(len(i), bool)
    after = np.searchsorted(known, i)
    inside = (hers == 0) & (after > 0) & (after < len(known))
    silent = known[np.minimum(after, len(known) - 1)] - known[np.maximum(after - 1, 0)] - 1
    return inside & (silent <= BRIDGE) & (screen > 0) & (np.abs(screen - np.interp(i, known, hers[known])) <= CLOSE)


def in_time(rows: list[Second], p: dict[str, np.ndarray], policy: dict) -> dict:
    """The stretches of events() again. An answer comes ANSWER seconds after its second, so in a short stretch it comes after the end."""
    cell = lambda: {"stretches": 0, "caught": 0, "answered_after_the_end": 0}
    every, fresh = cell(), cell()
    for o in rows:
        flag = p[o.name] > policy["flag"]
        for a, b in mixups(SimpleNamespace(keep=o.truth >= 0, wrong=o.truth == 1)):
            before = o.truth[max(0, a - CLEAN) : a]
            clean = not (before == 1).any() and (before == 0).sum() >= 5
            hit = next((int(s) for s, e in runs(flag[a:b]) if e - s >= ROW), None)
            for t in (every, fresh) if clean else (every,):
                t["stretches"] += 1
                t["caught"] += hit is not None
                t["answered_after_the_end"] += hit is not None and hit + ROW + ANSWER > b - a
    return {"shortest_delay_s": ROW + ANSWER, "all": every, "after 30 seconds without a wrong number": fresh}


def dangerous(rows: list[Second], p: dict[str, np.ndarray], policy: dict) -> dict:
    """The seconds that evaluate.py calls danger: the screen is wrong and shows 110 or more while the baby is under 100. Each one is flagged, answered with "can't tell" or passed."""
    out: dict = {"seconds": 0}
    for o in rows:
        baby = rate(o.electrode)
        some = (o.truth == 1) & (rate(o.belt) >= SLOW) & (baby > 0) & (baby < 100)
        out["seconds"] += int(some.sum())
        answers = verdicts(SimpleNamespace(p=p[o.name], alarm=coincidence(o), sensor=mother_age(o, DELAY) <= SENSOR_SILENT), policy)
        for method, (flag, doubt) in answers.items():
            t = out.setdefault(method, {"flagged_seconds": 0, "cannot_tell_seconds": 0, "passed_seconds": 0})
            for k, v in zip(t, (flag, doubt, ~flag & ~doubt), strict=True):
                t[k] += int((some & v).sum())
    for t in list(out.values())[1:]:
        t |= {k.removesuffix("_seconds"): n / out["seconds"] for k, n in t.items()}
    return out


def by_second(rows: list[Second], p: dict[str, np.ndarray]) -> tuple[dict, dict, dict]:
    cat = lambda f: np.concatenate([f(o)[o.truth >= 0] for o in rows])
    wrong, alarm, q, gap = cat(lambda o: o.truth == 1), cat(coincidence).astype(bool), cat(lambda o: p[o.name]), cat(across)
    clear = ~wrong & ~cat(alike)
    caught = lambda false: (q[wrong] > np.quantile(q[clear], 1 - false)).mean()
    level = np.sort(q[wrong])[-alarm[wrong].sum()]  # flagging from here on, the AI notices as many wrong seconds as the alarm
    flag = q > np.quantile(q[~wrong], 1 - alarm[~wrong].mean())
    low = cat(lambda o: rate(o.belt) < SLOW)
    shown = lambda some: {"wrong_seconds": int(some.sum()), "share_of_wrong": some.sum() / wrong.sum(), "alarm_caught": alarm[some].mean(), "model_caught": flag[some].mean(), "share_of_all_the_model_caught": flag[some].sum() / flag[wrong].sum()}
    return {
        "right_seconds": int(clear.sum()), "alarm_false_seconds": int(alarm[clear].sum()), "alarm_false": alarm[clear].mean(), "alarm_caught": alarm[wrong].mean(),
        "model_caught_at_the_alarms_share": caught(alarm[clear].mean()), "model_false_seconds_for_as_much": int((q[clear] >= level).sum()), "model_caught_at_one_percent": caught(0.01),
    }, {
        "wrong_seconds": int((wrong & gap).sum()), "share_of_wrong": gap[wrong].mean(), "alarm_caught": alarm[wrong & gap].mean(), "model_caught": flag[wrong & gap].mean(),
        "right_seconds": int((~wrong & gap).sum()), "model_false": flag[~wrong & gap].mean(),
    }, {"under 110": shown(wrong & low), "110 or more": shown(wrong & ~low)}  # fmt: skip


def counted(role: str) -> dict:
    """The counts 2 to 7 on the births of one role, each read by the network that was trained without it."""
    rows, policy = load((role,)), json.loads((ROOT / "policy.json").read_text())
    nets = {f: saved(f"{role}{f}s0")[0] for f in sorted({o.fold for o in rows})}
    p = {o.name: predict(nets[o.fold], o) for o in rows}
    clear, gap, shown = by_second(rows, p)
    births = {"dev": "design births", "test": "locked births"}[role]
    return {
        f"{births}, moments on the list": on_the_list(rows, p, policy),
        f"{births}, without seconds with both hearts alike": clear,
        f"{births}, close to a line across a gap in her pulse": gap,
        f"{births}, wrong seconds by the number on the screen": shown,
        f"{births}, when the answer to a caught stretch came": in_time(rows, p, policy),
        f"{births}, a normal number over a slow heart": dangerous(rows, p, policy),
    }


def design() -> dict:
    return counted("dev")


def at_one_percent(rounds: int = 1000) -> dict:
    """What the network finds when it may flag one correct second in a hundred, the share at which the network from Lille was published."""
    parts = {}
    for r in score_rows("test", [0]):
        parts.setdefault(r.birth, []).append((r.p[r.keep], r.wrong[r.keep]))
    births = [tuple(np.concatenate(v) for v in zip(*parts[b], strict=True)) for b in sorted(parts)]

    def caught(some: list) -> float:
        p, wrong = (np.concatenate(v) for v in zip(*some, strict=True))
        return float((p[wrong] > np.quantile(p[~wrong], 0.99)).mean())

    rng = np.random.default_rng(1)
    draws = [caught([births[i] for i in rng.integers(0, len(births), len(births))]) for _ in range(rounds)]
    return {"model_caught": caught(births), "interval_95": [float(x) for x in np.percentile(draws, [2.5, 97.5])]}


def again_on_the_locked_births() -> None:
    now, made = datetime.now(timezone.utc).isoformat(timespec="seconds"), revision()
    out = {
        "what": "Counted after the locked test, outside the plan: what the one scoring of the 50 locked births consists of. The same frozen networks and thresholds, nothing set or changed. Defined as in ordinary.json.",
        "counted_at": now,
        "revision": made,
        **counted("test"),
        "locked births, at 1% false flags": at_one_percent(),
    }
    (RESULTS / "ordinary_test.json").write_text(json.dumps(plain(out), indent=1) + "\n")
    with (RESULTS / "scoring_log.txt").open("a") as f:
        f.write(f"{now} test parts of the one result (outside the plan, same networks and thresholds, model unchanged) revision {made}\n")
    print(json.dumps(plain(out), indent=1))


def main() -> None:
    if "--locked" in sys.argv[1:]:
        return again_on_the_locked_births()
    test = json.loads((RESULTS / "test.json").read_text())
    out = {
        "what": "Counted on 23 and 24 December 2026, after the locked test. Locked births: only what results/test.json holds, added up in groups. Design births: the frozen networks and thresholds. The groups go by the share of the checked seconds of a birth in which the screen was wrong. A moment is checked if the electrode could judge at least 5 of its seconds, and real if the screen was wrong in at least half of these.",
        "locked births": locked(test["by_birth"]["births"]),
        "locked births, up to 5% false flags": next(x for x in test["same_false_flags"] if x["budget"] == "5%"),
        **design(),
    }
    (RESULTS / "ordinary.json").write_text(json.dumps(plain(out), indent=1) + "\n")
    print(json.dumps(plain(out), indent=1))


if __name__ == "__main__":
    main()
