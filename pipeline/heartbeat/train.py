"""Train the network. `python -m heartbeat.train --hold dev:0` leaves that fold out and never reads its truth.

Every second is labelled by the electrode where a birth has one, otherwise by the hospital experts.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import time
from dataclasses import asdict, dataclass
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

from .dataset import Second, load
from .model import DELAY, DILATIONS, SHORT, MixupNet, features

MODELS = Path(__file__).resolve().parents[1] / "models"
WARMUP = 120  # seconds of history before a second can be scored in training


@dataclass(frozen=True)
class Recipe:
    steps: int = 1000
    batch: int = 96
    length: int = 720
    rate: float = 3e-3
    decay: float = 2e-2
    splice: float = 0.5  # share of windows with an artificial mix-up made from the mother's real signal
    slowdown: float = 0.35  # share of windows where a correctly shown baby slows down smoothly
    slow_weight: float = 4.0  # loss weight of correct readings under 110


def fingerprint() -> str:
    """Changes when the split, the truth, the inputs or the training change. Networks with another one are not scored."""
    here = Path(__file__).resolve().parent
    parts = [here.parent / "splits.json", *(here / f for f in ("reader.py", "dataset.py", "model.py", "train.py"))]
    return hashlib.sha256("".join(f.read_text().replace("\r\n", "\n") for f in parts).encode()).hexdigest()[:16]


def device() -> torch.device:
    return torch.device("mps" if torch.backends.mps.is_available() else "cuda" if torch.cuda.is_available() else "cpu")


class Batches:
    """Random windows, a fixed share of them ending on each kind of second."""

    SHARES = (0.27, 0.33, 0.2, 0.2)  # expert wrong, expert right, electrode wrong, electrode right

    def __init__(self, rows: list[Second], recipe: Recipe, dev: torch.device, seed: int) -> None:
        self.r, self.dev = recipe, dev
        self.g = torch.Generator(device=dev).manual_seed(seed)
        gap = recipe.length
        x, y, by_electrode = [], [], []
        for o in rows:
            x += [np.zeros((gap, 9), np.float32), np.concatenate([o.belt, o.mother, o.toco[:, None]], 1)]
            y += [np.full(gap, -1, np.int8), o.target]
            by_electrode += [np.zeros(gap, bool), o.truth >= 0]
        table, target, electrode = np.concatenate(x), np.concatenate(y), np.concatenate(by_electrode)
        shown = table[:, :4].max(1) > 0
        self.x = torch.tensor(table.astype(np.float16)).to(dev)
        self.y = torch.tensor(target).to(dev)
        kinds = [(target == 1) & ~electrode, (target == 0) & ~electrode, (target == 1) & electrode, (target == 0) & electrode]
        self.pools = [torch.tensor(np.flatnonzero(k & shown)).to(dev) for k in kinds]

    def _u(self, *shape: int) -> torch.Tensor:
        return torch.rand(*shape, device=self.dev, generator=self.g)

    def _n(self, *shape: int) -> torch.Tensor:
        return torch.randn(*shape, device=self.dev, generator=self.g)

    def _i(self, low: int, high: int, *shape: int) -> torch.Tensor:
        return torch.randint(low, high, shape, device=self.dev, generator=self.g)

    def draw(self) -> tuple[torch.Tensor, torch.Tensor, torch.Tensor]:
        length = self.r.length
        counts = [int(self.r.batch * s) for s in self.SHARES]
        ends = torch.cat([p[self._i(0, len(p), k)] for p, k in zip(self.pools, counts) if len(p)])
        b = len(ends)
        start = (ends - self._i(WARMUP, length - DELAY - 1, b)).clamp(0, len(self.y) - length)
        window = start[:, None] + torch.arange(length, device=self.dev)
        x, y = self.x[window].float(), self.y[window].clone()
        t = torch.arange(length, device=self.dev)[None]
        belt, mother, toco = x[..., :4], x[..., 4:8], x[..., 8:]
        belt, y = self._splice(belt, mother, y, t)
        belt = self._slow_down(belt, y, t)
        scale = torch.exp(self._n(b, 1, 1) * 0.07)
        belt, mother, toco = belt * scale, mother * scale, toco * torch.exp(self._n(b, 1, 1) * 0.2)
        mother = self._unplug(mother, t)
        slow = (y == 0) & (belt > 0).any(-1) & (belt.max(-1).values < 110)
        weight = torch.where(slow, self.r.slow_weight, 1.0) * (y >= 0).float()
        return features(belt, mother, toco[..., 0]), y, weight

    def _splice(self, belt, mother, y, t):
        """Swap a stretch of the belt for the mother's own recorded pulse, its double or its half."""
        b, length = y.shape
        at = self._i(WARMUP // 2, length, b, 1)
        lasts = torch.exp(self._u(b, 1) * 4.4 + 2.3)
        lag = self._i(-2, 3, b, 1)
        source = torch.gather(mother, 1, (t + lag).clamp(0, length - 1)[..., None].expand(-1, -1, 4))
        pick = self._u(b, 1, 1)
        ratio = torch.where(pick < 0.72, 1.0, torch.where(pick < 0.86, 2.0, 0.5))
        own = self._u(b, 1, 1) < 0.15
        source = torch.where(own, torch.where(pick < 0.5, 2.0, 0.5) * belt, ratio * source)
        source = torch.where(source > 0, source + self._n(*source.shape) * 1.2 + self._n(b, 1, 1) * 1.5, 0.0)
        inside = (t >= at) & (t < at + lasts) & (self._u(b, 1) < self.r.splice)
        usable = inside[..., None] & (source > 50) & (source < 210) & (belt > 0)
        far = (source - belt).abs() > 12
        belt = torch.where(usable, source, belt)
        y = torch.where(inside, torch.where((usable & far).sum(-1) >= 3, 1, -1).to(y.dtype), y)
        edge = ((t >= at - 3) & (t < at + 2)) | ((t >= at + lasts - 2) & (t < at + lasts + 3))
        edge = edge & inside.any(1, keepdim=True) & (self._u(b, 1) < 0.6)
        return torch.where(edge[..., None], 0.0, belt), y

    def _slow_down(self, belt, y, t):
        """A correctly shown baby slows down smoothly and recovers. The label stays: this is the baby."""
        b, length = y.shape
        at = self._i(WARMUP // 2, length, b, 1)
        falls, lasts, recovers = 10 + self._u(b, 1) * 35, torch.exp(self._u(b, 1) * 2.6 + 3.2), 10 + self._u(b, 1) * 50
        depth = 0.12 + self._u(b, 1) * 0.33
        shape = torch.minimum(((t - at) / falls).clamp(0, 1), ((at + falls + lasts + recovers - t) / recovers).clamp(0, 1))
        shape = (1 - torch.cos(shape * torch.pi)) / 2 * (self._u(b, 1) < self.r.slowdown)
        return belt * (1 - depth * torch.where(y == 0, shape, 0.0))[..., None]

    def _unplug(self, mother, t):
        """Her sensor is often off. Some windows lose it for a while, some never have it."""
        b, length = mother.shape[:2]
        pick = self._u(b, 1, 1)
        at, lasts = self._i(0, length, b, 1), self._i(30, 700, b, 1)
        off = (((t >= at) & (t < at + lasts))[..., None] & (pick < 0.4)) | (pick > 0.88)
        return torch.where(off, 0.0, mother)


def train(rows: list[Second], recipe: Recipe, seed: int, dilations: tuple[int, ...] = DILATIONS, log=print) -> MixupNet:
    torch.manual_seed(seed)
    dev = device()
    batches, net = Batches(rows, recipe, dev, seed), MixupNet(dilations=dilations).to(dev)
    opt = torch.optim.AdamW(net.parameters(), recipe.rate, weight_decay=recipe.decay)
    began, smooth = time.time(), 0.7
    for i in range(recipe.steps):
        for group in opt.param_groups:
            group["lr"] = recipe.rate * min(1.0, i / 40 + 0.1) * max(0.02, 1 - i / recipe.steps)
        x, y, w = batches.draw()
        p, y, w = net(x)[:, DELAY:], y[:, :-DELAY], w[:, :-DELAY].clone()
        w[:, : WARMUP // 2] = 0
        loss = (F.binary_cross_entropy_with_logits(p, y.clamp(min=0).float(), reduction="none") * w).sum() / w.sum().clamp(min=1)
        opt.zero_grad()
        loss.backward()
        nn.utils.clip_grad_norm_(net.parameters(), 1.0)
        opt.step()
        if (i + 1) % 100 == 0:
            smooth = 0.7 * smooth + 0.3 * loss.item()
            log(f"step {i + 1} of {recipe.steps}, {time.time() - began:.0f} s, loss {smooth:.3f}", flush=True)
    return net.eval()


def saved(folder: str) -> tuple[MixupNet, dict]:
    run = json.loads((MODELS / folder / "run.json").read_text())
    net = MixupNet(dilations=SHORT if run["short_memory"] else DILATIONS)
    net.load_state_dict(torch.load(MODELS / folder / "model.pt", weights_only=True, map_location="cpu"))
    return net.eval(), run


@torch.no_grad()
def predict(net: MixupNet, o: Second, mother: bool = True) -> np.ndarray:
    """One probability per second that the screen is not showing the baby, read DELAY seconds late."""
    dev = next(net.parameters()).device
    pad = np.zeros((DELAY, 4), np.float32)
    belt = torch.tensor(np.concatenate([o.belt, pad]))[None].to(dev)
    hers = torch.tensor(np.concatenate([o.mother * mother, pad]))[None].to(dev)
    toco = torch.tensor(np.concatenate([o.toco, pad[:, 0]]))[None].to(dev)
    return torch.sigmoid(net(features(belt, hers, toco)))[0, DELAY:].cpu().numpy()


def main() -> None:
    a = argparse.ArgumentParser(description=__doc__)
    a.add_argument("--hold", required=True, help="role:fold to leave out, for example dev:0 or test:3, or 'none' for the network used on your own files")
    a.add_argument("--seed", type=int, default=0)
    a.add_argument("--steps", type=int, default=Recipe.steps)
    a.add_argument("--short-memory", action="store_true", help="the same network without its ten-minute memory, for comparison")
    args = a.parse_args()
    role, fold = ("all", "") if args.hold == "none" else args.hold.split(":")
    if role not in ("dev", "test", "all"):
        raise SystemExit("--hold needs dev:<fold>, test:<fold> or none")
    # While the recipe is being designed on dev, the test births are not even loaded.
    rows = load(("train", "dev") if role == "dev" else ("train", "dev", "test"))
    held = [o for o in rows if o.role == role and o.fold == int(fold)] if fold else []
    births = {o.birth for o in held}
    kept = [o for o in rows if o.birth not in births]
    if fold and not held:
        raise SystemExit(f"there is no fold {args.hold}")
    recipe, made_with = Recipe(steps=args.steps), fingerprint()
    net = train(kept, recipe, args.seed, SHORT if args.short_memory else DILATIONS)
    out = MODELS / f"{role}{fold}s{args.seed}{'short' if args.short_memory else ''}"
    out.mkdir(parents=True, exist_ok=True)
    torch.save({k: v.cpu() for k, v in net.state_dict().items()}, out / "model.pt")
    (out / "run.json").write_text(json.dumps({"held": args.hold, "seed": args.seed, "short_memory": args.short_memory, "fingerprint": made_with, "recipe": asdict(recipe), "births_held": sorted(births), "births_trained": len({o.birth for o in kept})}, indent=1))
    print("saved", out)


if __name__ == "__main__":
    main()
