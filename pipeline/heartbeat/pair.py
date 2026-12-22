"""Rejoin the belt and scalp-electrode recordings that came from the same moments of the same birth.

The public set stores the two channels in separate files. Both files carry the
same contraction curve, sample for sample, so identical stretches of that curve
give the match and the time offset. Every match is then verified over its whole
overlap. Only the authors' Train and Val folders are read: the annotations of
their Test folders are withheld on purpose, and we do not try to work around that.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass
from pathlib import Path

import numpy as np

from .reader import HZ, read

WINDOW = 40 * HZ
MULTIPLIER = np.uint64(1099511628211)


@dataclass(frozen=True)
class Pair:
    belt: str
    electrode: str
    offset: int  # belt index = electrode index + offset
    start: int
    end: int
    both_minutes: float
    toco_identical: float
    mother_identical: float


def rolling_hash(x: np.ndarray, window: int = WINDOW) -> np.ndarray:
    n = len(x) - window + 1
    if n <= 0:
        return np.zeros(0, np.uint64)
    x = x.astype(np.uint64) + np.uint64(7)
    h = np.zeros(n, np.uint64)
    with np.errstate(over="ignore"):
        for j in range(window):
            h = h * MULTIPLIER + x[j : j + n]
    return h


def informative(x: np.ndarray, window: int = WINDOW, changes: int = 25) -> np.ndarray:
    """Windows where the curve moves enough that an identical copy cannot be chance."""
    n = len(x) - window + 1
    if n <= 0:
        return np.zeros(0, bool)
    c = np.r_[0, np.cumsum(np.abs(np.diff(x.astype(int), prepend=int(x[0]))) > 0)]
    return (c[window:] - c[:-window])[:n] > changes


def find_pairs(belt_files: list[Path], electrode_files: list[Path], min_votes: int = 10) -> list[Pair]:
    hashes, owner, position = [], [], []
    belts = [read(p) for p in belt_files]
    for k, r in enumerate(belts):
        t = (r.toco * 2).astype(np.uint8)
        ok = np.flatnonzero(informative(t))
        hashes.append(rolling_hash(t)[ok])
        owner.append(np.full(len(ok), k))
        position.append(ok)
    h, who, where = map(np.concatenate, (hashes, owner, position))
    order = np.argsort(h, kind="stable")
    h, who, where = h[order], who[order], where[order]

    found: list[Pair] = []
    for path in electrode_files:
        e = read(path)
        t = (e.toco * 2).astype(np.uint8)
        at = np.flatnonzero(informative(t))[::20]
        q = rolling_hash(t)[at]
        votes: dict[tuple[int, int], int] = {}
        for i, a, b in zip(at, np.searchsorted(h, q), np.searchsorted(h, q, "right")):
            for z in range(a, min(b, a + 5)):
                key = (int(who[z]), int(where[z] - i))
                votes[key] = votes.get(key, 0) + 1
        for (k, offset), n in votes.items():
            if n < min_votes:
                continue
            b = belts[k]
            start, end = max(0, offset), min(len(b), len(e) + offset)
            s = slice(start - offset, end - offset)
            both = (b.belt[start:end] > 0) & (e.electrode[s] > 0)
            mothers = (b.mother[start:end] > 0) | (e.mother[s] > 0)
            found.append(
                Pair(
                    belt_files[k].name,
                    path.name,
                    offset,
                    start,
                    end,
                    round(float(both.sum()) / HZ / 60, 2),
                    round(float((b.toco[start:end] == e.toco[s]).mean()), 4),
                    round(float((b.mother[start:end] == e.mother[s])[mothers].mean()), 4) if mothers.any() else 1.0,
                )
            )
    return found


def as_rows(pairs: list[Pair]) -> list[dict]:
    return [asdict(p) for p in pairs]
