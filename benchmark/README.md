# Test your own method against the baby's own sensor

When was a birth monitor showing the wrong heart? Normally nobody can say, because the only witness is the monitor itself. In these 75 births there is a second one: a sensor on the baby's head (electrode).

A hospital in Lille published both kinds of recordings as separate files, and I found no list of which belong together. Both sensors were plugged into the same monitor, so both files hold the same contraction curve. I matched them by it. In all 89 matches every single contraction value is identical, 507,299 of 507,299. [`births.csv`](births.csv) lists them, with the place where each electrode file begins.

So a method for finding wrong heart rates can be tested against the baby's own heart, second by second, with a fixed rule and without an expert's opinion.

## What the numbers mean

| | Design births | Test births |
|---|---|---|
| For | trying things out, as often as you like | the end, once |
| Births | 25 | 50 |
| Minutes the electrode could check | 410 | 654 |
| Minutes in which the monitor was wrong | 50 | 83 |
| Wrong seconds found by a simulated monitor alarm | 15% | 31% |
| Wrong seconds found by Whose Heartbeat? | 48% | **58%** |

*Wrong* means more than 20 beats a minute away from the electrode, *right* means less than 8. Seconds in between don't count. Every method may flag exactly as many correct seconds by mistake as the simulated alarm does (3.5% and 3.3%), so nobody gets ahead by flagging more.

## Measure your method

You need [uv](https://docs.astral.sh/uv/). In the folder `pipeline`:

```bash
uv sync
uv run python -m heartbeat.fetch
uv run python -m heartbeat.benchmark --inputs inputs
```

The last line writes one table per recording into `inputs`, with one row per second: four numbers from the belt, four from the mother's pulse, one for the contractions. 0 means the sensor gave no number. The electrode is not in there, so you can't use the answer by accident.

Now answer with one number per second, one per line, in a file of the same name in a folder `answers`. The higher the number, the surer you are that the screen was not showing the baby. This is a whole method, the simplest one there is. It asks how close the two hearts are:

```python
from pathlib import Path
import numpy as np

Path("answers").mkdir(exist_ok=True)
for file in Path("inputs").glob("*.csv"):
    table = np.loadtxt(file, delimiter=",", skiprows=1)
    belt, mother = table[:, 0:4], table[:, 4:8]
    both = (belt > 0) & (mother > 0)
    apart = np.where(both, abs(belt - mother), 99).mean(1)
    np.savetxt(Path("answers") / file.name, -apart)
```

Then measure it:

```bash
uv run python -m heartbeat.benchmark answers
```

It prints your method next to the alarm and next to my AI, with the range for your lead and the number of births in which you found more. The method above finds 14%.

When you are done, add `--test` to both commands for the 50 test births. The answers to these are open too, so a result on them needs two facts beside it: what your method had learned from, and how often you ran it on these 50. Settings belong to the design births. Mine never saw the birth it was tested on: the column `group` in [`births.csv`](births.csv) says which births were left out together.

To see that the measure is the one behind my own result, let it measure my frozen networks:

```bash
uv run python -m heartbeat.benchmark --test --own mine mine
```

## Good to know

- All recordings come from one hospital and one brand of monitor, from births in which staff had also attached the electrode.
- The test asks whether the number on the screen was the baby's. Why it was wrong stays open. On the test births, half of the wrong seconds have no number from the mother's sensor at all.
- In rare cases an electrode picks up the mother too. The Lille team looked at its recordings and found no example.
- [The rule and its reasons](../docs/PROTOCOL.md), [the code that finds the matches](../pipeline/heartbeat/pair.py), [the code that measures](../pipeline/heartbeat/benchmark.py).

The recordings, the expert labels and an earlier network for this problem are the work of Samuel Boudet and colleagues, Lille Catholic Hospitals ([paper](https://doi.org/10.3390/bios12090691), [data](https://github.com/utsb-fmm/FHRMA), GPL-3.0). They used the electrode to help experts label. What I add is which files belong together, and a rule that needs no expert.
