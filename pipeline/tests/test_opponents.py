"""The rule that looks both ways does what its description says, and the stored figures of all opponents belong together."""

import json
from types import SimpleNamespace

import numpy as np
import pytest

from heartbeat.evaluate import RESULTS
from heartbeat.opponents import BOTH_WAYS, NEVER, bridged, rule_both_ways, share, without_the_scored_birth

four = lambda v: np.repeat(np.asarray(v, float)[:, None], 4, 1)


def test_only_a_gap_that_is_short_enough_gets_a_line():
    v = np.array([0, 80, 0, 0, 0, 100, 0, 0], float)
    assert bridged(v, 3).tolist() == [0, 80, 85, 90, 95, 100, 0, 0]  # nothing before her first or after her last number
    assert bridged(v, 2).tolist() == bridged(v, 0).tolist() == v.tolist()
    assert bridged(np.zeros(3), 60).tolist() == [0, 0, 0]


def test_the_rule_averages_the_distance_before_and_after():
    o = SimpleNamespace(belt=four([90, 90, 100, 0, 120]), mother=four([80, 0, 90, 90, 90]))
    # The distances are 10, unknown (or 5 with the line), 10, unknown and 30.
    assert rule_both_ways(o, 1, 0).tolist() == [-10, -10, -10, -20, -30]
    assert rule_both_ways(o, 1, 1).tolist() == pytest.approx([-7.5, -25 / 3, -7.5, -20, -30])
    assert rule_both_ways(o, 9, 0).tolist() == pytest.approx([-50 / 3] * 5)  # a window longer than the recording


def test_without_a_number_of_hers_the_rule_says_nothing():
    o = SimpleNamespace(belt=four([90] * 5), mother=four([80, 0, 0, 0, 0]))
    assert rule_both_ways(o, 1, 300).tolist() == [-10, -10, NEVER, NEVER, NEVER]


def test_the_scored_birth_has_no_say_in_its_setting():
    birth, wrong, alarm = np.repeat(["a", "b", "c"], 4), np.tile([True, False, False, False], 3), np.tile([True, True, False, False], 3)
    good, bad = np.array([9.0, 1, 1, 1]), np.array([0.0, 1, 1, 1])
    only_a, not_a = np.r_[good, bad, bad], np.r_[bad, good, good]
    score, chosen = without_the_scored_birth([only_a, not_a], birth, wrong, alarm)
    assert chosen["a"] == 1 and score[0] == 0  # the setting that is best in a alone is not used for a
    assert share(score, wrong, 0.1) < 1


def test_the_stored_figures_belong_together():
    kept, dev = (json.loads((RESULTS / f"{n}.json").read_text()) for n in ("opponents", "dev"))
    ours = kept["looking_both_ways"]
    assert kept["role"] == "dev" and ours["births"] == kept["births"] == dev["births"] == 25
    assert len(ours["tried"]) == np.prod([len(v) for v in BOTH_WAYS.values()])
    for old, new, scored in zip(kept["same_false_flags"], ours["same_false_flags"], dev["same_false_flags"], strict=True):
        assert new["false_flag"] == pytest.approx(old["false_flag"]) == scored["false_flag"]
        assert new["caught"]["This model"] == pytest.approx(old["caught"]["This model"]) == pytest.approx(scored["model_caught"])
    assert ours["same_false_flags"][0]["caught"]["Rule that looks both ways"] == max(t["caught"] for t in ours["tried"])
    assert sum(s["births"] for s in ours["settings_chosen_without_the_scored_birth"]) == ours["births"]
