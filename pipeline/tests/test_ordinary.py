"""The counts in results/ordinary.json are what the stored test result and the design births give, and no locked birth is opened for them."""

import json
from types import SimpleNamespace

import numpy as np
import pytest

from heartbeat import dataset, ordinary
from heartbeat.dataset import FS, SPLITS
from heartbeat.evaluate import ANSWER, RESULTS, compare, plain

needs_data = pytest.mark.skipif(not FS.exists(), reason="run `python -m heartbeat.fetch` first")


def stored(name):
    return json.loads((RESULTS / f"{name}.json").read_text())


def test_the_groups_of_the_locked_births_come_from_the_stored_result():
    test, kept = stored("test"), stored("ordinary")
    births, groups = test["by_birth"]["births"], kept["locked births"]
    share = lambda b: b["wrong_s"] / (b["wrong_s"] + b["right_s"])
    for name, low, high in (("under 5%", 0, 0.05), ("5 to 30%", 0.05, 0.3), ("30% or more", 0.3, 2), ("all", 0, 2)):
        some, g = [b for b in births if low <= share(b) < high], groups[name]
        total = lambda k: sum(b[k] for b in some)
        assert [g["births"], g["wrong_seconds"], g["right_seconds"]] == [len(some), total("wrong_s"), total("right_s")]
        assert g["model_caught"] == total("model_caught_s") / total("wrong_s")
        assert g["alarm_caught"] == total("alarm_caught_s") / total("wrong_s")
        assert g["model_false"] == total("model_false_s") / total("right_s")
        assert g["alarm_false"] == total("alarm_false_s") / total("right_s")
        assert g["share_of_all_wrong_seconds"] == total("wrong_s") / sum(b["wrong_s"] for b in births)
        assert g["share_of_all_the_model_caught"] == total("model_caught_s") / sum(b["model_caught_s"] for b in births)
    main, second = test["same_false_flags"]
    assert [groups["all"][k] for k in ("births", "model_caught", "alarm_caught")] == [test["births"], main["model_caught"], main["alarm_caught"]]
    assert kept["locked births, up to 5% false flags"] == second and second["false_flag"] == 0.05


def test_the_stretches_and_the_seconds_are_those_of_the_scored_design_births():
    kept, dev = stored("ordinary"), stored("dev")
    came, mine = kept["design births, when the answer to a caught stretch came"], dev["events"]["This model"]
    every, fresh = came["all"], came["after 30 seconds without a wrong number"]
    assert [every["stretches"], every["caught"], fresh["stretches"], fresh["caught"]] == [mine[k] for k in ("events", "caught", "fresh", "fresh_caught")]
    assert fresh["answered_after_the_end"] <= every["answered_after_the_end"] <= every["caught"]
    # No delay in the stored results can be shorter than this one, and half of them are not longer.
    assert came["shortest_delay_s"] == ordinary.ROW + ANSWER == stored("test")["events"]["This model"]["median_delay_s"]
    low, high = kept["design births, wrong seconds by the number on the screen"].values()
    main, seconds = dev["same_false_flags"][0], low["wrong_seconds"] + high["wrong_seconds"]
    assert seconds == round(main["wrong_minutes"] * 60) and low["share_of_wrong"] + high["share_of_wrong"] == pytest.approx(1)
    for who in ("model_caught", "alarm_caught"):
        assert (low[who] * low["wrong_seconds"] + high[who] * high["wrong_seconds"]) / seconds == pytest.approx(main[who])
    for some in (low, high):
        assert some["share_of_all_the_model_caught"] == pytest.approx(some["model_caught"] * some["wrong_seconds"] / seconds / main["model_caught"])


def test_the_dangerous_seconds_are_those_of_the_scored_design_births():
    kept, rates = stored("ordinary")["design births, a normal number over a slow heart"], stored("dev")["all"]["rates"]
    for method, r in rates.items():
        t = kept[method]
        assert t["flagged_seconds"] + t["cannot_tell_seconds"] + t["passed_seconds"] == kept["seconds"] == round(r["minutes"]["danger"] * 60)
        assert t["passed"] == pytest.approx(r["danger_missed"]) and t["flagged"] + t["cannot_tell"] + t["passed"] == pytest.approx(1)


def test_a_dangerous_second_is_flagged_or_open_or_passed():
    four = lambda v: np.repeat(np.asarray(v, float)[:, None], 4, 1)
    #      flagged, can't tell, passed, the baby not slow, a low number, not judged
    o = SimpleNamespace(name="x", belt=four([130, 130, 130, 130, 105, 130]), electrode=four([70, 70, 70, 105, 70, 70]), mother=four([90] * 6), truth=np.array([1, 1, 1, 1, 1, -1]))
    now = ordinary.dangerous([o], {"x": np.array([0.9, 0.4, 0.1, 0.9, 0.9, 0.9])}, {"flag": 0.5, "doubt": 0.3})
    assert now["seconds"] == 3
    assert [now["This model"][k] for k in ("flagged_seconds", "cannot_tell_seconds", "passed_seconds")] == [1, 1, 1]
    assert now["Simulated monitor alarm"]["passed"] == 1


def test_an_answer_that_comes_after_a_short_stretch_is_counted_as_late():
    late = lambda length: ordinary.in_time([SimpleNamespace(name="x", truth=np.r_[np.zeros(40), np.ones(length), np.zeros(40)])], {"x": np.ones(length + 80)}, {"flag": 0.5})["all"]
    assert late(23) == {"stretches": 1, "caught": 1, "answered_after_the_end": 1}
    assert late(24) == {"stretches": 1, "caught": 1, "answered_after_the_end": 0}


def test_the_line_across_a_gap_covers_only_seconds_without_a_number_from_her_sensor():
    """The page calls these seconds a part of the row "Her sensor gives no number"."""
    four = lambda v: np.repeat(np.asarray(v, float)[:, None], 4, 1)
    gap = lambda silent, off: ordinary.across(
        SimpleNamespace(
            mother=four([0] * 5 + [80] * 5 + [0] * silent + [100] * 5 + [0] * 5),
            belt=four([80] * 10 + list(np.linspace(80, 100, silent + 2)[1:-1] + off) + [100] * 10),
            truth=np.zeros(silent + 20),
        )
    )
    inside = lambda silent: [10 <= i < 10 + silent for i in range(silent + 20)]
    assert gap(300, 9.9).tolist() == gap(300, -9.9).tolist() == inside(300)
    assert not gap(300, 10.1).any() and not gap(301, 0).any()


@needs_data
def test_the_design_births_give_the_stored_counts_and_no_locked_birth_is_opened(monkeypatch):
    names = lambda role: {n for b in json.loads(SPLITS.read_text())["births"] if b["role"] == role for n in [*b["belt"], *(e[0] for links in b["electrode"].values() for e in links)]}
    opened, read = set(), dataset.read
    monkeypatch.setattr(dataset, "read", lambda path: (opened.add(path.name), read(path))[1])
    now, kept = json.loads(json.dumps(plain(ordinary.design()))), stored("ordinary")
    assert opened and opened <= names("dev") and not opened & names("test")
    compare({"births": 25} | {k: kept[k] for k in now}, {"births": 25} | now)
