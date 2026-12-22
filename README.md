# Whose Heartbeat?

A birth monitor can show the mother's pulse as the baby's. Whose Heartbeat? goes back through the recording and asks, for every five minutes of the birth: whose heart was that?

**[Open it in your browser](https://sebastiandrazsky.github.io/whose-heartbeat/)**. No login, nothing to install, no hardware.

![A recorded birth at 1:59:20. The monitor says 137. The mother's last number was 127. The electrode on the baby's head says 61.](docs/images/reveal.png)

On 50 births it had never seen, the software noticed **58% of the wrong seconds**. A simulated monitor alarm with the same share of false flags noticed 31%.

Why not simply compare the two numbers? In 50% of the wrong seconds the mother's sensor gave no number, so there was nothing to compare the screen with. After more than a minute without one, the alarm noticed 0% and the software 44%, while it also flagged 12% of the correct seconds.

## The problem

During labour a belt sensor listens for the baby's heart through the mother's skin. It can slip onto the mother's own pulse. The number on the screen still looks healthy, and the baby's own heart is nowhere on it. An electrode on the baby's head would settle it, but it can only be attached once the waters have broken and it can pass on an infection, so [births start with the belt](https://doi.org/10.1016/j.ijgo.2015.06.020).

Doctors in Canada reviewed 34 closed legal cases of babies harmed by lack of oxygen at birth. In 13 of them, experts judged that this mix-up had delayed the birth, by about 44 minutes on average. The records showed no sign that staff had noticed ([Oppenheimer et al., 2025](https://doi.org/10.1016/j.jogc.2025.103128)).

British guidance asks staff to tell the two hearts apart at least every five minutes in the second stage of labour, and every hour before that ([NICE NG229, 1.4.35 and 1.4.5](https://www.nice.org.uk/guidance/ng229/chapter/Recommendations)). Whether that happened, and what the monitor was following in between, has to be found in hours of recording afterwards.

## What it does

It is made for the people who go back through a birth: midwives and doctors in a case review, and the lead midwife for fetal monitoring who prepares it.

- **It reads the whole recording first.** The 11 births of the demo, 22 hours together, take a few seconds inside the browser.
- **It keeps the five-minute record.** Each block gets one of three marks: *look again*, *can't tell*, or *no mix-up found*, with the reason.
- **It brings you to the moments it doubts.** You see the screen, the mother's pulse and the alarm on the same second, and you decide.
- **Only then do the software and the electrode answer.** The software gives its reason. Where an electrode was attached, it shows whether the screen was right. At the end you also decide on the stretches the software left off its list.
- **It hands you a record.** One row per moment with the numbers behind it, your decision and the time of day, plus your remarks, to print or save as a table.

It works with the numbers the monitor already stores: the belt, the mother's pulse and the contractions. It opens files in the hospital's research format (`.fhrm`) and tables (`.csv`, four rows a second, columns `belt` and `mother`, and `contractions` and `electrode` if there are any). Your own files never leave your computer.

Judging? [This three-minute tour](docs/JUDGING.md) says where to click and which parts are recorded or simulated.

## What it says

| Answer | Meaning |
|---|---|
| Likely not the baby | The mother's sensor works, and the number on the screen is probably not the baby's. True for about seven of ten flagged seconds. |
| Possibly not the baby | The same without a number from the mother's sensor. True for about one in three. |
| Can't tell | The reading can't be trusted at this second. |
| No mix-up found | The software found no mix-up. It says nothing about the baby's health. |
| Low number. No mix-up found | Under 110, and nothing in the numbers points to the mother. This is not a check of the baby's health. |
| Low number. Whose is it? | A low number may be the mother's pulse, or a baby in trouble. Under 110 the software never says "not the baby". |

[Why no answer ever says that the baby is fine](docs/decisions/0002-never-say-the-baby-is-fine.md).

## Results

<!-- numbers from results/test.json -->
The test covers 50 births the software had never seen, scored once. Each was read by one of five networks that had been trained without it, though with the other 40 test births. For 654 minutes belt and electrode were close enough or far enough apart to say who was right. In 83 of these minutes the screen was wrong, spread over 45 births.

| Share of wrong seconds noticed | Simulated monitor alarm | Whose Heartbeat? | Correct seconds flagged by mistake |
|---|---|---|---|
| All 50 births | 31% | **58%** | 3.3% for both |
| Range when the births are drawn again at random | 19 to 43% | 42 to 73% | |
| Only seconds with a number from the mother's sensor, false flags matched again | 62% | **85%** | 4.8% for both |
| Settings of the demo, fixed in advance on other births | 31% | **70%** | 3.3% and 6.0% |
| The same, while the mother's sensor was working | 39% | **76%** | 4.2% and 4.4% |
| The middle of the 28 births with half a minute or more of wrong numbers | 21% | **55%** | 3.3% for both |
| Without the birth that was wrong the longest | 29% | **56%** | 3.1% and 3.1% |

In the first row the two are 18 to 38 points apart when the births are drawn again. The software noticed more in 29 births, the alarm in 4, and in 12 they were equal. To compare at equal false flags, the software's threshold was set on these births. The settings of the demo were fixed before, on the design births. With them the software caught 108 of 132 mix-ups of 15 seconds or more, the alarm 53.

**The most dangerous seconds look normal: 110 or more on the screen, the baby under 100. With the settings of the demo the software questioned 92% of them.** It flagged the number or answered "can't tell". The simulated alarm questioned 18%, and 42% with an extra reminder to put the mother's sensor back on.

**The price is a second look.** With the same settings, of the correct seconds the software questioned 34%, mostly while the mother's sensor was silent. The alarm questioned 3%, with the reminder 26%.

**Slow hearts.** When a baby's heart really was under 110 and the screen said so, the software suspected the mother in 11% of the seconds, as often as the alarm (11%). So under 110 it asks whose number it is and never says "not the baby".

**The five-minute record**, measured on the 25 design births: 35 blocks were marked *look again*, and 24 of them held a mix-up of 15 seconds or more. 59 were marked *no mix-up found*, and 3 of them held one. The alarm with the reminder: 17 of 37, and 2 of 48.

**Stronger opponents**, tested on the 25 design births: with the software's waiting time and the best of 72 settings the alarm reached 26%, boosted trees on the same inputs 42% and the network 48%, too close to call on so few births ([`results/opponents.json`](results/opponents.json)). When the mother's pulse arrives 12 seconds late, the alarm drops from 15% to 8% and the network from 48% to 36% ([`results/experiments.json`](results/experiments.json)). The [network that the Lille team published in 2022](docs/PROTOCOL.md#the-published-network-for-reference) noticed 90% of the wrong seconds on these births ([`results/published_network.json`](results/published_network.json)). It had learned from them, and it reads a finished recording from both ends.
<!-- numbers from results/test.json -->

The numbers of the 50 births are in [`results/test.json`](results/test.json). The method was [written down before the locked births were scored](docs/PROTOCOL.md).

## What this project adds

**An open test that asks whether a birth monitor is showing the baby, and lets the baby's own electrode answer.** Public recordings come with experts' opinions about what the belt was following. For some births the belt and the electrode on the baby's head were both published, as separate files with nothing to link them. Both files contain the same contraction curve. Matching those curves joined 75 belt recordings to 89 electrode recordings, and [one command](#run-it) finds every match again.

Even experts miss a mix-up without the electrode. The Lille team, who published a network for this problem in 2022, had 45 stretches of recording judged by experts who could see the electrode. Against those answers their network found 53% of the false signals at about 1% false flags, and two experts who could not see the electrode found 16% and 61%. On 30 routine recordings, judged by experts without an electrode, their network found 93% ([paper](https://doi.org/10.3390/bios12090691)). Those answers are not in the public files. Here everything is open, and the electrode's own numbers are the judge.

**A network that tells a slow baby from a mother.** Experts' labels taught the first version to say "the mother" in four of every five minutes in which the baby's heart really was slow. The final one learned from the electrode of other births, from real stretches of a mother's pulse spliced into her baby's recording, and from smooth slow-downs added to babies shown correctly.

**An answer that never looks far ahead.** What it says about a second uses nothing recorded more than 18 seconds later, so the same network could one day run beside a monitor. [A test](web/test/blind.test.ts) overwrites everything after that, and the electrode too. No answer changes.

```mermaid
flowchart LR
  A[Belt] --> F
  B[Mother's pulse] --> F
  C[Contractions] --> F
  F[37 inputs per second] --> N[Causal convolution network<br>65,857 parameters, 11 layers<br>about eleven minutes of memory]
  N --> P[Answer for each second,<br>18 seconds later]
  P --> R[Moments to decide<br>and the five-minute record]
  E[Electrode on the baby] -. teaches and checks, never an input .-> P
```

The network was written for this project in PyTorch and trained on a laptop with about 700 recordings. In the browser it is plain TypeScript without a server, and a test compares both versions.

## Run it

You need Node 22 or newer.

```bash
cd web
npm ci
npm run build
npm run preview
```

To repeat the scoring you also need [uv](https://docs.astral.sh/uv/), Git and about 1 GB of disk space, most of it for PyTorch. No graphics card.

```bash
cd pipeline
uv sync
uv run python -m heartbeat.fetch
uv run python -m heartbeat.evaluate --role test --check
```

`uv run python -m heartbeat.pair` finds the matches between belt and electrode recordings again from the raw files, in one to two minutes.

`node scripts/verify.mjs` runs every check of this repository (once, before it: `npx playwright install chromium webkit` in `web`), and `node scripts/verify.mjs --self-test` shows that those checks fail on broken input.

## Scope

- The recordings come from one hospital and one brand of monitor, from births in which staff had also attached the electrode. Mix-ups are more common there than in most births. The files are excerpts without dates or patient numbers. Shared signal between training and test is ruled out, but not that another hour of the same birth was in training.
- The alarm is simulated from the recorded numbers. It rings while both sensors deliver new numbers within 5 beats of each other, because makers do not publish their exact rules.
- This is a research demo for recordings, not a medical device. Next come recordings from a second hospital, the export files of common monitors, and a trial with midwives in a real case review.

## Sources and credit

- Recordings, expert labels and an earlier network for this problem: Samuel Boudet and colleagues, Lille Catholic Hospitals ([paper, 2022](https://doi.org/10.3390/bios12090691), [data](https://github.com/utsb-fmm/FHRMA), GPL-3.0). [How their network relates to this test](docs/PROTOCOL.md#the-published-network-for-reference). No code of theirs is used here.
- Built by Sebastian Drazsky during ForgeHacks December 2026. [What went wrong on the way, and what changed](docs/CORRECTIONS.md).
- Libraries: PyTorch, NumPy, SciPy, scikit-learn, Vite and Playwright. Typefaces: Besley and Schibsted Grotesk.

GPL-3.0, like the data it is built on. See [LICENSE](LICENSE).
