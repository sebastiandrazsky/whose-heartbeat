import json

import numpy as np
import pytest

from heartbeat.dataset import SPLITS, FS, load, truth_from_electrode
from heartbeat.reader import drop_holds, label_vector, read, runs

needs_data = pytest.mark.skipif(not FS.exists(), reason="run `python -m heartbeat.fetch` first")


def splits():
    return json.loads(SPLITS.read_text())


def test_runs():
    assert runs(np.array([0, 1, 1, 0, 1], bool)).tolist() == [[1, 3], [4, 5]]


def test_drop_holds_removes_frozen_values_only():
    x = np.r_[140.0, np.full(20, 141.0), 142.0, 143.0]
    out = drop_holds(x)
    assert (out[2:21] == 0).all() and out[0] == 140 and out[-1] == 143
    assert (drop_holds(np.array([140.0, 140.0, 141.0])) > 0).all()


def test_truth_needs_three_of_four_samples():
    belt = np.array([[150, 150, 150, 150], [150, 150, 0, 0], [150, 150, 150, 150], [150, 150, 150, 150]], float)
    baby = np.array([[80, 80, 80, 80], [80, 80, 80, 80], [149, 151, 152, 150], [138, 138, 138, 138]], float)
    assert truth_from_electrode(belt, baby).tolist() == [1, -1, 0, -1]


def test_label_vector_uses_one_based_inclusive_periods():
    y = label_vector({"true": np.array([[1, 2]]), "false": np.array([[4, 4]])}, 5)
    assert y.tolist() == [0, 0, -1, 1, -1]


def test_no_birth_file_or_electrode_is_shared_between_roles():
    seen: dict[str, str] = {}
    for b in splits()["births"]:
        for name in [*b["belt"], *(e[0] for links in b["electrode"].values() for e in links)]:
            assert seen.setdefault(name, b["id"]) == b["id"], name


def test_authors_test_folders_are_never_used():
    for b in splits()["births"]:
        for name in [*b["belt"], *(e[0] for links in b["electrode"].values() for e in links)]:
            assert "Test" not in name


@needs_data
def test_mothers_steady_reading_is_kept():
    for o in load(("dev",))[:6]:
        raw = read(FS / "DopMHR" / ("Train" if "Train" in o.name else "Val") / o.name).mother
        assert np.array_equal(o.mother.ravel(), raw[: o.mother.size].astype(np.float32))


@needs_data
def test_no_recording_is_counted_twice():
    seen = set()
    for o in load(("dev", "test")):
        key = o.belt[: 600].tobytes() + o.mother[: 600].tobytes()
        assert key not in seen, o.name
        seen.add(key)
