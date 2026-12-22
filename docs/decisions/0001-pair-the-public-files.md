# 1. Use the electrode as the judge

The Lille team published belt recordings and electrode recordings from the same births as separate files. The contraction curve in both is identical, so the pairs can be found again without any personal data (`pipeline/heartbeat/pair.py`, run it with `uv run python -m heartbeat.pair`).

That gives a physical answer to "was the screen showing the baby?", second by second, for 75 births. The hospital experts' labels are used for training on the other births. They are not used to score the model.

Rule: more than 20 beats a minute apart in three of four samples means the screen was wrong. Less than 8 apart means it was right. Seconds in between are not scored.

Births, not files, are split. 25 births were used to design the model. 50 stay locked until the recipe is frozen. The authors' own test folders are not used at all.
