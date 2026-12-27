"""Read the FHRMA recording format and its expert labels.

A `.fhrm` file is a 4 byte timestamp followed by 8 bytes per sample at 4 Hz:
belt heart rate * 4, electrode heart rate * 4, mother's rate * 4 (uint16 each),
contraction pressure * 2 (uint8) and a flag byte. Zero means "no signal".
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import numpy as np
import scipy.io

HZ = 4
_SAMPLE = np.dtype([("belt", "<u2"), ("electrode", "<u2"), ("mother", "<u2"), ("toco", "u1"), ("flags", "u1")])


@dataclass(frozen=True)
class Recording:
    belt: np.ndarray
    electrode: np.ndarray
    mother: np.ndarray
    toco: np.ndarray

    def __len__(self) -> int:
        return len(self.belt)


def read(path: Path) -> Recording:
    raw = Path(path).read_bytes()[4:]
    s = np.frombuffer(raw[: len(raw) // 8 * 8], _SAMPLE)
    return Recording(s["belt"] / 4.0, s["electrode"] / 4.0, s["mother"] / 4.0, s["toco"] / 2.0)


def runs(mask: np.ndarray) -> np.ndarray:
    """Start and end (exclusive) of every stretch of True."""
    edge = np.diff(np.r_[0, np.asarray(mask).astype(np.int8), 0])
    return np.c_[np.flatnonzero(edge == 1), np.flatnonzero(edge == -1)]


def drop_holds(rate: np.ndarray, samples: int = 12) -> np.ndarray:
    """Monitors repeat the last value when the signal is lost. Treat 3 s of identical values as no signal."""
    out = rate.copy()
    same = np.r_[False, (np.diff(rate) == 0) & (rate[1:] > 0)]
    for a, b in runs(same):
        if b - a >= samples:
            out[a:b] = 0
    return out


def _periods(x) -> np.ndarray:
    a = np.asarray(x, dtype=float)
    return a.reshape(-1, 2) if a.size else np.zeros((0, 2))


def expert_labels(mat: Path) -> dict[str, dict]:
    """Expert periods on the belt channel, in 1-based samples: `true` is the baby, `false` is anything else."""
    db = np.atleast_1d(scipy.io.loadmat(mat, squeeze_me=True)["DB"])
    return {
        str(d["filename"]): {
            "folder": str(d["dataset"]),
            "true": _periods(d["TS_FHR"]),
            "false": _periods(d["FS_FHR"]),
            "antepartum": np.asarray(d["Stage2_Start"]).dtype.kind in "US" and "Ante" in str(d["Stage2_Start"]),
        }
        for d in db
    }


def second_stage(mat: Path) -> dict[str, float]:
    """The second in which the second stage of labour begins, for each recording that names one.

    The dataset keeps it as a 1-based sample at 4 Hz: FHRMA.m turns minutes into minutes * 240 + 1 and marks everything from there on.
    Who set it, and whether it means full dilation or the first push, the dataset does not say. A recording without a value has none here.
    """
    out = {}
    for d in np.atleast_1d(scipy.io.loadmat(mat, squeeze_me=True)["DB"]):
        a = np.asarray(d["Stage2_Start"])
        if a.size == 1 and a.dtype.kind in "iuf":
            out[str(d["filename"])] = (float(a) - 1) / HZ
    return out


def label_vector(entry: dict, n: int) -> np.ndarray:
    """-1 unlabelled, 0 the baby, 1 not the baby."""
    y = np.full(n, -1, np.int8)
    for name, value in (("true", 0), ("false", 1)):
        for a, b in entry[name]:
            y[int(a) - 1 : int(b)] = value
    return y
