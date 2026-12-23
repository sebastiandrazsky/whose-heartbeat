"""Write what the browser needs: `model.bin` with one network after another, and `model.json` describing it."""

from __future__ import annotations

import json
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import torch

from .model import CHANNELS, DELAY, DILATIONS, GROUPS, WIDTH, MixupNet

WEB = Path(__file__).resolve().parents[2] / "web"
SHIPPED = (*(f"test{f}s0" for f in range(5)), "alls0")  # in the order of model.bin: one for each group of test births, and the one for a visitor's own file


def pack(nets: list[MixupNet]) -> tuple[dict, bytes]:
    tensors, offset, blocks = [], 0, []
    for i, net in enumerate(nets):
        state = {k: v.detach().cpu().numpy().astype("<f4") for k, v in net.state_dict().items()}
        if i == 0:
            for name, value in state.items():
                tensors.append({"name": name, "shape": list(value.shape), "offset": offset})
                offset += value.size
        blocks += [state[t["name"]].tobytes() for t in tensors]
    manifest = {"width": WIDTH, "groups": GROUPS, "dilations": list(DILATIONS), "delay": DELAY, "channels": CHANNELS, "tensors": tensors, "stride": offset, "count": len(nets)}
    return manifest, b"".join(blocks)


def parity_fixture(folder: Path) -> None:
    """A made-up recording and an untrained network. Only used to check that Python and the browser compute the same."""
    from .model import features

    rng = np.random.default_rng(7)
    torch.manual_seed(7)
    n = 900
    belt = (140 + 12 * np.sin(np.arange(n * 4) / 90) + rng.normal(0, 1.5, n * 4)).reshape(n, 4).round(2)
    mother = (88 + 5 * np.sin(np.arange(n * 4) / 300)).reshape(n, 4).round()
    toco = (20 + 18 * np.sin(np.arange(n) / 40)).round(1)
    belt[200:260] = mother[205:265]
    belt[400:430] = 0
    belt[500, 1:3] = 0
    mother[300:520] = 0
    mother[:12] = 0
    net = MixupNet().eval()
    with torch.no_grad():
        x = features(*(torch.tensor(v, dtype=torch.float32)[None] for v in (belt, mother, toco)))
        p = torch.sigmoid(net(x))[0].numpy()
    manifest, weights = pack([net])
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "parity.bin").write_bytes(weights)
    rows = [0, 3, 13, 199, 205, 230, 299, 330, 415, 431, 500, 530, 700, 899]
    (folder / "parity.json").write_text(
        json.dumps(
            {
                "manifest": manifest,
                "belt": belt.ravel().round(4).tolist(),
                "mother": mother.ravel().tolist(),
                "toco": toco.tolist(),
                "rows": rows,
                "features": [[round(float(v), 6) for v in x[0, r]] for r in rows],
                "p": [round(float(v), 7) for v in p],
            }
        )
    )


def shipped_answers(recording: Path) -> dict[str, list[float]]:
    """What the six networks of the site say about each second of one recording, computed here. The browser has to give the same."""
    from .reader import HZ, drop_holds, read
    from .train import predict, saved

    r = read(recording)
    n = len(r) // HZ
    rows = lambda v: v[: n * HZ].reshape(n, HZ).astype(np.float32)
    o = SimpleNamespace(belt=rows(drop_holds(r.belt)), mother=rows(r.mother), toco=rows(r.toco).mean(1))  # as in dataset.load()
    return {name: [round(float(v), 6) for v in predict(saved(name)[0], o)] for name in SHIPPED}


if __name__ == "__main__":
    fixtures = WEB / "test" / "fixtures"
    parity_fixture(fixtures)
    (fixtures / "shipped.json").write_text(json.dumps(shipped_answers(fixtures / "design-birth.fhrm")))
    print("wrote the parity fixtures")
