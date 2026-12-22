"""One-second table per recording, with the truth taken from the electrode where there is one."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from .reader import HZ, drop_holds, expert_labels, label_vector, read

ROOT = Path(__file__).resolve().parents[1]
FS = ROOT / "data" / "fhrma" / "FSdataset"
SPLITS = ROOT / "splits.json"

ELECTRODE_LAG = -1  # samples; the electrode's number reaches the monitor a quarter of a second after the belt's
SCRAP = 5 * HZ  # samples; shorter pieces of electrode signal are too often the electrode's own fault
JUMP = 20  # beats a minute between two samples; no heart does that, so a new piece starts there
WRONG_BPM = 20  # belt more than this far from the electrode: the screen is wrong
RIGHT_BPM = 8  # belt closer than this: the screen is right; in between is left unscored


@dataclass
class Second:
    """Arrays with one row per second. Rates keep the monitor's four samples per second."""

    name: str
    birth: str
    role: str
    fold: int
    belt: np.ndarray
    mother: np.ndarray
    toco: np.ndarray
    electrode: np.ndarray
    truth: np.ndarray  # 1 screen wrong, 0 screen right, -1 not decidable, from the electrode
    expert: np.ndarray  # the same coding from the hospital experts' labels

    @property
    def target(self) -> np.ndarray:
        return np.where(self.truth >= 0, self.truth, self.expert)


def belt_path(name: str) -> Path:
    return FS / "DopMHR" / ("Train" if "Train" in name else "Val") / name


def electrode_path(name: str) -> Path:
    return FS / "ScalpECG" / ("Train" if "Train" in name else "Val") / name


def aligned_electrode(n: int, links: list) -> np.ndarray:
    out = np.zeros(n, np.float32)
    for name, offset in links:
        e = drop_holds(read(electrode_path(name)).electrode)
        i = np.arange(n) - offset - ELECTRODE_LAG
        ok = (i >= 0) & (i < len(e))
        shifted = np.zeros(n, np.float32)
        shifted[ok] = e[i[ok]]
        out = np.where(out > 0, out, shifted)
    return out


def steady(electrode: np.ndarray) -> np.ndarray:
    """The electrode without short scraps. Only these samples may decide whether the screen was right."""
    e = electrode.ravel()
    piece = np.cumsum(np.r_[True, (np.abs(np.diff(e)) > JUMP) | ((e[1:] > 0) != (e[:-1] > 0))]) - 1
    return np.where(np.bincount(piece)[piece] >= SCRAP, e, 0).reshape(electrode.shape).astype(np.float32)


def truth_from_electrode(belt: np.ndarray, electrode: np.ndarray) -> np.ndarray:
    both = (belt > 0) & (electrode > 0)
    gap = np.abs(belt - electrode)
    wrong = (both & (gap > WRONG_BPM)).sum(1) >= 3
    right = (both & (gap < RIGHT_BPM)).sum(1) >= 3
    return np.where(wrong, 1, np.where(right, 0, -1)).astype(np.int8)


def _majority(labels: np.ndarray) -> np.ndarray:
    return np.where((labels == 1).sum(1) >= 2, 1, np.where((labels == 0).sum(1) >= 2, 0, -1)).astype(np.int8)


def load(roles: tuple[str, ...]) -> list[Second]:
    labels = expert_labels(FS / "expertAnnotations.mat")
    rows = []
    for b in json.loads(SPLITS.read_text())["births"]:
        if b["role"] not in roles:
            continue
        for name in b["belt"]:
            r = read(belt_path(name))
            s = len(r) // HZ
            n = s * HZ
            belt = drop_holds(r.belt)[:n].reshape(s, HZ).astype(np.float32)
            # Finger clips report whole numbers, so her value may truly stay the same for seconds. Holds are kept.
            mother = r.mother[:n].reshape(s, HZ).astype(np.float32)
            electrode = aligned_electrode(n, b["electrode"].get(name, [])).reshape(s, HZ)
            expert = label_vector(labels[name], n).reshape(s, HZ)
            rows.append(
                Second(
                    name=name,
                    birth=b["id"],
                    role=b["role"],
                    fold=b["fold"],
                    belt=belt,
                    mother=mother,
                    toco=r.toco[:n].reshape(s, HZ).mean(1).astype(np.float32),
                    electrode=electrode,
                    truth=truth_from_electrode(belt, steady(electrode)),
                    expert=_majority(np.where(belt > 0, expert, -1)),
                )
            )
    return rows
