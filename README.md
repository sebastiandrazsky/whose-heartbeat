# Whose Heartbeat? An AI that finds when a birth monitor was wrong

**During a birth, the heart monitor can pick up the mother's heartbeat and show it as the baby's. The number can look normal while the baby is in trouble. My AI goes through the recording afterwards and marks where to look, so that midwives and doctors can learn from it for the next birth.**

This mix-up can delay help. In 13 of 34 closed legal cases in Canada in which babies were harmed or died, experts judged that it had delayed the birth, by about 44 minutes on average ([Oppenheimer et al., 2025](https://doi.org/10.1016/j.jogc.2025.103128)).

**[Open it in your browser](https://sebastiandrazsky.github.io/whose-heartbeat/)**. No login, nothing to install, nothing to connect. Or [run it yourself](#run-it). Judging? [This three-minute tour](docs/JUDGING.md) says where to click and where the proof for each criterion is.

**Does it work?** My AI is a small neural network that I trained myself, no language model. I tested it once, on 50 birth recordings it had never seen. It found **58%** of the seconds in which the monitor was wrong. Some monitors already warn when the two hearts show nearly the same number. I simulated such an alarm: it found **31%**, with equally many false flags. In the most dangerous seconds, when a normal number hid a slow heart, that alarm let 82% pass. With the more sensitive settings of the demo my AI let 8% pass: it flagged the others or said "can't tell". It marks where to look, and a person decides. [Results and limits](#results)

![A recorded birth at 1:59:20. The monitor says 137. The electrode on the baby's head says 61. The mother's pulse, a dotted line, runs close to the monitor's line. The headline says: You took 137 for the baby's heart. It was most likely the mother's. My AI caught 29 of these 31 seconds, a simulated alarm 3. Below, a mother lies on her back: the belt was on the left dot, most likely the mother, and the blue dot is the baby.](docs/images/reveal.png)

*The moment I chose to open the demo.* The monitor says 137, a normal number for a baby. In the same second, the sensor on the baby's head (electrode) says 61. The mother's pulse was 127 just before and 134 just after, so the 137 was most likely hers. The wrong number stayed for about 31 seconds, and the electrode could check 27 of them. My AI flagged 29 of the 31 without seeing the electrode, a simulated alarm 3. The recording does not say how the baby did.

**Software for the hardware that is already there.** AI makes software easier to build every year. Hardware is still the bottleneck: a new monitor has to be bought and installed, room by room. The weak spot here is physical, a belt that can catch the wrong heart. So I built software that gets more out of the monitors already there. It reads what a monitor can already store: the belt's number, the mother's pulse and, if there are any, the contractions.

**What is new?** 75 births in public files that have both the belt and the electrode, matched by their contraction curves. A test on them that anyone can repeat, with the baby's own sensor as the judge. And a review in which a person decides before the AI answers.

A solo entry by a 17-year-old, built during ForgeHacks.

## Why this matters to me

I was there when someone was being born. There was a major complication. The technology failed. They almost didn't make it.

I'm keeping private who it was and what failed. I can't go back to that birth. But my AI can go back through other births. Every recording here is from one of those: public data from a hospital in Lille, France.

## The problem

A birth monitor listens through a belt on the mother's belly, and the belt can find her heart instead of the baby's.

- **It is common.** In one hospital in [Ottawa](https://doi.org/10.1016/S1701-2163%2815%2930408-4), it happened at least once in 721 of 1,313 recordings (55%). In 35 of them this might have led to harm.
- **It is easy to miss.** In the [34 Canadian cases](https://doi.org/10.1016/j.jogc.2025.103128), the records showed no sign that staff had noticed. British guidance asks staff to tell the two hearts apart at least every five minutes in the second stage of labour ([NICE NG229, 1.4.35](https://www.nice.org.uk/guidance/ng229/chapter/Recommendations)).
- **It is hard to find.** For [a study in Lille](https://doi.org/10.3390/bios12090691), two experts read the same recordings without seeing the electrode: one found 61% of the false signals, the other only 16%. For the Canadian study, three experts went through the last two hours of every birth in steps of ten minutes. They conclude that such harm may be preventable, by teaching staff about the mix-up and by routinely using technology that detects it. My AI gives that teaching real moments to look at.

**Why not put an electrode on every baby?** It can only be attached after the waters have broken, and it can pass on an infection. Where a baby has one, it is far more reliable than the belt, and my AI is meant for the births without one. The demo uses births with an electrode only so that you can see whether my AI was right.

[Where each figure comes from](docs/SOURCES.md)

**Why afterwards?** After a birth a team has time to look, and what it learns can help at the next one. My AI is built and tested for finished recordings. It answers 18 seconds after each moment, so [a test beside a running monitor](docs/METHOD.md#could-it-warn-during-a-birth) can come later.

## What you can do with it

1. **Hold the sensor.** The first page puts you in one second of a real birth. Slide the monitor's sensor from one heart to the other and choose. Then the electrode answers.
2. **Review a birth.** My AI reads 11 births, 22 hours, in a few seconds. It marks every five-minute box *look again*, *can't tell* or *no mix-up found*, and lists the moments it doubts: [153 of them](results/demo_list.json), together about two and a half hours. For 7 of the 22 hours it says "can't tell" instead of guessing. You decide first. Then my AI and a simulated alarm answer, and in 77 of the moments the electrode can answer too.
3. **Leave with a record.** One row per moment with your decision, to print or save as a table. Where the baby had an electrode, it also says how long a normal number hid a slow heart.
4. **Open your own file.** The research format of these recordings (`.fhrm`) or [a table](docs/METHOD.md#what-it-does) (`.csv`). A sister network reads it, trained the same way on all 75 births. The file never leaves your computer.

![The review of Birth 5, 156 minutes in 32 boxes: 11 black for look again, 3 striped for can't tell, 18 white for no mix-up found. Below, one listed moment after the decision. The monitor's line falls from about 170 into the usual range and then runs along the mother's dotted pulse, while the blue line of the electrode lies near 80. At the marked second the monitor says 143 and the electrode 84. The page says: You decided: the mother's. The electrode agrees that this was not the baby. In 31 of the 49 wrong seconds the baby's heart was slow: mostly around 84, lowest 72.](docs/images/review.png)

The demo holds 11 of the 50 test births, chosen by [a fixed rule](pipeline/heartbeat/library.py): the electrode shows the monitor wrong for at least 20 seconds in a row and at another time right for as long. Stretches that begin in the first two minutes or reach into the last 20 seconds don't count. This leaves out one birth.

## How my AI works

![A drawing of a birth and of what comes afterwards. The mother lies on her back with three sensors on her: one for her pulse, one for contractions, and the belt sensor. All three lead to the birth monitor. The belt sensor's line starts at the mother's heart, not at the baby's, and the monitor shows 137, most likely the mother. In blue, a line from the baby's heart through an electrode on the baby's head shows 61, the baby. Afterwards the stored recording goes to my AI in the browser, then come a list of moments, a person who decides, and a record. A dotted blue line leads from the electrode to the AI: it teaches the AI and checks it, and is never an input.](docs/images/devices.png)

It is a [small network of my own](pipeline/heartbeat/model.py), not a chatbot: 11 layers, 65,857 parameters, trained on a laptop with about 700 recording files. For every second it looks back over about eleven minutes of the belt, the mother's pulse and the contractions. That long memory matters. On the 25 births I built it with (the design births), my AI found 48% of the wrong seconds. The same network, with layers that look back only 22 seconds, found [31%](docs/decisions/0003-a-small-network-with-a-long-memory.md). For each second it says how likely it is that the number on the screen is not the baby's. It [never sees the electrode](web/test/blind.test.ts), and it runs in your browser.

**Why not simply compare the two heart rates?** Because in half of the wrong seconds of the test, the mother's sensor gave no number to compare with. Where it gave one, my AI found 85% of the wrong seconds and the alarm 62%, with equally many false flags. When her sensor had been silent for more than a minute, the alarm found 0% and my AI, with the settings of the demo, 44%. In this silent time it also flagged 12% of the correct seconds, and to all the rest it said "can't tell". I also built a simple rule that may read the whole recording, before and after each second. It found 38% on the design births, [my AI 48%](docs/METHOD.md#results).

**Who told it the truth?** The recordings from the belt and from the electrode were public, but as separate files without a list of what belongs together. Both hold the same contraction curve, number for number. That is how I [found the pairs](docs/decisions/0001-pair-the-public-files.md) of 75 births. So the electrode could teach my AI, beside the labels of the hospital's experts, and anyone can repeat the test with it as the judge. My first network had learned from the experts' labels alone. It found 90% of what they had marked, but in 80% of the time in which a baby's heart really was slow, it said "the mother" ([an early check](results/early_networks.json) on 16 recordings). It would have explained away exactly the heartbeats that matter most. So I started again, with the electrode as the teacher. Today a number under 110 is never called the mother's. My AI asks whose it is. In the test, with the settings of the demo, it asked in 11% of the seconds in which a baby's heart really was slow, as often as the alarm rang (11%).

**What about the network from Lille?** That team published one in 2022. It learned from the recordings I test on, so a fair race needs it trained again without them. That race is on my list, and [its published figures stand next to mine](docs/METHOD.md#the-network-from-lille). What I add is a test that anyone can repeat, with the baby's own sensor as the judge, and a review in which a person decides first. Both are open to any network, also to theirs. Mine answers after 18 seconds, which allows a later test beside a running monitor.

**It knows when to stop.** Without enough to go on it says "can't tell". If the monitor shows less than 110, it only asks whose heart that is, because it could be the baby's own, slowing down. [No answer ever says that the baby is fine](docs/decisions/0002-never-say-the-baby-is-fine.md).

## Results

The recipe for the network and the test were [written down first](docs/PROTOCOL.md). Then my AI was [scored once](results/test.json) on the 50 test births, with the electrode as the judge. Five networks read them, ten births each, and each was trained without its ten (five-fold cross-validation, so the other 40 were in its training). Before I split the births, an early test of a simpler model had looked at all 75. [No choice came from it](docs/PROTOCOL.md#births).

![Two rows of columns. Each column is one birth, as wide as the time its monitor was wrong. Black was found, white was missed. Top row, my AI: most of the wide columns are black, two of the six widest and many narrow ones stay almost white. Bottom row, the simulated alarm: about half as much black.](docs/images/evidence.png)

| With equally many false flags, 3.3% of the correct seconds | Wrong seconds found |
|---|---|
| Simulated monitor alarm | 31% |
| **My AI** | **58%** |

In 45 of the births something was wrong: my AI found more in 29 births, the alarm in 4, and in 12 they were equal. If the births are drawn again at random, my lead over the simulated alarm lies between 18 and 38 points in 95 of 100 draws.

**The dangerous seconds** are those in which a normal number hides a slow heart. With the settings of the demo my AI let 8% of them pass without a flag or a "can't tell", the simulated alarm 82%, and an alarm that also reports a silent sensor 58%. Of the correct seconds it flags 6.0% by mistake there, and in 28% it answers "can't tell". On the design births (the 25 births I designed it with, no test result), my AI flagged 39% of these seconds and the alarm 2%. In another 49% my AI said "can't tell".

**Wrong numbers that look normal** (110 or more) are the hardest to see. On the design births my AI found 33% of them, the alarm 3%, with equally many false flags.

**Of the methods I built, my AI found the most.** On the 25 design births, boosted trees on the same inputs found 42% and my AI 48%. In [a later run on the test births](docs/PROTOCOL.md#after-the-locked-test), outside the plan and noted by hand, it was 50% against 58%. The range of the lead over the trees goes from -2 to +18 points.

**It is ahead in all three groups of births:** 26% against 7% in the 27 births with few wrong numbers, 32% against 16% in the 12 births in the middle, 73% against 39% in the 11 births with the most, which hold 66% of all wrong seconds. The false flags are equal over all 50 births together. In these 11 it was 19% against 14%. Only 5 of the 11 are in the demo. My AI can also miss almost a whole birth: in two of the six with the most wrong seconds it found 25 of 704 (Birth 2 and Birth 9 in the demo).

**Of the listed moments the electrode could check, most were real:** [52 of 83](docs/METHOD.md#results) on the design births.

*Wrong* means more than 20 beats a minute away from the electrode, for whatever reason. On the 50 test births, in 38% of these seconds the screen was within 10 beats of the mother's pulse. In 50% of the wrong seconds the mother's sensor gave no number. Where it gave one, the screen was that close to her pulse in three of four seconds. The rest can be noise, or a slow heart counted twice. A flagged number under 110 counts as found too, although my AI only asks there. On the design births that was 67% of what it found.

**Limits**

- One hospital and one brand of monitor. The recordings carry no patient numbers, so another hour of a test birth may have been in the training.
- In design births with few wrong numbers, the electrode confirmed 2 of the 10 listed moments it could check. So a person decides each one.

<details>
<summary><b>All methods, and the settings of the demo</b></summary>

**Whole stretches.** With the settings of the demo my AI caught 108 of the 132 wrong stretches that lasted 15 seconds or more, the alarm 53. Caught means five flagged seconds in a row. The alarm rang at least once in [76](docs/PROTOCOL.md#after-the-locked-test).

| Wrong seconds found, all with as many false flags as the alarm | 50 test births | 25 design births |
|---|---|---|
| Simulated monitor alarm | 31% | 15% |
| A rule that waits as long as my AI | 39% * | 26% |
| A rule that may read the whole recording | not run | 38% |
| Boosted trees, a simpler AI | 50% * | 42% |
| **My AI** | **58%** | **48%** |

\* [Run later](docs/PROTOCOL.md#after-the-locked-test), outside the plan. These figures were noted by hand, the output was not kept.

For this comparison, the limit from which my AI flags a second was set on the test births themselves, so that it makes as many false flags as the alarm. The plan had said so before the test. With the limit I had fixed beforehand it found 70% and flagged 6.0% of the correct seconds by mistake.

The 25 [design births](results/opponents.json) are the ones I built it with. What counts is the result on the test births.

| Share of wrong seconds found | Simulated monitor alarm | My AI | Correct seconds flagged by mistake |
|---|---|---|---|
| The 27 births with few wrong numbers, under 5% of the checked seconds | 7% | **26%** | 1.6% and 1.4% |
| The 12 births in the middle, 5 to 30% | 16% | **32%** | 3.5% and 1.5% |
| The 11 births with the most, 30% or more | 39% | **73%** | 13.9% and 19.1% |
| Settings of the demo, fixed in advance on other births | 31% | **70%** | 3.3% and 6.0% |
| The same, up to a minute after the last number from the mother's sensor | 39% | **76%** | 4.2% and 4.4% |

The simulated alarm rings at once when the baby's and the mother's number are within 5 beats of each other. Real monitors use different rules, and some wait longer.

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

To repeat the scoring you also need [uv](https://docs.astral.sh/uv/) and disk space: about 1 GB on a Mac with an Apple chip, about 6 GB on Linux.

```bash
cd ../pipeline
uv sync
uv run python -m heartbeat.fetch
uv run python -m heartbeat.evaluate --role test --check
```

`uv run python -m heartbeat.pair` finds the matches between belt and electrode recordings again.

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
| [`results`](results) | Every stored result. [`claims.json`](claims.json) ties the percentages in this text to them, and [`verify.mjs`](scripts/verify.mjs) checks it. [SPEC.md](SPEC.md), rule 17, names the exceptions |
| [`SPEC.md`](SPEC.md) | What the software must and must not do |
| [`docs`](docs) | [Method and all results](docs/METHOD.md), [test plan](docs/PROTOCOL.md), [sources](docs/SOURCES.md), [engineering log](docs/CORRECTIONS.md), [glossary](docs/GLOSSARY.md), [the film in words](docs/TRANSCRIPT.md), [decisions](docs/decisions) |

## Scope

This is a research demo for recordings, not a medical device. My next steps: a first case review with midwives and doctors, recordings from a second hospital, and a test beside a running monitor, where nobody acts on it yet. [The scope in detail](docs/METHOD.md#scope).

## Sources and credit

- Recordings, expert labels and an earlier network for this problem: Samuel Boudet and colleagues, Lille Catholic Hospitals ([paper, 2022](https://doi.org/10.3390/bios12090691), [data](https://github.com/utsb-fmm/FHRMA), GPL-3.0). [How their network relates to this test](docs/PROTOCOL.md#the-published-network-for-reference). No code of theirs is used here.
- A newer network, [CleanCTG](https://arxiv.org/abs/2508.10928) (Wong and colleagues, Oxford), also looks for the mother's heart rate, among other errors. It learned from errors that were added to clean recordings.
- Built by Sebastian Drazsky, 17, during ForgeHacks December 2026.
- Libraries: PyTorch, NumPy, SciPy, scikit-learn, Vite and Playwright. Typefaces: Besley and Schibsted Grotesk.

GPL-3.0, like the data it is built on. See [LICENSE](LICENSE).
