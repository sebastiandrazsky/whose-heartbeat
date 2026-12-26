"""What was counted on the locked births after the test is the same result taken apart. The parts have to add up to results/test.json."""

import json

import pytest

from heartbeat.evaluate import RESULTS
from heartbeat.opponents import TREES


def stored(name):
    return json.loads((RESULTS / f"{name}.json").read_text())


def part(name):
    return stored("ordinary_test")[f"locked births, {name}"]


def test_the_wrong_seconds_by_number_are_those_of_the_one_scoring():
    main, births = stored("test")["same_false_flags"][0], stored("test")["by_birth"]["births"]
    low, high = part("wrong seconds by the number on the screen").values()
    seconds = low["wrong_seconds"] + high["wrong_seconds"]
    assert seconds == sum(b["wrong_s"] for b in births) and low["share_of_wrong"] + high["share_of_wrong"] == pytest.approx(1)
    for who in ("model_caught", "alarm_caught"):
        assert (low[who] * low["wrong_seconds"] + high[who] * high["wrong_seconds"]) / seconds == pytest.approx(main[who])
    for some in (low, high):
        assert some["share_of_all_the_model_caught"] == pytest.approx(some["model_caught"] * some["wrong_seconds"] / seconds / main["model_caught"])


def test_the_stretches_and_the_dangerous_seconds_are_those_of_the_one_scoring():
    test = stored("test")
    mine, came = test["events"]["This model"], part("when the answer to a caught stretch came")
    every, fresh = came["all"], came["after 30 seconds without a wrong number"]
    assert [every["stretches"], every["caught"], fresh["stretches"], fresh["caught"]] == [mine[k] for k in ("events", "caught", "fresh", "fresh_caught")]
    kept = part("a normal number over a slow heart")
    for method, r in test["all"]["rates"].items():
        t = kept[method]
        assert t["flagged_seconds"] + t["cannot_tell_seconds"] + t["passed_seconds"] == kept["seconds"] == round(r["minutes"]["danger"] * 60)
        assert t["passed"] == pytest.approx(r["danger_missed"])


def test_the_list_adds_up_over_the_groups_of_births():
    groups = dict(part("moments on the list"))
    every = groups.pop("all")
    assert every["births"] == stored("test")["births"]
    for k in ("births", "moments", "checked", "real", "never_wrong"):
        assert every[k] == sum(g[k] for g in groups.values())
    assert {n: g["births"] for n, g in groups.items()} == {n: g["births"] for n, g in stored("ordinary")["locked births"].items() if n != "all"}


def test_the_other_methods_were_measured_against_the_same_result():
    later, test, before = stored("opponents_test"), stored("test"), stored("opponents")
    assert later["births"] == test["births"]
    # Nothing was picked on the locked births: both settings are the ones chosen on the design births.
    assert later["settings"]["rule"] == before["settings"]["rule"] and later["settings"]["trees"] == TREES[before["settings"]["trees"]]
    for a, b in zip(later["same_false_flags"], test["same_false_flags"], strict=True):
        assert a["false_flag"] == pytest.approx(b["false_flag"]) and a["caught"]["This model"] == pytest.approx(b["model_caught"])
