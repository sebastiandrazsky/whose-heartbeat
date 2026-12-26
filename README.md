# Whose Heartbeat?

[![Test repeated](https://github.com/sebastiandrazsky/whose-heartbeat/actions/workflows/repeat-the-test.yml/badge.svg)](https://github.com/sebastiandrazsky/whose-heartbeat/actions/workflows/repeat-the-test.yml) [![Demo](https://github.com/sebastiandrazsky/whose-heartbeat/actions/workflows/pages.yml/badge.svg)](https://github.com/sebastiandrazsky/whose-heartbeat/actions/workflows/pages.yml)

**A birth monitor can pick up the mother's heartbeat and show it as the baby's. My AI goes through the recording afterwards and marks the moments to check.**

**[Open the demo](https://sebastiandrazsky.github.io/whose-heartbeat/)** · [Watch the film](https://youtu.be/NYFdUpCRKh8) · [Three-minute tour for judges](docs/JUDGING.md) · [Run it yourself](#run-it)

No login, nothing to install, nothing to connect.

On 50 birth recordings it had never seen, my AI found **58%** of the wrong seconds. A simulated monitor alarm found **31%**, with equally many false flags. The judge was a sensor on the baby's head (electrode).

![A recorded birth at 1:59:20. The monitor says 137. The electrode on the baby's head says 61. The mother's pulse, a dotted line, runs close to the monitor's line. The headline says: You took 137 for the baby's heart. It was most likely the mother's. My AI caught 29 of these 31 seconds. A simulated monitor alarm caught 3. Below, a mother lies on her back: the belt was on the left dot, most likely the mother, and the blue dot is the baby.](docs/images/reveal.png)

*The monitor says 137, a normal number for a baby. In the same second the electrode says 61. My AI caught 29 of these 31 seconds without seeing the electrode, a simulated monitor alarm caught 3. I chose this moment to open the demo. [The test on 50 births](#results) is below.*

I'm 17, and I built this alone during ForgeHacks December 2026.

## For engineers, in one minute

| | |
|---|---|
| **The truth** | 75 births with both belt and electrode, matched by identical contraction curves ([how](docs/decisions/0001-pair-the-public-files.md), [code](pipeline/heartbeat/pair.py)). [Match two files yourself](https://sebastiandrazsky.github.io/whose-heartbeat/#match) |
| **The network** | My own causal convolutional network in PyTorch: 11 layers, 65,857 parameters, about eleven minutes of memory, an answer after 18 seconds ([code](pipeline/heartbeat/model.py)). No language model, no API |
| **In the browser** | The same network in TypeScript, without a library or a server. [A test](web/test/parity.test.ts) compares it with PyTorch. It reads 22 hours in a few seconds |
| **The test** | Plan and thresholds [committed first](https://github.com/sebastiandrazsky/whose-heartbeat/blob/0936074/docs/PROTOCOL.md), then scored once. `git diff 0936074 17208ae -- pipeline/heartbeat pipeline/splits.json pipeline/policy.json` is empty: nothing changed in between. GitHub repeats the scoring on every change |
| **Never an input** | The electrode, and anything more than 18 seconds ahead. [A test](web/test/blind.test.ts) overwrites both, and every answer stays the same |
| **Your turn** | [Test your own method](benchmark/README.md) on the same births, with one command |
| **The figures** | Every percentage about my AI and the alarm is filled from [`results`](results). [`verify.mjs`](scripts/verify.mjs) fails if one differs |

## Why this matters to me

I was there when someone was being born. There was a major complication. The technology failed. They almost didn't make it.

I'm keeping private who it was and what failed. I can't go back to that birth. But my AI can go back through others. Every recording here is public data from a hospital in Lille, France.

## The problem

A birth monitor listens through a belt on the mother's belly. The belt can find her heart instead of the baby's, and the screen still calls it the baby's.

- **It is common.** In one hospital in [Ottawa](https://doi.org/10.1016/S1701-2163%2815%2930408-4), it happened at least once in 721 of 1,313 recordings (55%). In 35 of them it might have led to harm, and in 33 of these 35 it hid an abnormal curve of the baby.
- **It costs time.** In Canada, experts reviewed [34 closed legal cases](https://doi.org/10.1016/j.jogc.2025.103128) in which babies were harmed or died. In 13, they judged that the mix-up had delayed the birth, by about 44 minutes on average.
- **It is easy to miss.** The records of these cases showed no sign that staff had noticed. The authors conclude that such harm may be preventable, by teaching staff about the mix-up and by routinely using technology that detects it.

**Why not put an electrode on every baby?** It can only be attached after the waters have broken, and it can pass on an infection. In the hospital in Lille, about one birth in ten has one ([Boudet et al., 2022](https://doi.org/10.3390/bios12090691)). My AI is meant for the births without one. The demo uses births with an electrode so that you can see whether my AI was right.

**Why afterwards?** After a birth a team has time to look, and what it learns can help at the next one. The wrong number is still in the recording, and it still looks normal. My AI answers 18 seconds after each moment, so [a test beside a running monitor](docs/METHOD.md#could-it-warn-during-a-birth) can come later.

[Where each figure comes from](docs/SOURCES.md)

## What you can do with it

1. **Hold the sensor.** The first page puts you in one second of a real birth. Slide the monitor's sensor from one heart to the other and choose. Then my AI answers, and after it the electrode.
2. **Review a birth.** My AI reads 11 births, 22 hours, in a few seconds. It marks every five-minute box *look again*, *can't tell* or *no mix-up found*, and lists the moments it doubts: [153 of them](results/demo_list.json), together about two and a half hours. For 7 of the 22 hours it says "can't tell" instead of guessing. You decide first. Then my AI and a simulated alarm answer, and in 77 of the moments the electrode can answer too.
3. **Leave with a record.** One row per moment with your decision, to print or save as a table. Where the baby had an electrode, it also says how long a normal number hid a slow heart.
4. **Match two files.** Slide an electrode file along a birth until the contractions fit. That is how I found out what each baby's heart really did.
5. **Open your own file.** The research format of these recordings (`.fhrm`) or [a table](docs/METHOD.md#what-it-does) (`.csv`). A sister network reads it, trained the same way on all 75 births. The file never leaves your computer.

![The review of Birth 5, 156 minutes in 32 boxes: 11 black for look again, 3 striped for can't tell, 18 white for no mix-up found. Below, one listed moment after the decision. The monitor's line falls from about 170 into the usual range and then runs along the mother's dotted pulse, while the blue line of the electrode lies near 80. At the marked second the monitor says 143 and the electrode 84. The page says: You decided: the mother's. The electrode agrees that this was not the baby. My AI: likely not the baby. In 31 of the 49 wrong seconds the baby's heart was slow: mostly around 84, lowest 72.](docs/images/review.png)

The demo holds 11 of the 50 test births, chosen by [a fixed rule](pipeline/heartbeat/library.py): the electrode shows the monitor wrong for at least 20 seconds in a row and at another time right for as long. Stretches that begin in the first two minutes or reach into the last 20 seconds don't count. This leaves out one birth.

## How my AI works

![A drawing of a birth and of what comes afterwards. The mother lies on her back with three sensors on her: one for her pulse, one for contractions, and the belt sensor. All three lead to the birth monitor. The belt sensor's line starts at the mother's heart, not at the baby's, and the monitor shows 137, most likely the mother. In blue, a line from the baby's heart through an electrode on the baby's head shows 61, the baby. Afterwards the stored recording goes to my AI in the browser, then come a list of moments, a person who decides, and a record. A dotted blue line leads from the electrode to the AI: it teaches the AI and checks it, and is never an input.](docs/images/devices.png)

For every second, my network looks back over about eleven minutes of three curves a monitor can already store: the belt, the mother's pulse and the contractions. It says how likely it is that the number on the screen is not the baby's. On the 25 births I built it with (the design births), it found 48% of the wrong seconds. With layers that look back only 22 seconds, it found [31%](docs/decisions/0003-a-small-network-with-a-long-memory.md).

**Why not simply compare the two heart rates?** Because in half of the wrong seconds of the test, the mother's sensor gave no number to compare with. Where it gave one, my AI found 85% of the wrong seconds and the alarm 62%, with equally many false flags. When her sensor had been silent for more than a minute, the alarm found 0% and my AI, with the settings of the demo, 44%. In this silent time it also flagged 12% of the correct seconds, and to all the rest it said "can't tell".

**The hard part was the truth.** Only the electrode measured the baby directly. The hospital had published belt files and electrode files, and I found no list of which belong together. Both hold the same contraction curve. In all 89 matches every contraction value is identical, 507,299 of 507,299. That gave me 75 births in which the electrode can teach my AI and check it.

**My first network was dangerous.** It had learned from the experts' labels alone. It found 90% of what they had marked, but in 80% of the time in which a baby's heart really was slow, it said "the mother" ([an early check](results/early_networks.json) on 16 recordings). It would have explained away the heartbeats that matter most. So I started again, with the electrode as the teacher wherever a birth had one. Today a number under 110 is never called the mother's. My AI asks whose it is. In the test, with the settings of the demo, it asked in 11% of the seconds in which a baby's heart was slow and the screen showed it, as often as the alarm rang (11%).

**How it practised.** Real mix-ups are rare, so about a third of the practice pieces hold an artificial one: a stretch of the belt is overwritten, mostly with the mother's own recorded pulse. In others, a correctly shown baby slows down smoothly, and the label stays "the baby". Correct low numbers count four times, and in many pieces the mother's sensor drops out ([`train.py`](pipeline/heartbeat/train.py)). None of this happens in the test.

**It knows when to stop.** Without enough to go on it says "can't tell". [No answer ever says that the baby is fine](docs/decisions/0002-never-say-the-baby-is-fine.md).

## Results

The network, its training and the test were [written down first](docs/PROTOCOL.md). Then my AI was [scored once](results/test.json) on the 50 test births. Five networks read them, ten births each, and each was trained without its ten (five-fold cross-validation, so the other 40 were in its training). Before I split the births, an early test of a simpler model had looked at all 75. [No choice came from it](docs/PROTOCOL.md#births).

![Two rows of columns. Each column is one birth, as wide as the time its monitor was wrong. Black was found, white was missed. Top row, my AI: most of the wide columns are black, two of the six widest and many narrow ones stay almost white. Bottom row, the simulated alarm: about half as much black.](docs/images/evidence.png)

| With equally many false flags, 3.3% of the correct seconds | Simulated monitor alarm | My AI |
|---|---|---|
| Wrong seconds found | 31% | **58%** |
| Those that are not low, 110 or more on the screen | 22% | **54%** |

| With the settings of the demo, fixed beforehand | Simulated monitor alarm | My AI |
|---|---|---|
| Wrong stretches of 15 seconds or more caught, of 132 | 53 | **108** |
| Dangerous seconds that passed: the screen hid a slow heart | 82% | **8%** |
| Correct seconds flagged by mistake | 3.3% | 6.0% |

In 45 of the births something was wrong: my AI found more in 29 births, the alarm in 4, and in 12 they were equal. If the births are drawn again at random, my lead over the simulated alarm lies between 18 and 38 points in 95 of 100 draws.

**The dangerous seconds.** My AI flagged 58% of them and said "can't tell" in 34%, so 8% passed. An alarm that also reports a silent sensor lets 58% pass. The price: my AI says "can't tell" in 28% of the correct seconds too.

**Of the listed moments the electrode could check, most were real:** 117 of 170 on the test births. In the 27 births with few wrong numbers it was 7 of 32, so a person decides each one.

**Stronger opponents.** Boosted trees on the same inputs found 50% on the test births, the best of 72 alarm rules 39%. My lead over the trees lies between -2 and +18 points. [Both ran after my AI had been scored](docs/PROTOCOL.md#after-the-locked-test), outside the plan, with settings picked on the design births.

**The network from Lille.** The team that published these recordings also published a network for this problem in 2022. On its own hard test it found 53% of the false signals at about 1% false flags, and over 90% on routine recordings ([paper](https://doi.org/10.3390/bios12090691)). It reads a recording from both ends, mine only 18 seconds ahead. It learned from the recordings I test on, so a fair race needs it trained again without them ([its figures, next to mine](docs/METHOD.md#the-network-from-lille)). The answers of its test are not public, and the team offers to score what others send in. Here every answer is open, second by second.

### Limits

- The recordings come from one hospital and one brand of monitor, from births in which staff had attached an electrode. They carry no patient numbers, so another hour of a test birth may have been in the training.
- *Wrong* means more than 20 beats a minute away from the electrode, for whatever reason. Where the mother's sensor gave a number, the screen was within 5 beats of it in 62% of the wrong seconds. The rest can be noise, or a slow heart counted twice.
- My AI can miss almost a whole birth: in two of the six with the most wrong seconds it found 25 of 704 (Birth 2 and Birth 9 in the demo).
- The alarm is simulated from the recorded numbers. It rings at once when both numbers are within 5 beats of each other. Real monitors use different rules, and some wait longer.
- This is a research demo for recordings, not a medical device. No midwife or doctor has used it yet.

<details>
<summary><b>All methods, and the result by birth</b></summary>

| Wrong seconds found, all with as many false flags as the alarm | 50 test births | 25 design births |
|---|---|---|
| Simulated monitor alarm | 31% | 15% |
| A rule that waits as long as my AI | 39% * | 26% |
| A rule that may read the whole recording | not run | 38% |
| Boosted trees, a simpler AI | 50% * | 42% |
| **My AI** | **58%** | **48%** |

\* [Run later](docs/PROTOCOL.md#after-the-locked-test), outside the plan. The design births are the ones I built my AI with. What counts is the result on the test births.

To compare at equally many false flags, the limit from which my AI flags a second was set on the test births. The rule for that was written down before the scoring. With the limit I had fixed beforehand it found 70% and flagged 6.0% of the correct seconds by mistake.

| Share of wrong seconds found | Simulated monitor alarm | My AI | Correct seconds flagged by mistake |
|---|---|---|---|
| The 27 births with few wrong numbers, under 5% of the checked seconds | 7% | **26%** | 1.6% and 1.4% |
| The 12 births in the middle, 5 to 30% | 16% | **32%** | 3.5% and 1.5% |
| The 11 births with the most, 30% or more | 39% | **73%** | 13.9% and 19.1% |
| Settings of the demo, fixed in advance on other births | 31% | **70%** | 3.3% and 6.0% |

A flagged number under 110 counts as found too, although my AI only asks there. On the test births that was 34% of what it found.

</details>

## Run it

You need Git and Node 22.12 or newer:

```bash
git clone https://github.com/sebastiandrazsky/whose-heartbeat.git
cd whose-heartbeat/web
npm ci
npm run build
npm run preview
```

Then open the address it prints, `http://localhost:4173/`. `npm test` runs the tests of the AI in the browser.

To repeat the scoring, open a second terminal in the folder `whose-heartbeat`. You need [uv](https://docs.astral.sh/uv/) and disk space: about 1 GB on a Mac with an Apple chip, about 6 GB on Linux.

```bash
cd pipeline
uv sync
uv run python -m heartbeat.fetch
uv run python -m heartbeat.evaluate --role test --check
```

The scoring takes less than a minute and compares every figure with the stored result. `uv run python -m heartbeat.pair` finds the matches between belt and electrode recordings again.

You can train a network again, too: `uv run python -m heartbeat.train --hold test:0`. On a laptop that takes a few minutes and writes over the file in `models`. `git restore models` brings mine back.

The last command runs every check of this repository. It takes ten minutes or more. The preview may stay open in its own window.

```bash
cd ../web
npx playwright install chromium webkit
cd ..
node scripts/verify.mjs
```

## What is where

| | |
|---|---|
| [`web`](web) | The app, in TypeScript. No server |
| [`pipeline`](pipeline) | Matching, training and scoring, in Python with PyTorch |
| [`benchmark`](benchmark/README.md) | The matched births, and one command to test your own method on them |
| [`results`](results) | Every stored result. [`claims.json`](claims.json) ties the percentages in this text to them, and [`verify.mjs`](scripts/verify.mjs) checks it |
| [`SPEC.md`](SPEC.md) | What the software must and must not do |
| [`docs`](docs) | [Method and all results](docs/METHOD.md), [test plan](docs/PROTOCOL.md), [sources](docs/SOURCES.md), [engineering log](docs/CORRECTIONS.md), [glossary](docs/GLOSSARY.md), [the film in words](docs/TRANSCRIPT.md), [decisions](docs/decisions) |

## What comes next

A first case review with midwives and doctors: ten recordings, half with my list and half without. Then recordings from a second hospital. Then a test beside a running monitor, where nobody acts on it yet. [The scope in detail](docs/METHOD.md#scope).

## Sources and credit

- Recordings, expert labels and an earlier network for this problem: Samuel Boudet and colleagues, Lille Catholic Hospitals ([paper, 2022](https://doi.org/10.3390/bios12090691), [data](https://github.com/utsb-fmm/FHRMA), GPL-3.0). The women had agreed in writing to the use of their data, and the hospital's review board had approved it (IRB 00013355). [How their network relates to this test](docs/PROTOCOL.md#the-published-network-for-reference). No code of theirs is used here.
- A newer network, [CleanCTG](https://arxiv.org/abs/2508.10928) (Wong and colleagues, Oxford), also looks for the mother's heart rate, among other errors. It learned from errors that were added to clean recordings.
- Built by Sebastian Drazsky, 17, during ForgeHacks December 2026.
- Libraries: PyTorch, NumPy, SciPy, scikit-learn, Vite and Playwright. Typefaces: Besley and Schibsted Grotesk.

GPL-3.0, like the data it is built on. See [LICENSE](LICENSE).
