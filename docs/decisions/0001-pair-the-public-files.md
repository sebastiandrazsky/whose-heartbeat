# 1. Use the electrode as the judge

The Lille team published belt recordings and electrode recordings from the same births as separate files. The contraction curve in both is identical, so the pairs can be found again without any personal data (`pipeline/heartbeat/pair.py`, run it with `uv run python -m heartbeat.pair`). It is an exact match, number for number, and no guess by likeness. The file names agree with it: sorted by the number of the belt file, the numbers of the electrode files rise in the same order in all but one of the 88 steps. The search does not use them.

That gives a physical answer to "was the screen showing the baby?", second by second, for 75 births. The hospital experts' labels are used for training on the other births. They are not used to score the model.

Rule: more than 20 beats a minute apart in three of four samples means the screen was wrong. Less than 8 apart means it was right. Seconds in between are not scored.

Births, not files, are split. 25 births were used to design the model. 50 stay locked until the recipe is frozen. The authors' own test folders are used neither for training nor for scoring. While the matching command was written, one run also compared the contraction curves in them. Nothing from it was kept, and the command leaves those folders out.
