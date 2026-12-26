"""Anyone can hand in answers, and the measure is the one behind my own result."""

import csv
import json
import re

import numpy as np
import pytest

from heartbeat.benchmark import COLUMNS, FOLDER, TABLE, births, file_of, measure, recordings, report, write_inputs, write_own
from heartbeat.dataset import FS, SPLITS
from heartbeat.evaluate import RESULTS

needs_data = pytest.mark.skipif(not FS.exists(), reason="run `python -m heartbeat.fetch` first")


def stored(role):
    return json.loads((RESULTS / f"{role}.json").read_text())


def test_the_list_holds_every_birth_and_every_contraction_value_is_identical():
    rows = list(csv.DictReader(TABLE.open()))
    known = {b["id"]: b for b in json.loads(SPLITS.read_text())["births"] if b["role"] != "train"}
    assert {r["birth"] for r in rows} == set(known) and len(known) == 75
    assert all(r["identical"] == r["contraction_values_compared"] for r in rows)
    said = (FOLDER / "README.md").read_text()
    assert f"{sum(int(r['identical']) for r in rows):,}" in said and f"all {len(rows)} matches" in said
    for name, role in (("test", "test"), ("design", "dev")):
        wrong = sum(int(r["seconds_wrong"]) for r in rows if r["set"] == name)
        assert wrong / 60 == pytest.approx(stored(role)["same_false_flags"][0]["wrong_minutes"])


@needs_data
def test_the_list_is_what_the_files_say():
    assert [{k: str(v) for k, v in r.items()} for r in births()] == list(csv.DictReader(TABLE.open()))


@needs_data
@pytest.mark.parametrize("role", ["dev", "test"])
def test_my_own_answers_give_my_own_result(role, tmp_path):
    write_own(tmp_path, role)
    got, kept = measure(tmp_path, role), stored(role)
    for a, b in zip(got["same_false_flags"], kept["same_false_flags"], strict=True):
        assert a["model_caught"] == pytest.approx(b["model_caught"], abs=0.003)
        assert a["alarm_caught"] == pytest.approx(b["alarm_caught"], abs=0.001)
    ahead = "births_where_more_was_caught_by"
    assert got["same_false_flags_interval_95"][ahead] == kept["same_false_flags_interval_95"][ahead]
    assert ("how often you ran it on these 50" in report(got, kept, role)) == (role == "test")


@needs_data
def test_the_example_in_the_text_runs(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    assert write_inputs(tmp_path / "inputs", "dev") == 25
    first = file_of(tmp_path / "inputs", recordings("dev")[0].name).read_text().splitlines()
    assert first[0] == ",".join(COLUMNS) and "electrode" not in first[0]
    text = (FOLDER / "README.md").read_text()
    exec(re.search(r"```python\n(.*?)```", text, re.S)[1], {})
    m = measure(tmp_path / "answers", "dev")
    assert f"The method above finds {100 * m['same_false_flags'][0]['model_caught']:.0f}%." in text
    assert "your method       14%" in report(m, stored("dev"), "dev")
    (tmp_path / "answers" / file_of(tmp_path, recordings("dev")[0].name).name).write_text("1\n2\n")
    with pytest.raises(SystemExit, match="one per line"):
        measure(tmp_path / "answers", "dev")


def test_the_table_in_the_text_holds_the_stored_results():
    text = (FOLDER / "README.md").read_text()
    for key, row in (("alarm_caught", "a simulated monitor alarm"), ("model_caught", "Whose Heartbeat\\?")):
        dev, test = (f"{100 * stored(r)['same_false_flags'][0][key]:.0f}%" for r in ("dev", "test"))
        assert re.search(rf"found by {row} \| {dev} \| \**{test}\** \|", text), row
    assert np.isclose(stored("test")["by_birth"]["her_sensor_gave_no_number"], 0.5, atol=0.01)
