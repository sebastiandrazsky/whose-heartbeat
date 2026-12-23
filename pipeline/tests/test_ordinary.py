"""The counts in results/ordinary.json are what the stored test result and the design births give, and no locked birth is opened for them."""

import json

import pytest

from heartbeat import dataset, ordinary
from heartbeat.dataset import FS, SPLITS
from heartbeat.evaluate import RESULTS, compare, plain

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


@needs_data
def test_the_design_births_give_the_stored_counts_and_no_locked_birth_is_opened(monkeypatch):
    names = lambda role: {n for b in json.loads(SPLITS.read_text())["births"] if b["role"] == role for n in [*b["belt"], *(e[0] for links in b["electrode"].values() for e in links)]}
    opened, read = set(), dataset.read
    monkeypatch.setattr(dataset, "read", lambda path: (opened.add(path.name), read(path))[1])
    now, kept = json.loads(json.dumps(plain(ordinary.design()))), stored("ordinary")
    assert opened and opened <= names("dev") and not opened & names("test")
    compare({"births": 25} | {k: kept[k] for k in now}, {"births": 25} | now)
