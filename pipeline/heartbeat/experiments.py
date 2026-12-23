"""Harder questions for the frozen network, asked on the 25 design births only.

1. The late finger clip. UK investigators warned in 2025 that a clip which reports the mother's pulse late makes one heart
   look like two, so an alarm that compares the two numbers stays silent. Here her channel is delayed by 0 to 12 seconds.
2. The swap a visitor can make in the browser: her recorded pulse is written into the monitor's line for 40 seconds.

3. The record of a birth: every five minutes, were the two hearts told apart? The same record is also made from the alarm rule.
4. How often a flag is right, with and without a recent number from the mother's sensor. The site only says "likely" with one.
5. Where the gain over the alarm comes from: the wrong seconds, split by what the mother's sensor said in them.
6. The rule in the manual of one monitor (Sonicaid FM800, section 5.8): both numbers within 3 beats for more than three minutes.

    python -m heartbeat.experiments        writes results/experiments.json
"""

from __future__ import annotations

import json
from dataclasses import replace

import numpy as np

from .dataset import Second, load
from .evaluate import RESULTS, ROOT, coincidence, mother_age, plain
from .model import DELAY
from .reader import HZ
from .train import predict, saved

FOLDS, SWAP = 3, 40
BLOCK, LONG, ENOUGH = 300, 15, 60  # seconds: one block of the record, a mix-up that counts, and how much must be clear to call the hearts told apart
GAP, LONGEST = 10, 120  # seconds: a pause that does not end a moment, and the longest one on the list


def late_clip(rows: list[Second], nets: dict, policy: dict) -> list[dict]:
    out = []
    for lag in (0, 3, 6, 9, 12):
        wrong, alarm, p, hers = [], [], [], []
        for o in rows:
            mother = np.zeros_like(o.mother)
            mother[lag:] = o.mother[: len(o.mother) - lag]
            x = replace(o, mother=mother)
            keep = (o.truth >= 0) & (o.belt > 0).any(1)
            wrong.append(o.truth[keep] == 1)
            alarm.append(coincidence(x)[keep].astype(bool))
            p.append(predict(nets[o.fold], x)[keep])
            hers.append((mother > 0).any(1)[keep])
        w, a, q, h = map(np.concatenate, (wrong, alarm, p, hers))
        false = float(a[~w].mean())
        flag = q > np.quantile(q[~w], 1 - false)
        out.append({"late_by_s": lag, "false_flag": false, "alarm_caught": a[w].mean(), "model_caught": flag[w].mean(), "alarm_caught_with_her_number": a[w & h].mean(), "model_caught_with_her_number": flag[w & h].mean(),
                    "model_caught_at_fixed_threshold": (q[w] > policy["flag"]).mean(), "false_flag_at_fixed_threshold": (q[~w] > policy["flag"]).mean()})  # fmt: skip
        print(plain(out[-1]), flush=True)
    return out


def swapped(o: Second, start: int, end: int) -> Second:
    """Twin of swapHearts() in web/src/core/session.ts."""
    belt, mine, hers = o.belt.ravel().astype(np.float64).copy(), o.belt.ravel(), o.mother.ravel()
    for i in range(start * HZ, end * HZ):
        known = np.flatnonzero(hers[max(0, i - 30 * HZ + 1) : i + 1] > 0)
        if mine[i] <= 0 or not len(known):
            continue
        near = mine[max(0, i - 4 * HZ) : i + 1]  # the past only, like everything the network sees
        belt[i] = np.round(hers[max(0, i - 30 * HZ + 1) + known[-1]]) + np.clip(mine[i] - near[near > 0].mean(), -6, 6)
    return replace(o, belt=belt.reshape(o.belt.shape).astype(o.belt.dtype))


def swaps(rows: list[Second], nets: dict, policy: dict) -> dict:
    rng, seen = np.random.default_rng(3), []
    for o in rows:
        good = (o.truth == 0) & (o.mother > 0).any(1)
        starts = [t for t in range(300, len(o.toco) - 120, 20) if good[t : t + SWAP].mean() > 0.8]
        for t in rng.permutation(starts)[:3]:
            x, w = swapped(o, int(t), int(t) + SWAP), slice(int(t) + 5, int(t) + SWAP)
            on = (x.belt[w] > 0).any(1)
            seen.append([(predict(nets[o.fold], s)[w][on] > policy["flag"]).mean() for s in (o, x)])
    before, after = np.array(seen).T
    return {"swaps": len(seen), "births": len(rows), "seconds_each": SWAP, "flagged_before": before.mean(), "flagged_after": after.mean(), "swaps_noticed_for_at_least_half": (after >= 0.5).mean()}


def moments(flagged: np.ndarray, sure: np.ndarray) -> list[tuple[int, int, bool]]:
    """Twin of suspects() in web/src/core/moments.ts: stretches with 15 flagged seconds, pauses of up to 10 seconds inside, cut at 120 seconds."""
    out, hits = [], np.flatnonzero(flagged)
    for g in np.split(hits, np.flatnonzero(np.diff(hits) > GAP) + 1):
        if len(g) < LONG:
            continue
        a, z = g[0], g[-1] + 1
        n = int(np.ceil((z - a) / LONGEST))
        part = np.minimum(n - 1, ((g - a) // ((z - a) / n)).astype(int))
        for p in (g[part == k] for k in range(n)):
            if len(p) >= LONG or n == 1:
                out.append((int(p[0]), int(p[-1]) + 1, bool(sure[p].sum() * 2 >= len(p))))
    return out


def agree(state: str, a: int, listed: list[tuple[int, int, bool]]) -> str:
    """Twin of agree() in web/src/core/record.ts: no block says that no mix-up was found where a listed moment reaches into it."""
    here = [sure for start, end, sure in listed if start < a + BLOCK and end > a]
    return "look again" if any(here) else "not told apart" if here and state == "told apart" else state


def record(rows: list[Second], nets: dict, policy: dict) -> tuple[dict, dict, dict]:
    """Twin of web/src/core/record.ts. Blocks count when the electrode can check at least a minute of them."""
    moved = {"blocks": 0, "from_no_mixup_found": 0, "checked_by_the_electrode": 0}
    tables = {m: {b: {"blocks": 0, "with_a_mixup": 0} for b in ("look again", "told apart", "not told apart")} for m in ("model", "alarm")}
    flags = {k: {"flagged": 0, "right": 0} for k in ("her sensor gave a number within a minute", "silent for longer")}
    for o in rows:
        p, on, sure = predict(nets[o.fold], o), (o.belt > 0).any(1), mother_age(o, DELAY) <= policy["motherSilent"]
        rings, both = coincidence(o).astype(bool), (o.belt > 0).any(1) & (o.mother > 0).any(1)
        flagged = on & (p > policy["flag"])
        for k, when in zip(flags, (sure, ~sure), strict=True):
            seen = flagged & when & (o.truth >= 0)
            flags[k]["flagged"] += int(seen.sum())
            flags[k]["right"] += int((o.truth[seen] == 1).sum())
        answers = {"model": (flagged & sure, on & sure & (p <= policy["doubt"])), "alarm": (rings, both & ~rings)}
        listed = moments(flagged, sure)
        for a in range(0, len(on) - BLOCK + 1, BLOCK):
            w = slice(a, a + BLOCK)
            checked = (o.truth[w] >= 0).sum() >= ENOUGH
            for m, (bad, clear) in answers.items():
                state = "look again" if bad[w].sum() >= LONG else "told apart" if clear[w].sum() >= ENOUGH else "not told apart"
                if m == "model" and state != "look again":
                    counted, state = state, agree(state, a, listed)
                    moved["blocks"] += int(state != counted)
                    moved["from_no_mixup_found"] += int(state != counted == "told apart")
                    moved["checked_by_the_electrode"] += int(state != counted and checked)
                if not checked:
                    continue
                cell = tables[m][state]
                cell["blocks"] += 1
                cell["with_a_mixup"] += int((o.truth[w] == 1).sum() >= LONG)
    return tables, moved, {k: {**v, "share_right": v["right"] / v["flagged"]} for k, v in flags.items()}


def parts(rows: list[Second], nets: dict) -> dict:
    wrong, alarm, p, near, hers, manual = ([] for _ in range(6))
    for o in rows:
        k, both = o.truth >= 0, (o.belt > 0) & (o.mother > 0)
        close = both & (np.abs(o.belt - o.mother) <= 3)
        apart = (both & ~close).any(1)
        run = np.zeros(len(k))  # seconds since the two numbers were last apart. Gaps do not end a run, which favours the rule.
        for t in range(1, len(k)):
            run[t] = 0 if apart[t] else run[t - 1] + close[t].any()
        for box, v in ((wrong, o.truth == 1), (alarm, coincidence(o).astype(bool)), (p, predict(nets[o.fold], o)), (near, (both & (np.abs(o.belt - o.mother) <= 10)).sum(1) >= 2), (hers, (o.mother > 0).any(1)), (manual, run > 180)):
            box.append(v[k])
    w, a, q, n, h, m = map(np.concatenate, (wrong, alarm, p, near, hers, manual))
    false = float(a[~w].mean())
    flag = q > np.quantile(q[~w], 1 - false)
    split = {"the screen is within 10 beats of her": w & n, "she has a number, the screen is further away": w & h & ~n, "no number from her": w & ~h}
    return {
        "false_flag": false,
        "wrong_seconds": {name: {"share_of_wrong": v.sum() / w.sum(), "alarm_caught": a[v].mean(), "model_caught": flag[v].mean()} for name, v in split.items()},
        "at_one_percent_false_flags": (q[w] > np.quantile(q[~w], 0.99)).mean(),
        "manual_rule": {"caught": m[w].mean(), "false_flag": m[~w].mean()},
    }


def main() -> None:
    rows, policy = load(("dev",)), json.loads((ROOT / "policy.json").read_text())
    nets = {f: saved(f"dev{f}s0")[0] for f in range(FOLDS)}
    blocks, moved, flags = record(rows, nets, policy)
    print(blocks, moved, plain(flags))
    out = {"role": "dev", "births": len({o.birth for o in rows}), "late_finger_clip": late_clip(rows, nets, policy), "swap": swaps(rows, nets, policy), "five_minute_record": blocks, "marks_that_follow_the_list": moved, "a_flag_is_right": flags, "where_the_gain_is": parts(rows, nets)}
    print(plain(out["swap"]))
    (RESULTS / "experiments.json").write_text(json.dumps(plain(out), indent=1) + "\n")


if __name__ == "__main__":
    main()
