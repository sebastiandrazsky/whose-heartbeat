import json

from heartbeat import slow
from heartbeat.evaluate import METHODS, POLICY, RESULTS, score_rows
from test_ordinary import needs_data

stored = lambda name: json.loads((RESULTS / f"{name}.json").read_text())
STORED, ROLES = stored("slow_hearts"), {"design births": "dev", "locked births": "test"}


def test_the_flagged_share_is_the_one_the_scoring_stored():
    for births, role in ROLES.items():
        for method in METHODS:
            kept = stored(role)["all"]["rates"][method]
            assert abs(STORED[births][method]["flagged"] - kept["slow_baby_flagged"]) < 1e-9, (births, method)
            assert abs(STORED[births]["seconds"] / 60 - kept["minutes"]["slow_baby"]) < 1e-9


def test_every_second_has_exactly_one_answer():
    for births in ROLES:
        for method in METHODS:
            t = STORED[births][method]
            assert t["flagged_seconds"] + t["cannot_tell_seconds"] + t["passed_seconds"] == STORED[births]["seconds"]


@needs_data
def test_the_design_births_give_the_stored_answers():
    now = slow.answers(score_rows("dev", [0]), json.loads(POLICY.read_text()))
    assert all(abs(now[m]["cannot_tell_seconds"] - STORED["design births"][m]["cannot_tell_seconds"]) <= 2 for m in METHODS)
