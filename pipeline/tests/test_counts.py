"""The counts in results/counts.json are what the recorded numbers give, and they agree with the scored results where both count the same."""

import json

import pytest

from heartbeat.counts import cleared, reminder
from heartbeat.dataset import FS
from heartbeat.evaluate import RESULTS
from heartbeat.model import DELAY

needs_data = pytest.mark.skipif(not FS.exists(), reason="run `python -m heartbeat.fetch` first")


def stored(name):
    return json.loads((RESULTS / f"{name}.json").read_text())


@needs_data
def test_the_reminder_as_scored_and_as_described():
    kept = stored("counts")["design births, alarm with reminder"]
    assert reminder(DELAY) == kept["as scored"]
    assert reminder(0) == kept["on until her sensor returns"]


@needs_data
def test_the_blocks_the_alarm_clears():
    kept = stored("counts")["design births, blocks the alarm clears"]
    assert cleared(True) == kept["as scored"] == stored("experiments")["five_minute_record"]["alarm"]["told apart"]
    assert cleared(False) == kept["until her sensor was silent for a minute"]
