"""The browser test compares with a fixture. It holds what the shipped networks answer here, and the shipped networks are the saved ones."""

import json

import numpy as np

from heartbeat.export import SHIPPED, WEB, pack, shipped_answers
from heartbeat.train import saved

FIXTURES = WEB / "test" / "fixtures"


def test_the_stored_answers_on_the_design_birth_are_those_of_the_shipped_networks():
    now, kept = shipped_answers(FIXTURES / "design-birth.fhrm"), json.loads((FIXTURES / "shipped.json").read_text())
    assert tuple(kept) == SHIPPED == tuple(now)
    for name in SHIPPED:
        assert np.allclose(now[name], kept[name], atol=1e-4), name


def test_the_site_ships_the_saved_networks():
    manifest, weights = pack([saved(name)[0] for name in SHIPPED])
    data = WEB / "public" / "data"
    assert manifest == json.loads((data / "model.json").read_text()) and weights == (data / "model.bin").read_bytes()
