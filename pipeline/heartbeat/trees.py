"""A standard learned opponent: boosted decision trees on the same inputs as the network.

For every second they see the 37 inputs at that second and DELAY seconds later, so they know as much
about "now" as the network. Some of those inputs are averages of the last minutes. What the trees lack is the network's own, learned memory.
"""

from __future__ import annotations

import numpy as np
import torch
from sklearn.ensemble import HistGradientBoostingClassifier

from .dataset import Second
from .model import DELAY, features

ROWS = 240_000


def table(o: Second) -> np.ndarray:
    pad = np.zeros((DELAY, 4), np.float32)
    with torch.no_grad():
        x = features(
            torch.tensor(np.concatenate([o.belt, pad]))[None],
            torch.tensor(np.concatenate([o.mother, pad]))[None],
            torch.tensor(np.concatenate([o.toco, pad[:, 0]]))[None],
        )[0].numpy()
    return np.concatenate([x[:-DELAY], x[DELAY:]], 1)


def fit(rows: list[Second], max_iter: int, max_leaf_nodes: int, seed: int = 0) -> HistGradientBoostingClassifier:
    """Same labels, same share of electrode seconds and the same weight on slow babies as the network."""
    rng = np.random.default_rng(seed)
    xs, ys, ws = [], [], []
    total = sum(int((o.target >= 0).sum()) for o in rows)
    for o in rows:
        k = np.flatnonzero(o.target >= 0)
        if not len(k):
            continue
        by_electrode = o.electrode.any()
        keep = k if by_electrode else rng.permutation(k)[: max(1, int(len(k) * min(1, ROWS / total)))]
        y = o.target[keep]
        slow = (y == 0) & (o.belt[keep].max(1) < 110) & (o.belt[keep].max(1) > 0)
        xs.append(table(o)[keep])
        ys.append(y)
        ws.append(np.where(slow, 4.0, 1.0) * (1.0 if by_electrode else len(k) / len(keep) / 4))
    y, w = np.concatenate(ys), np.concatenate(ws)
    w = w * np.where(y == 1, w[y == 0].sum() / w[y == 1].sum(), 1.0)
    trees = HistGradientBoostingClassifier(max_iter=max_iter, learning_rate=0.06, max_leaf_nodes=max_leaf_nodes, min_samples_leaf=200, l2_regularization=1.0, random_state=seed)
    return trees.fit(np.concatenate(xs), y, sample_weight=w)


def predict(trees: HistGradientBoostingClassifier, o: Second) -> np.ndarray:
    return trees.predict_proba(table(o))[:, 1].astype(np.float32)
