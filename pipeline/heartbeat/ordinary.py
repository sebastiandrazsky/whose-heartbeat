"""How good is the AI in births with few wrong numbers, and how many moments on its list are real? Counted after the locked test.

1. The 50 locked births in groups, by the share of the checked seconds in which the screen was wrong. This only adds up the counts per birth in results/test.json: no recording is opened and no network is run.
2. The list of the site for the 25 design births, in the same groups: how many moments, how many of them the electrode could check, and in how many the screen was wrong.
3. When both hearts beat almost equally fast, a right number does not say whose it was. The comparison on the design births again, without these seconds.
4. The mother's sensor drops out and comes back. Seconds in which the screen stayed close to a straight line across that gap, on the design births.

    python -m heartbeat.ordinary        writes results/ordinary.json
"""

from __future__ import annotations

import json

import numpy as np

from .counts import alike
from .dataset import Second, load
from .evaluate import RESULTS, ROOT, coincidence, mother_age, plain, rate
from .experiments import BLOCK, ENOUGH, FOLDS, GAP, LONG, moments
from .model import DELAY
from .train import predict, saved

GROUPS = ("under 5%", "5 to 30%", "30% or more")
LEAST = 5  # seconds the electrode needs to judge a moment, as on the site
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


def by_second(rows: list[Second], p: dict[str, np.ndarray]) -> tuple[dict, dict]:
    cat = lambda f: np.concatenate([f(o)[o.truth >= 0] for o in rows])
    wrong, alarm, q, gap = cat(lambda o: o.truth == 1), cat(coincidence).astype(bool), cat(lambda o: p[o.name]), cat(across)
    clear = ~wrong & ~cat(alike)
    caught = lambda false: (q[wrong] > np.quantile(q[clear], 1 - false)).mean()
    level = np.sort(q[wrong])[-alarm[wrong].sum()]  # flagging from here on, the AI notices as many wrong seconds as the alarm
    flag = q > np.quantile(q[~wrong], 1 - alarm[~wrong].mean())
    return {
        "right_seconds": int(clear.sum()), "alarm_false_seconds": int(alarm[clear].sum()), "alarm_false": alarm[clear].mean(), "alarm_caught": alarm[wrong].mean(),
        "model_caught_at_the_alarms_share": caught(alarm[clear].mean()), "model_false_seconds_for_as_much": int((q[clear] >= level).sum()), "model_caught_at_one_percent": caught(0.01),
    }, {
        "wrong_seconds": int((wrong & gap).sum()), "share_of_wrong": gap[wrong].mean(), "alarm_caught": alarm[wrong & gap].mean(), "model_caught": flag[wrong & gap].mean(),
        "right_seconds": int((~wrong & gap).sum()), "model_false": flag[~wrong & gap].mean(),
    }  # fmt: skip


def design() -> dict:
    rows, policy = load(("dev",)), json.loads((ROOT / "policy.json").read_text())
    nets = {f: saved(f"dev{f}s0")[0] for f in range(FOLDS)}
    p = {o.name: predict(nets[o.fold], o) for o in rows}
    clear, gap = by_second(rows, p)
    return {
        "design births, moments on the list": on_the_list(rows, p, policy),
        "design births, without seconds with both hearts alike": clear,
        "design births, close to a line across a gap in her pulse": gap,
    }


def main() -> None:
    test = json.loads((RESULTS / "test.json").read_text())
    out = {
        "what": "Counted on 23 December 2026, after the locked test. Locked births: only what results/test.json holds, added up in groups. Design births: the frozen networks and thresholds. The groups go by the share of the checked seconds of a birth in which the screen was wrong. A moment is checked if the electrode could judge at least 5 of its seconds, and real if the screen was wrong in at least half of these.",
        "locked births": locked(test["by_birth"]["births"]),
        "locked births, up to 5% false flags": next(x for x in test["same_false_flags"] if x["budget"] == "5%"),
        **design(),
    }
    (RESULTS / "ordinary.json").write_text(json.dumps(plain(out), indent=1) + "\n")
    print(json.dumps(plain(out), indent=1))


if __name__ == "__main__":
    main()
