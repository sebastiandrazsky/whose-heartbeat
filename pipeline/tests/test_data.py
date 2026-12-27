import json

import numpy as np
import pytest

from heartbeat.dataset import FS, SPLITS, belt_path, load, steady, truth_from_electrode
from heartbeat.export import WEB
from heartbeat.library import second_stage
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


def windows(belt: np.ndarray, step: int, size: int = 120) -> np.ndarray:
    """A number for every 30 s of raw belt signal with enough happening in it, starting every `step` samples.

    The number does not depend on where in the file the stretch is: a rolling hash modulo 2**64.
    """
    v = np.round(belt * 4).astype(np.uint64)
    base = 0x9E3779B97F4A7C15 | 1
    up = np.cumprod(np.r_[np.uint64(1), np.full(len(v), base, np.uint64)])
    down = np.cumprod(np.r_[np.uint64(1), np.full(len(v), pow(base, -1, 2**64), np.uint64)])
    sums = lambda x: np.r_[x.dtype.type(0), np.cumsum(x)]
    total, seen, moves = sums(v * up[:-1]), sums((v > 0).astype(np.int64)), sums((np.diff(v, prepend=v[:1]) != 0).astype(np.int64))
    i = np.arange(0, len(v) - size + 1, step)
    lively = (seen[i + size] - seen[i] > 0.8 * size) & (moves[i + size] - moves[i] > 25)
    return ((total[i + size] - total[i]) * down[i])[lively]


@needs_data
def test_no_stretch_of_signal_is_counted_twice_or_crosses_from_training_into_a_test():
    """Compares belt signal at every time shift, because one copy in the public set starts later or has no mother's pulse."""
    owner: dict[int, tuple[str, str, str]] = {}
    files = [(b["id"], b["role"], name) for b in splits()["births"] for name in b["belt"]]
    raw = {name: read(belt_path(name)).belt for _, _, name in files}
    for birth, role, name in files:
        for key in windows(raw[name], 120).tolist():
            owner.setdefault(key, (birth, role, name))
    keys = np.array(sorted(owner), np.uint64)
    for birth, role, name in files:
        found = windows(raw[name], 1)
        for key in set(found[np.isin(found, keys)].tolist()):
            other = owner[key]
            if other[2] != name:
                assert other[0] == birth and role == "train", f"{name} ({birth}, {role}) repeats {other}"


def test_the_search_finds_a_shifted_copy():
    rng = np.random.default_rng(0)
    one = 140 + np.cumsum(rng.normal(0, 0.4, 2000)).round(2)
    other = np.r_[rng.normal(150, 5, 333), one[500:1500], rng.normal(150, 5, 77)]
    assert np.isin(windows(one, 120), windows(other, 1)).sum() >= 6
    assert not np.isin(windows(one, 120), windows(rng.normal(150, 5, 2000), 1)).any()


def test_short_scraps_of_electrode_do_not_decide():
    e = np.concatenate([np.full(40, 140.0), np.full(12, 60.0), np.zeros(8), np.full(12, 150.0), np.zeros(8)]).reshape(-1, 4)
    out = steady(e).ravel()
    assert (out[:40] == 140).all() and (out[40:] == 0).all()


@needs_data
def test_the_stage_of_labour_on_the_site_is_the_one_in_the_dataset():
    site = json.loads((WEB / "public" / "data" / "library.json").read_text())["clips"]
    stage = second_stage(FS / "expertAnnotations.mat")
    assert {c["file"]: c["secondStage"] for c in site} == {c["file"]: stage.get(c["file"]) for c in site}
    assert sum(c["secondStage"] is not None for c in site) == 8
    for c in site:
        assert c["secondStage"] is None or 0 < c["secondStage"] < c["seconds"]
