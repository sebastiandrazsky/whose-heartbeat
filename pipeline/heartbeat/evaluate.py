"""Score the model and its baselines against the electrode.

    python -m heartbeat.evaluate --role dev              design numbers
    python -m heartbeat.evaluate --role dev --set-policy  also picks and saves the thresholds
    python -m heartbeat.evaluate --role test             the locked births, with thresholds already saved

Every prediction comes from networks that never saw that birth. Seconds of all births are pooled, so a birth
with a long mix-up counts more. `by_birth` and `without_largest` show how much that matters, and the intervals
resample whole births.
"""

from __future__ import annotations

import argparse
import json
import subprocess
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

from .dataset import Second, load
from .reader import runs
from .train import fingerprint, predict, saved

ROOT = Path(__file__).resolve().parents[1]
POLICY = ROOT / "policy.json"
RESULTS = ROOT.parent / "results"

ALARM_BPM = 5
SENSOR_SILENT = 60  # seconds without her pulse after which nothing is confirmed
SLOW = 110
EVENT_SECONDS = 15
EVENT_GAP = 10  # undecided seconds that may lie inside one mix-up
CLEAN = 30  # seconds without a wrong one before a mix-up counts as a fresh start
ANSWER = 19  # an answer is on the screen this long after the start of the second it is about
METHODS = ("Simulated monitor alarm", "Simulated alarm plus 'her sensor is off' reminder", "This model")


def coincidence(o: Second, tolerance: float = ALARM_BPM) -> np.ndarray:
    """A stand-in for the check in today's monitors: both numbers within a few beats in three of four samples.

    Makers use different rules: in the manuals found, one warns at once unless a delay is set, the others wait one to three minutes. This one reacts at once. Waiting longer lowered its catches on the design births.
    """
    return ((np.abs(o.belt - o.mother) <= tolerance) & (o.belt > 0) & (o.mother > 0)).sum(1) >= 3


def mother_age(o: Second, look_ahead: int = 0) -> np.ndarray:
    """Seconds since her sensor last gave a number, allowing for the seconds the answer is delayed anyway."""
    seen = (o.mother > 0).any(1)
    i = np.arange(len(seen))
    last = np.maximum.accumulate(np.where(seen, i, -(10**6)))
    age = i - last
    if look_ahead:
        later = np.concatenate([last[look_ahead:], np.full(min(look_ahead, len(last)), last[-1])])[: len(last)]
        age = np.where(later > i, 0, np.minimum(age, i - np.minimum(later, i)))
    return age


def rate(v: np.ndarray) -> np.ndarray:
    n = (v > 0).sum(1)
    return np.where(n > 0, v.sum(1) / np.maximum(n, 1), 0)


@dataclass
class Scored:
    """The seconds of one recording where the electrode decides whether the screen was right."""

    birth: str
    name: str
    wrong: np.ndarray
    danger: np.ndarray  # the screen looks fine (110 or more) while the baby is under 100
    slow: np.ndarray  # the baby really is under 110 and the screen says so
    p: np.ndarray
    unplugged: np.ndarray
    alarm: np.ndarray
    wider: dict[int, np.ndarray]  # the same alarm with other tolerances
    hers: np.ndarray  # her sensor gives a number in this second
    sensor: np.ndarray
    keep: np.ndarray


def score_rows(role: str, seeds: list[int], kind: str = "") -> list[Scored]:
    """Run each recording through the saved networks that were trained without its birth."""
    rows, nets, made_with = [], {}, fingerprint()
    for o in load((role,)):
        if not o.electrode.any():
            continue
        if o.fold not in nets:
            nets[o.fold] = [saved(f"{role}{o.fold}s{s}{kind}") for s in seeds]
        for _, run in nets[o.fold]:
            if o.birth not in run["births_held"]:
                raise SystemExit(f"{o.name}: its network was trained on this birth. Refusing to score.")
            if run.get("fingerprint", "none" if role == "test" else made_with) != made_with:
                raise SystemExit(f"{run['held']}: this network was trained with another split or other code. Train it again.")
        screen, baby = rate(o.belt), rate(o.electrode)
        wrong = o.truth == 1
        rows.append(
            Scored(
                birth=o.birth,
                name=o.name,
                wrong=wrong,
                danger=wrong & (screen >= SLOW) & (baby > 0) & (baby < 100),
                slow=(o.truth == 0) & (screen > 0) & (screen < SLOW),
                p=np.mean([predict(net, o) for net, _ in nets[o.fold]], 0),
                unplugged=np.mean([predict(net, o, False) for net, _ in nets[o.fold]], 0),
                alarm=coincidence(o),
                wider={t: coincidence(o, t) for t in range(3, 16)},
                hers=(o.mother > 0).any(1),
                sensor=mother_age(o, 15) <= SENSOR_SILENT,
                keep=o.truth >= 0,
            )
        )
    return rows


def verdicts(r: Scored, policy: dict) -> dict[str, tuple[np.ndarray, np.ndarray]]:
    """For each method: seconds it calls 'not the baby', and seconds it refuses to vouch for."""
    flag = r.p > policy["flag"]
    doubt = ~flag & ((r.p > policy["doubt"]) | ~r.sensor)
    none = np.zeros_like(flag)
    return {
        METHODS[0]: (r.alarm, none),
        METHODS[1]: (r.alarm, ~r.alarm & ~r.sensor),
        METHODS[2]: (flag, doubt),
    }


def summary(rows: list[Scored], policy: dict, only: str = "all") -> dict:
    out = {}
    for method in verdicts(rows[0], policy):
        t = dict.fromkeys(("wrong", "flagged", "doubted", "danger", "danger_missed", "right", "right_flagged", "right_doubted", "slow", "slow_flagged"), 0)
        for r in rows:
            flag, doubt = verdicts(r, policy)[method]
            k = r.keep & (r.sensor if only == "sensor on" else ~r.sensor if only == "sensor off" else True)
            w, g = k & r.wrong, k & ~r.wrong
            t["wrong"] += w.sum()
            t["flagged"] += (w & flag).sum()
            t["doubted"] += (w & doubt).sum()
            t["danger"] += (k & r.danger).sum()
            t["danger_missed"] += (k & r.danger & ~flag & ~doubt).sum()
            t["right"] += g.sum()
            t["right_flagged"] += (g & flag).sum()
            t["right_doubted"] += (g & doubt).sum()
            t["slow"] += (k & r.slow).sum()
            t["slow_flagged"] += (k & r.slow & flag).sum()
        share = lambda a, b: float(a / b) if b else float("nan")
        out[method] = {
            "caught": share(t["flagged"], t["wrong"]),
            "cannot_tell": share(t["doubted"], t["wrong"]),
            "false_reassurance": share(t["wrong"] - t["flagged"] - t["doubted"], t["wrong"]),
            "danger_missed": share(t["danger_missed"], t["danger"]),
            "false_flag": share(t["right_flagged"], t["right"]),
            "right_doubted": share(t["right_doubted"], t["right"]),
            "slow_baby_flagged": share(t["slow_flagged"], t["slow"]),
            "minutes": {"wrong": t["wrong"] / 60, "danger": t["danger"] / 60, "right": t["right"] / 60, "slow_baby": t["slow"] / 60},
        }
    return out


def matched(rows: list[Scored], only=lambda r: r.keep) -> list[dict]:
    """Every method may flag the same share of correct seconds, so catching more cannot come from crying wolf more.

    First at the alarm's own share, then at 5%, where the alarm gets the tolerance that catches most without going over.
    """
    cat = lambda f: np.concatenate([f(r)[only(r)] for r in rows])
    p, alarm, wrong, slow = cat(lambda r: r.p), cat(lambda r: r.alarm), cat(lambda r: r.wrong), cat(lambda r: r.slow)
    wider = {t: cat(lambda r: r.wider[t]) for t in rows[0].wider}
    out = []
    for name, budget in (("the alarm's own share", float(alarm[~wrong].mean())), ("5%", 0.05)):
        z = p > np.quantile(p[~wrong], 1 - budget)
        fits = [t for t, a in wider.items() if a[~wrong].mean() <= budget + 1e-9]
        best = max(fits, key=lambda t: wider[t][wrong].mean(), default=None)
        out.append(
            {
                "budget": name,
                "false_flag": budget,
                "alarm_caught": float(alarm[wrong].mean()) if budget != 0.05 else (float(wider[best][wrong].mean()) if best else 0.0),
                "alarm_tolerance": ALARM_BPM if budget != 0.05 else best,
                "model_caught": float(z[wrong].mean()),
                "slow_baby_flagged": float(z[slow].mean()) if slow.any() else None,
                "wrong_minutes": float(wrong.sum() / 60),
            }
        )
    return out


def by_birth(rows: list[Scored]) -> dict:
    """The same main result seen birth by birth, with one threshold for all, to show what pooling hides."""
    p, alarm, wrong = (np.concatenate([f(r)[r.keep] for r in rows]) for f in (lambda r: r.p, lambda r: r.alarm, lambda r: r.wrong))
    cut = np.quantile(p[~wrong], 1 - alarm[~wrong].mean())
    births = []
    for b in sorted({r.birth for r in rows}):
        q, a, w = (np.concatenate([f(r)[r.keep] for r in rows if r.birth == b]) for f in (lambda r: r.p, lambda r: r.alarm, lambda r: r.wrong))
        births.append({"birth": b, "wrong_s": int(w.sum()), "right_s": int((~w).sum()), "model_caught_s": int((q[w] > cut).sum()), "alarm_caught_s": int(a[w].sum()), "model_false_s": int((q[~w] > cut).sum()), "alarm_false_s": int(a[~w].sum())})
    share = lambda rows_, k, n: (sum(x[k] for x in rows_) / t) if (t := sum(x[n] for x in rows_)) else None
    some = [x for x in births if x["wrong_s"] >= 30]
    mostly = [x for x in births if x["wrong_s"] > x["right_s"]]
    rest = [x for x in births if x["wrong_s"] <= x["right_s"]]
    largest = max(births, key=lambda x: x["wrong_s"])
    block = lambda g: {"births": len(g), "wrong_minutes": sum(x["wrong_s"] for x in g) / 60, "model_caught": share(g, "model_caught_s", "wrong_s"), "alarm_caught": share(g, "alarm_caught_s", "wrong_s"), "model_false": share(g, "model_false_s", "right_s"), "alarm_false": share(g, "alarm_false_s", "right_s")}
    return {
        "median_birth": {"births": len(some), "model_caught": float(np.median([x["model_caught_s"] / x["wrong_s"] for x in some])), "alarm_caught": float(np.median([x["alarm_caught_s"] / x["wrong_s"] for x in some]))},
        "mostly_right_births": block(rest),
        "mostly_wrong_births": block(mostly),
        "without_largest": block([x for x in births if x is not largest]),
        "her_sensor_gave_no_number": float(1 - np.concatenate([r.hers[r.keep & r.wrong] for r in rows]).mean()),
        "births": births,
    }


def matched_interval(rows: list[Scored], rounds: int = 1000) -> dict:
    """The main result again with births drawn at random. The model's threshold is set anew in every draw."""
    births = sorted({r.birth for r in rows})
    by = {b: [r for r in rows if r.birth == b] for b in births}
    parts = []
    for b in births:
        cat = lambda f: np.concatenate([f(r)[r.keep] for r in by[b]])
        p, alarm, wrong = cat(lambda r: r.p), cat(lambda r: r.alarm), cat(lambda r: r.wrong)
        parts.append((np.sort(p[~wrong])[::-1], alarm[~wrong].sum(), p[wrong], alarm[wrong].sum()))
    rng, draws = np.random.default_rng(1), []
    for _ in range(rounds):
        pick = [parts[i] for i in rng.integers(0, len(births), len(births))]
        right, wrong = np.concatenate([x[0] for x in pick]), np.concatenate([x[2] for x in pick])
        budget = sum(x[1] for x in pick) / len(right)
        model, alarm = (wrong > np.quantile(right, 1 - budget)).mean(), sum(x[3] for x in pick) / len(wrong)
        draws.append((alarm, model, model - alarm))
    low, high = np.percentile(np.array(draws), [2.5, 97.5], axis=0)
    ahead = {"model": 0, "alarm": 0, "equal": 0}
    cut = np.quantile(np.concatenate([x[0] for x in parts]), 1 - sum(x[1] for x in parts) / sum(len(x[0]) for x in parts))
    for _, _, p, rang in parts:
        if len(p):
            mine = int((p > cut).sum())
            ahead["model" if mine > rang else "alarm" if rang > mine else "equal"] += 1
    return {
        "alarm_caught": [float(low[0]), float(high[0])],
        "model_caught": [float(low[1]), float(high[1])],
        "difference": [float(low[2]), float(high[2])],
        "births_where_more_was_caught_by": ahead,
    }


def mixups(r: Scored) -> list[tuple[int, int]]:
    """Wrong stretches of at least 15 s. Short undecided gaps belong to them, a correct second ends them."""
    out: list[list[int]] = []
    right = np.concatenate([[0], np.cumsum(r.keep & ~r.wrong)])
    for a, b in runs(r.keep & r.wrong):
        if out and a - out[-1][1] <= EVENT_GAP and right[a] == right[out[-1][1]]:
            out[-1][1] = int(b)
        else:
            out.append([int(a), int(b)])
    return [(a, b) for a, b in out if b - a >= EVENT_SECONDS]


def events(rows: list[Scored], policy: dict) -> dict:
    """Caught means flagged for 5 s in a row before it ends. Delay is only measured for mix-ups that start after a clean stretch."""
    out = {m: {"events": 0, "caught": 0, "fresh": 0, "fresh_caught": 0, "delays": []} for m in METHODS}
    for r in rows:
        for a, b in mixups(r):
            before = slice(max(0, a - CLEAN), a)
            fresh = bool(not (r.keep & r.wrong)[before].any() and (r.keep & ~r.wrong)[before].sum() >= 5)
            for m, (flag, _) in verdicts(r, policy).items():
                hit = next((s for s, e in runs(flag[a:b]) if e - s >= 5), None)
                t = out[m]
                t["events"] += 1
                t["caught"] += hit is not None
                t["fresh"] += int(fresh)
                if fresh and hit is not None:
                    t["fresh_caught"] += 1
                    t["delays"].append(int(hit) + 5 + (ANSWER if m == METHODS[2] else 0))
    return {m: {**{k: v[k] for k in ("events", "caught", "fresh", "fresh_caught")}, "median_delay_s": float(np.median(v["delays"])) if v["delays"] else None} for m, v in out.items()}


def bootstrap(rows: list[Scored], policy: dict, only: str = "all", rounds: int = 1000) -> dict:
    births = sorted({r.birth for r in rows})
    by = {b: [r for r in rows if r.birth == b] for b in births}
    keys = ("caught", "false_reassurance", "danger_missed", "false_flag", "right_doubted", "slow_baby_flagged")
    parts = {b: _counts(by[b], policy, only) for b in births}
    rng, draws = np.random.default_rng(1), {}
    for _ in range(rounds):
        total = sum(parts[births[i]] for i in rng.integers(0, len(births), len(births)))
        for m, row in enumerate(total):
            with np.errstate(invalid="ignore", divide="ignore"):
                w, f, d, dg, dm, g, gf, gd, s, sf = row
                draws.setdefault(m, []).append([f / w, (w - f - d) / w, dm / dg, gf / g, gd / g, sf / s])
    names = list(METHODS)
    return {names[m]: {k: [float(x) for x in np.nanquantile(np.array(v)[:, j], [0.025, 0.975])] for j, k in enumerate(keys)} for m, v in draws.items()}


def _counts(rows: list[Scored], policy: dict, only: str) -> np.ndarray:
    out = np.zeros((3, 10))
    for r in rows:
        k = r.keep & (r.sensor if only == "sensor on" else ~r.sensor if only == "sensor off" else True)
        w, g = k & r.wrong, k & ~r.wrong
        for m, (flag, doubt) in enumerate(verdicts(r, policy).values()):
            out[m] += [w.sum(), (w & flag).sum(), (w & doubt).sum(), (k & r.danger).sum(), (k & r.danger & ~flag & ~doubt).sum(), g.sum(), (g & flag).sum(), (g & doubt).sum(), (k & r.slow).sum(), (k & r.slow & flag).sum()]
    return out


def choose_policy(rows: list[Scored]) -> dict:
    """Thresholds from the dev births only: 5% false flags, and a doubt band that costs a further 10% while her sensor is on."""
    p = np.concatenate([r.p[r.keep & ~r.wrong] for r in rows])
    on = np.concatenate([r.p[r.keep & ~r.wrong & r.sensor] for r in rows])
    flag = float(np.quantile(p, 0.95))
    return {"flag": round(flag, 3), "doubt": round(float(np.quantile(on, 1 - (on > flag).mean() - 0.10)), 3), "motherSilent": SENSOR_SILENT}


def compare(before: dict, now: dict, tolerance: float = 0.003) -> None:
    """Every number again, except when and from which commit it was scored. The last digits may differ between computers."""
    worst = 0.0

    def walk(a, b, path: str) -> None:
        nonlocal worst
        if isinstance(a, dict) and isinstance(b, dict) and a.keys() == b.keys():
            for k in a:
                if path or k not in ("revision", "scored_at"):
                    walk(a[k], b[k], f"{path}/{k}")
        elif isinstance(a, list) and isinstance(b, list) and len(a) == len(b):
            for i, (x, y) in enumerate(zip(a, b, strict=True)):
                walk(x, y, f"{path}/{i}")
        elif isinstance(a, float) and isinstance(b, float):
            if not abs(a - b) <= tolerance * (200 if path.endswith("median_delay_s") else 5 if "interval_95" in path else 1):
                raise SystemExit(f"The scores do not match the saved results: {path} was {a}, now {b}")
            worst = max(worst, 0 if path.endswith("median_delay_s") else abs(a - b))
        elif isinstance(a, int) and isinstance(b, int) and "/events/" in path + "/" and abs(a - b) <= 1:
            pass  # one mix-up can fall on either side of the threshold
        elif a != b:
            raise SystemExit(f"The scores do not match the saved results: {path} was {a}, now {b}")

    walk(before, now, "")
    print(f"{now['births']} births scored again, largest difference {100 * worst:.2f} percentage points")


def plain(o):
    """JSON has no word for 'not a number', so shares of nothing become null."""
    if isinstance(o, dict):
        return {k: plain(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [plain(v) for v in o]
    return None if isinstance(o, float) and o != o else o


def revision() -> str:
    try:
        return subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT, capture_output=True, text=True, check=True).stdout.strip()
    except (subprocess.CalledProcessError, FileNotFoundError):
        return "unknown"


def main() -> None:
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("--role", choices=("dev", "test"), required=True)
    a.add_argument("--seeds", default="0")
    a.add_argument("--set-policy", action="store_true")
    a.add_argument("--check", action="store_true", help="score again and compare with the saved results, without writing anything")
    a.add_argument("--short-memory", action="store_true", help="score the comparison network without long memory. Design births only, saved under its own name")
    args = a.parse_args()
    if args.short_memory and args.role != "dev":
        raise SystemExit("The comparison network belongs to the design work. It is not scored on the locked births.")
    if args.role == "test" and (args.set_policy or not POLICY.exists()):
        raise SystemExit("Thresholds are chosen on the dev births only. Run --role dev --set-policy first.")
    rows = score_rows(args.role, [int(s) for s in args.seeds.split(",")], "short" if args.short_memory else "")
    if args.set_policy:
        POLICY.write_text(json.dumps(choose_policy(rows), indent=1) + "\n")
    policy = json.loads(POLICY.read_text()) if POLICY.exists() else choose_policy(rows)
    result = {
        "role": args.role,
        "revision": revision(),
        "scored_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "seeds": args.seeds,
        "policy": policy,
        "births": len({r.birth for r in rows}),
        "births_with_a_mixup": len({r.birth for r in rows if (r.wrong & r.keep).any()}),
        "same_false_flags": matched(rows),
        "same_false_flags_interval_95": matched_interval(rows),
        "same_false_flags_while_her_sensor_gives_a_number": matched(rows, lambda r: r.keep & r.hers),
        "by_birth": by_birth(rows),
        "events": events(rows, policy),
    }
    for only in ("all", "sensor on", "sensor off"):
        result[only] = {"rates": summary(rows, policy, only), "interval_95": bootstrap(rows, policy, only)}
    result = plain(result)
    if args.check:
        compare(json.loads((RESULTS / f"{args.role}.json").read_text()), json.loads(json.dumps(result)))
        same = result["same_false_flags"][0]
        print(f"Wrong seconds found: my AI {100 * same['model_caught']:.0f}%, the simulated alarm {100 * same['alarm_caught']:.0f}%, both with {100 * same['false_flag']:.1f}% false flags")
        return
    RESULTS.mkdir(exist_ok=True)
    (RESULTS / f"{args.role}{'_short_memory' if args.short_memory else ''}.json").write_text(json.dumps(result, indent=1) + "\n")
    with (RESULTS / "scoring_log.txt").open("a") as f:
        f.write(f"{result['scored_at']} {args.role}{' short memory' if args.short_memory else ''} seeds {args.seeds} revision {result['revision']}\n")
    shown = {k: result[k] for k in ("births", "births_with_a_mixup", "policy", "same_false_flags", "same_false_flags_interval_95", "same_false_flags_while_her_sensor_gives_a_number", "events")}
    print(json.dumps({**shown, "by_birth": {k: v for k, v in result["by_birth"].items() if k != "births"}}, indent=1))
    for only in ("all", "sensor on", "sensor off"):
        print(only)
        for m, v in result[only]["rates"].items():
            ci = result[only]["interval_95"][m]
            print("  ", m, {k: "none" if v[k] is None else f"{100 * v[k]:.1f}% ({100 * ci[k][0]:.0f} to {100 * ci[k][1]:.0f})" for k in ci}, {k: round(x, 1) for k, x in v["minutes"].items()} if m == METHODS[2] else "")


if __name__ == "__main__":
    main()
