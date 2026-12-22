"""Score the model and its baselines against the electrode.

    python -m heartbeat.evaluate --role dev              design numbers
    python -m heartbeat.evaluate --role dev --set-policy  also picks and saves the thresholds
    python -m heartbeat.evaluate --role test             the locked births, with thresholds already saved

Every prediction comes from networks that never saw that birth. Seconds of all births are pooled, so long
recordings count more. The intervals resample whole births, which shows how much a few of them matter.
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
from .train import predict, saved

ROOT = Path(__file__).resolve().parents[1]
POLICY = ROOT / "policy.json"
RESULTS = ROOT.parent / "results"

ALARM_BPM = 5
MOTHER_LAGS = (5, 12)
SENSOR_SILENT = 60  # seconds without her pulse after which nothing is confirmed
SLOW = 110
EVENT_SECONDS = 15


def coincidence(o: Second, tolerance: float = ALARM_BPM) -> np.ndarray:
    """The check in today's monitors. Both sensor delays are tried, which favours this baseline."""
    out = np.zeros(len(o.toco), bool)
    for lag in MOTHER_LAGS:
        hers = np.concatenate([o.mother[lag:], np.zeros((lag, o.mother.shape[1]), np.float32)])
        out |= ((np.abs(o.belt - hers) <= tolerance) & (o.belt > 0) & (hers > 0)).sum(1) >= 3
    return out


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
    sensor: np.ndarray
    keep: np.ndarray


def score_rows(role: str, seeds: list[int]) -> list[Scored]:
    """Run each recording through the saved networks that were trained without its birth."""
    rows, nets = [], {}
    for o in load((role,)):
        if not o.electrode.any():
            continue
        if o.fold not in nets:
            nets[o.fold] = [saved(f"{role}{o.fold}s{s}") for s in seeds]
        for _, run in nets[o.fold]:
            if o.birth not in run["births_held"]:
                raise SystemExit(f"{o.name}: its network was trained on this birth. Refusing to score.")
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
        "Alarm in today's monitors": (r.alarm, none),
        "Alarm plus 'her sensor is off' reminder": (r.alarm, ~r.alarm & ~r.sensor),
        "This model": (flag, doubt),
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


def matched(rows: list[Scored], extra: tuple[float, ...] = (0.05,)) -> list[dict]:
    """Same false-flag share for everyone, so catching more cannot come from crying wolf more."""
    cat = lambda f: np.concatenate([f(r)[r.keep] for r in rows])
    p, alarm, wrong, slow = cat(lambda r: r.p), cat(lambda r: r.alarm), cat(lambda r: r.wrong), cat(lambda r: r.slow)
    own = float(alarm[~wrong].mean())
    out = []
    for budget in (own, *extra):
        z = p > np.quantile(p[~wrong], 1 - budget)
        out.append({"false_flag": budget, "alarm_caught": float(alarm[wrong].mean()) if budget == own else None, "model_caught": float(z[wrong].mean()), "slow_baby_flagged": float(z[slow].mean())})
    return out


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


def events(rows: list[Scored], policy: dict) -> dict:
    """Mix-ups of at least 15 s. Caught means flagged for 5 s in a row before it ends."""
    out = {m: {"events": 0, "caught": 0, "delays": []} for m in verdicts(rows[0], policy)}
    for r in rows:
        for a, b in runs(r.wrong):
            if b - a < EVENT_SECONDS:
                continue
            for m, (flag, _) in verdicts(r, policy).items():
                out[m]["events"] += 1
                hit = next((s for s, e in runs(flag[a:b]) if e - s >= 5), None)
                if hit is not None:
                    out[m]["caught"] += 1
                    out[m]["delays"].append(int(hit))
    return {m: {"events": v["events"], "caught": v["caught"], "median_delay_s": float(np.median(v["delays"])) if v["delays"] else None} for m, v in out.items()}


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
    names = list(verdicts(rows[0], policy))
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
    """Scores are recomputed on the CPU, so the last digits may differ from the saved run."""
    worst = 0.0
    for only in ("all", "sensor on", "sensor off"):
        for method, rates in before[only]["rates"].items():
            for key, value in rates.items():
                again = now[only]["rates"][method][key]
                if key == "minutes":
                    continue
                if (value is None) != (again is None):
                    raise SystemExit(f"{method}, {only}: {key} exists in one run only")
                worst = max(worst, abs(value - again) if value is not None else 0)
    for a, b in zip(before["same_false_flags"], now["same_false_flags"], strict=True):
        worst = max(worst, abs(a["model_caught"] - b["model_caught"]))
    if before["births"] != now["births"] or before["policy"] != now["policy"] or worst > tolerance:
        raise SystemExit(f"The scores do not match the saved results. Largest difference {worst:.4f}")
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
    args = a.parse_args()
    if args.role == "test" and (args.set_policy or not POLICY.exists()):
        raise SystemExit("Thresholds are chosen on the dev births only. Run --role dev --set-policy first.")
    rows = score_rows(args.role, [int(s) for s in args.seeds.split(",")])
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
        "events": events(rows, policy),
    }
    for only in ("all", "sensor on", "sensor off"):
        result[only] = {"rates": summary(rows, policy, only), "interval_95": bootstrap(rows, policy, only)}
    result = plain(result)
    if args.check:
        compare(json.loads((RESULTS / f"{args.role}.json").read_text()), json.loads(json.dumps(result)))
        return
    RESULTS.mkdir(exist_ok=True)
    (RESULTS / f"{args.role}.json").write_text(json.dumps(result, indent=1) + "\n")
    with (RESULTS / "scoring_log.txt").open("a") as f:
        f.write(f"{result['scored_at']} {args.role} seeds {args.seeds} revision {result['revision']}\n")
    print(json.dumps({k: result[k] for k in ("births", "births_with_a_mixup", "policy", "same_false_flags", "same_false_flags_interval_95", "events")}, indent=1))
    for only in ("all", "sensor on", "sensor off"):
        print(only)
        for m, v in result[only]["rates"].items():
            ci = result[only]["interval_95"][m]
            print("  ", m, {k: "none" if v[k] is None else f"{100 * v[k]:.1f}% ({100 * ci[k][0]:.0f} to {100 * ci[k][1]:.0f})" for k in ci}, {k: round(x, 1) for k, x in v["minutes"].items()} if m == "This model" else "")


if __name__ == "__main__":
    main()
