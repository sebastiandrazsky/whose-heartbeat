"""The network and its inputs. `web/src/core/features.ts` and `net.ts` mirror this file; a parity test compares them.

The answer for second t is read DELAY seconds later. Everything here only looks backwards from
that point, so the same code can run live beside a monitor.
"""

from __future__ import annotations

import torch
import torch.nn as nn
import torch.nn.functional as F

DELAY = 15
WIDTH = 64
GROUPS = 8
DILATIONS = (1, 2, 4, 8, 16, 32, 64, 128, 1, 8, 64)
MOTHER_LAGS = (0, 5)  # seconds her number may come later; in these files it nearly always comes at the same moment
SHORT = (1,) * len(DILATIONS)  # the same size without the long memory, to find out what the memory is worth
RATIOS = (1.0, 2.0, 0.5)  # monitors also lock onto double and half rates
CHANNELS = 37


def _mean(v: torch.Tensor) -> tuple[torch.Tensor, torch.Tensor]:
    k = (v > 0).float()
    n = k.sum(-1)
    return (v * k).sum(-1) / n.clamp(min=1), (n > 0).float()


def _back(v: torch.Tensor, seconds: int) -> torch.Tensor:
    return F.pad(v, (seconds, 0))[:, : v.shape[1]]


def _past_mean(v: torch.Tensor, k: torch.Tensor, window: int) -> tuple[torch.Tensor, torch.Tensor]:
    total, count = torch.cumsum((v * k).double(), 1) if v.device.type == "cpu" else torch.cumsum(v * k, 1), torch.cumsum(k, 1)
    total, count = (total - _back(total, window)).float(), count - _back(count, window)
    return total / count.clamp(min=1), (count > 0).float()


def features(belt: torch.Tensor, mother: torch.Tensor, toco: torch.Tensor) -> torch.Tensor:
    """belt, mother: batch x seconds x 4 in beats a minute, 0 when absent. toco: batch x seconds."""
    b, t, _ = belt.shape
    fb, fk = _mean(belt)
    mb, mk = _mean(mother)
    raw = [
        torch.where(belt > 0, (belt - 120) / 60, 0.0),
        (belt > 0).float(),
        torch.where(mother > 0, (mother - 120) / 60, 0.0),
        (mother > 0).float(),
        (toco / 50)[..., None],
    ]
    e = []
    for lag in MOTHER_LAGS:
        earlier, k = _back(fb, lag), _back(fk, lag) * mk
        for ratio in RATIOS:
            e.append(torch.exp(-(((earlier - ratio * mb) / 15) ** 2)) * k)
        e += [((earlier - mb) / 40).clamp(-2, 2) * k, k]
    index = torch.arange(t, device=belt.device).float()[None].expand(b, t)
    last = torch.cummax(torch.where(mk > 0, index, -1.0), 1).values
    known = (last >= 0).float()
    age = index - last
    last_rate = torch.gather(mb, 1, last.clamp(min=0).long()) * known
    fresh = torch.exp(-age / 120) * known
    e += [fresh, torch.exp(-(((fb - last_rate) / 15) ** 2)) * fk * fresh, torch.log1p(age) / 6 * known]
    for window in (20, 60, 300):
        a, ak = _past_mean(fb, fk, window)
        a, ak = _back(a, 1), _back(ak, 1)
        e.append(((fb - a) * fk * ak / 30).clamp(-3, 3))
        if window == 300:
            e += [torch.exp(-(((fb - 2 * a) / 20) ** 2)) * fk * ak, torch.exp(-(((fb - a / 2) / 12) ** 2)) * fk * ak]
    jitter, _ = _past_mean((fb - _back(fb, 1)).abs().clamp(max=30), fk * _back(fk, 1), 30)
    resting, _ = _past_mean(toco, torch.ones_like(toco), 180)
    e += [jitter / 10, (toco - resting) / 30]
    return torch.cat([*raw, torch.stack(e, -1)], -1)


class MixupNet(nn.Module):
    """A small causal convolution network. It reads about ten minutes of history."""

    def __init__(self, width: int = WIDTH, dilations: tuple[int, ...] = DILATIONS) -> None:
        super().__init__()
        self.dilations = dilations
        self.i = nn.Conv1d(CHANNELS, width, 1)
        self.a = nn.ModuleList(nn.Conv1d(width, width, 3, dilation=d, groups=GROUPS) for d in dilations)
        self.b = nn.ModuleList(nn.Conv1d(width, width, 1) for _ in dilations)
        self.o = nn.Conv1d(width, 1, 1)
        self.dp = nn.Dropout(0.15)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        x = self.i(x.transpose(1, 2))
        for d, a, b in zip(self.dilations, self.a, self.b):
            x = x + self.dp(b(F.silu(a(F.pad(x, (2 * d, 0)))))) * 0.5
        return self.o(F.silu(x))[:, 0]
