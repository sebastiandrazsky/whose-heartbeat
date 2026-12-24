# Whose Heartbeat?

**During a birth, the heart monitor can pick up the mother's heartbeat and show it as the baby's. A baby in trouble then looks fine. This AI goes through the recording afterwards and finds those minutes, so that midwives and doctors can learn from them for the next birth.**

**[Open it in your browser](https://sebastiandrazsky.github.io/whose-heartbeat/)**. No login, nothing to install, nothing to connect. Judging? [This three-minute tour](docs/JUDGING.md) says where to click.

![A recorded birth at 1:59:20. The monitor says 137. The mother's pulse was 127 just before and 134 just after. The electrode on the baby's head says 61. The headline says that the AI flagged nearly all of these seconds without the electrode, and that a simulated alarm rang in few of them.](docs/images/reveal.png)

## Why I built this

I was there when someone was being born. There was a major complication. The technology failed. They almost didn't make it.

I won't say who it was, or what failed. It's personal. I can't go back to that birth, and I don't claim that this project would have helped. But my AI can go back through other births.

The one in the picture is such a birth. Its recording is public, and I picked the moment by hand. The monitor said 137, a normal number for a baby. In the same second, a small sensor on the baby's head said 61. The monitor had most likely found the mother's heart.

## In one minute

- **The problem.** A birth monitor listens through a belt on the mother's belly. The belt can find her heart instead of the baby's. The screen still calls it the baby's, and the number looks normal, even while the baby's heart is slow.
- **What this does.** The AI reads the stored recording in your browser and lists the moments it doubts. You decide first. Then the AI, a simulated alarm and the baby's own sensor answer. You leave with a record.
- **Does it work?** On 50 births it had never seen, the AI noticed **58% of the wrong seconds**. A simulated monitor alarm with the same share of false flags noticed 31%.
- **What is new.** The recordings from the belt and from the baby's head were public, but as separate files without a list of what belongs together. Both hold the same contraction curve, number for number. That is how I found the pairs of 75 births. So the baby's own sensor could teach the AI, and anyone can repeat the test with it as the judge.
- **What it is not.** A medical device. It has never been used during a birth, and no midwife or doctor has tried it yet.

## How it meets the criteria

| Criterion | What to look at | Proof |
|---|---|---|
| Real-world impact and relevance | A known cause of late decisions at births, and a list of the minutes a review team should look at | [The problem, with its sources](#the-problem), film 0:59 to 1:30 |
| Technical implementation and AI use | My own network, trained for this one question and tested once on 50 unseen births | [Result](results/test.json), [test plan](docs/PROTOCOL.md), [the network](pipeline/heartbeat/model.py), [a test that it never sees the baby's sensor or the future](web/test/blind.test.ts), film 1:31 and 2:12 |
| Innovation and creativity | Two public sets of files, joined by their contraction curves, so that the baby itself is the judge | [How the files were matched](docs/decisions/0001-pair-the-public-files.md), [the code](pipeline/heartbeat/pair.py), film 2:01 |
| Execution and completeness | A question to answer, 11 births to review, a record to print, your own files, an evidence page. No server | [The demo](https://sebastiandrazsky.github.io/whose-heartbeat/), [the tests that click through it](web/e2e/journey.spec.ts), [run it yourself](#run-it), film 1:03 and 1:36 |
| Presentation and communication | A film under three minutes, a tour, plain words, and a list of my mistakes | [Tour](docs/JUDGING.md), [film transcript](docs/TRANSCRIPT.md), [corrections](docs/CORRECTIONS.md), [glossary](docs/GLOSSARY.md) |

## The problem

It is not rare. In one hospital in [Ottawa](https://doi.org/10.1016/S1701-2163%2815%2930408-4), the mother's pulse was shown as the baby's at least once in 721 of 1,313 monitored labours (55%). In 35 of them this might have led to harm.

Doctors in Canada reviewed 34 closed legal cases of babies who were harmed or died from a lack of oxygen around birth. In 13 of them, experts judged that this mix-up had delayed the birth, by about 44 minutes on average. To find it, three of them went through the last two hours of every birth by hand, in steps of ten minutes. The records showed no sign that staff had noticed ([Oppenheimer et al., 2025](https://doi.org/10.1016/j.jogc.2025.103128)).

British guidance asks staff to tell the two hearts apart at least every five minutes in the second stage of labour ([NICE NG229, 1.4.35](https://www.nice.org.uk/guidance/ng229/chapter/Recommendations)). Whether that worked has to be found afterwards, in hours of a line that looks normal. That is where this tool helps: when midwives and doctors go through a birth to learn from it.

**Why only afterwards?** Because that is what the test can support. It can't help the baby in the recording. It can show a team where its monitor probably did not follow the baby, so that they know what to watch for at the next birth. [Could it warn during a birth?](docs/METHOD.md#could-it-warn-during-a-birth)

## What you can do with it

1. **Hold the sensor.** The first page puts you in one second of a real birth. Slide the monitor's sensor from one heart to the other, choose, and the sensor on the baby's head answers. Then see the whole birth on one line, black where the AI doubts the number.
2. **Review a birth.** The AI reads 11 births, 22 hours, in a few seconds and marks every five minutes: *look again*, *can't tell* or *no mix-up found*. It brings you to the moments it doubts. It never answers before you do. These are the test births in which the monitor was wrong for at least 20 seconds in a row, so they are not typical, and no network reads a birth it was trained on.
3. **Leave with a record.** One row per moment with your decision, to print or save as a table. Where the baby had a sensor on its head, it also says how long a normal number hid a slow heart and asks about the stretches the AI left out.
4. **Open your own file.** The hospital's research format (`.fhrm`) or a table (`.csv`, four rows a second, columns `belt` and `mother`, and `contractions` and `electrode` if there are any). It never leaves your computer.

It needs no new hardware. It works with the numbers the monitor already stores.

## How the AI works

![A drawing of a birth and of what comes afterwards. The mother lies on her back with three sensors on her: one for her pulse, one for contractions, and the belt sensor. All three lead to the birth monitor. The belt sensor's line starts at the mother's heart, not at the baby's, and the monitor shows 137, most likely the mother. In blue, a line from the baby's heart through an electrode on the baby's head shows 61, the baby. Afterwards the stored recording goes to my AI in the browser, then come a list of moments, a person who decides, and a record. A dotted blue line leads from the electrode to the AI: it teaches the AI and checks it, and is never an input.](docs/images/devices.png)

It is a small causal convolutional network of my own, not a chatbot: 11 layers, 65,857 parameters, written in PyTorch and trained on a laptop with about 700 recording files. Where the baby's own sensor was missing, it learned from the labels of the hospital's experts. The baby's own sensor alone decides the test. For every second it looks back over about eleven minutes of three signals, the belt, the mother's pulse and the contractions. Then it says how likely it is that the number on the screen is not the baby's. In the browser it is plain TypeScript, and [a test](web/test/parity.test.ts) checks that both versions give the same answers.

**Why not simply compare the two heart rates?** In 50% of the wrong seconds the mother's sensor gave no number, so there was nothing to compare the screen with. After more than a minute without one, the alarm noticed 0% and the AI 44%. In this silent time it also flagged 12% of the correct seconds.

**It knows when to stop.** Without enough to go on it says "can't tell". Under 110 it only asks whose number it is, because that could also be a baby in trouble. [No answer ever says that the baby is fine](docs/decisions/0002-never-say-the-baby-is-fine.md).

## Results

The recipe for the network and the test were [written down first](docs/PROTOCOL.md). Then the 50 test births were scored once.

| Share of wrong seconds noticed | Simulated monitor alarm | Whose Heartbeat? | Correct seconds flagged by mistake |
|---|---|---|---|
| All 50 births | 31% | **58%** | 3.3% for both |
| The 27 births with few wrong numbers, under 5% of the checked seconds | 7% | **26%** | 1.6% and 1.4% |
| Settings of the demo, fixed in advance on other births | 31% | **70%** | 3.3% and 6.0% |

Wrong means more than 20 beats a minute away from the sensor on the baby's head, whatever the reason. In 38% of these seconds the screen was within 10 beats of the mother's pulse. In half of them her sensor gave no number, so nobody can say whose it was. With the settings of the demo the AI also answers "can't tell" in 28% of the correct seconds.

**Where it is weak.**

- The 58% comes mostly from 11 births in which the screen was wrong very often. They hold 66% of all wrong seconds.
- Births with few wrong numbers are harder, and there most entries on its list are false alarms. The list also misses some: 34 wrong stretches in the 11 births of the demo.
- A wrong number that looks normal is harder to notice: where it was 110 or more, the AI noticed 33% and the alarm 3%, counted on the 25 births it was designed with. That is not a test result.
- The alarm is simulated from the recorded numbers. Makers use different rules.
- All recordings come from one hospital and one brand of monitor. Each test birth was read by a network trained without it, but with the other 40. The files have no patient numbers, so I can't rule out that another hour of a test birth was in the training.
- For a finished recording, an earlier network by the Lille team is probably the stronger detector. [How the two compare](docs/METHOD.md#results).

[The full method and all results](docs/METHOD.md) answer the harder questions: could the belt have counted a slow heart twice, could the AI warn during a birth, what slips through, stronger opponents, and where the gain comes from.

## Run it

To use it you need nothing but [the demo page](https://sebastiandrazsky.github.io/whose-heartbeat/). To run it on your own computer you need Git and Node 22.12 or newer:

```bash
git clone https://github.com/sebastiandrazsky/whose-heartbeat.git
cd whose-heartbeat/web
npm ci
npm run build
npm run preview
```

Then open the address it prints, `http://localhost:4173/`. `npm test` runs the tests of the AI in the browser.

To repeat the scoring you also need [uv](https://docs.astral.sh/uv/), Git and disk space: about 1 GB on a Mac with an Apple chip, about 6 GB on Linux, where PyTorch brings its graphics libraries along. No graphics card is needed.

```bash
cd ../pipeline
uv sync
uv run python -m heartbeat.fetch
uv run python -m heartbeat.evaluate --role test --check
```

`uv run python -m heartbeat.pair` finds the matches between belt and electrode recordings again from the raw files, in one to two minutes.

`node scripts/verify.mjs` runs every check of this repository (once, before it: `npx playwright install chromium webkit` in `web`), and `node scripts/verify.mjs --self-test` shows that the checks on files, numbers and texts fail on broken input. The self-test needs ffmpeg.

## Scope

This is a research demo for recordings, not a medical device. First comes a real case review with midwives and doctors, then recordings from a second hospital. Only after that a test beside a running monitor, where nobody acts on it. [All limits in detail](docs/METHOD.md#scope).

## Sources and credit

- Recordings, expert labels and an earlier network for this problem: Samuel Boudet and colleagues, Lille Catholic Hospitals ([paper, 2022](https://doi.org/10.3390/bios12090691), [data](https://github.com/utsb-fmm/FHRMA), GPL-3.0). [How their network relates to this test](docs/PROTOCOL.md#the-published-network-for-reference). No code of theirs is used here.
- A newer network, [CleanCTG](https://arxiv.org/abs/2508.10928) (Wong and colleagues, Oxford), also looks for the mother's pulse, among other errors. It learned from errors that were added to clean recordings.
- Built by Sebastian Drazsky during ForgeHacks December 2026. [What went wrong on the way, and what changed](docs/CORRECTIONS.md).
- Libraries: PyTorch, NumPy, SciPy, scikit-learn, Vite and Playwright. Typefaces: Besley and Schibsted Grotesk.

GPL-3.0, like the data it is built on. See [LICENSE](LICENSE).
