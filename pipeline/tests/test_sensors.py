import json

import numpy as np

from heartbeat import dataset, sensors
from heartbeat.dataset import SPLITS
from heartbeat.evaluate import RESULTS
from test_ordinary import needs_data

STORED = json.loads((RESULTS / "sensors.json").read_text())["design births"]


def test_every_line_raises_as_many_false_flags_as_the_alarm():
    for name in sensors.INPUTS:
        assert abs(STORED[name]["false_flag"] - STORED["alarm"]["false_flag"]) < 0.001, name


def test_with_everything_it_is_the_result_of_the_design_births():
    kept = json.loads((RESULTS / "dev.json").read_text())["same_false_flags"][0]
    assert abs(STORED["everything"]["found"] - kept["model_caught"]) < 0.003
    assert abs(STORED["alarm"]["found"] - kept["alarm_caught"]) < 1e-9


def test_the_page_may_say_that_her_pulse_matters_most():
    """The range of the loss without her pulse lies below zero, the one without the contractions includes it."""
    assert STORED["without mother"]["minus_everything_95"][1] < 0
    low, high = STORED["without toco"]["minus_everything_95"]
    assert low < 0 < high


def test_the_threshold_flags_the_share_of_the_alarm():
    wrong, alarm = np.r_[np.ones(10, bool), np.zeros(100, bool)], np.r_[np.zeros(10, bool), np.arange(100) < 5]
    share, false = sensors.found(np.r_[np.full(5, 200.0), np.zeros(5), np.arange(100.0)], alarm, wrong)
    assert share == 0.5 and false == 0.05


@needs_data
def test_the_design_births_give_the_stored_shares_and_no_locked_birth_is_opened(monkeypatch):
    names = lambda role: {n for b in json.loads(SPLITS.read_text())["births"] if b["role"] == role for n in [*b["belt"], *(e[0] for links in b["electrode"].values() for e in links)]}
    opened, read = set(), dataset.read
    monkeypatch.setattr(dataset, "read", lambda path: (opened.add(path.name), read(path))[1])
    monkeypatch.setattr(sensors, "ROUNDS", 2)
    now = sensors.design()
    assert opened and opened <= names("dev") and not opened & names("test")
    for name in sensors.INPUTS:
        assert abs(now[name]["found"] - STORED[name]["found"]) < 0.003, name
