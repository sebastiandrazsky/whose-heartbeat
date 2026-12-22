# Whose Heartbeat?

A birth monitor can show the mother's pulse as the baby's. Whose Heartbeat? goes back through the recording and asks, for every five minutes of the birth: whose heart was that?

**[Open it in your browser](https://sebastiandrazsky.github.io/whose-heartbeat/)**. No login, nothing to install, no hardware.

![A recorded birth at 1:59:20. The monitor says 137. The mother's pulse is 127. The electrode on the baby's head says 61.](docs/images/reveal.png)

On 50 births it had never seen, the software noticed **58% of the wrong seconds**. A simulated monitor alarm with the same share of false flags noticed 31%.

## The problem

During labour a belt sensor listens for the baby's heart through the mother's skin. It can slip onto the mother's own pulse. The number on the screen still looks healthy, and nobody is watching the baby. An electrode on the baby's head would settle it, but it can only be attached once the waters have broken and it can pass on an infection, so [births start with the belt](https://doi.org/10.1016/j.ijgo.2015.06.020).

Doctors in Canada reviewed 34 closed legal cases of babies harmed by lack of oxygen at birth. In 13 of them this mix-up had delayed the birth, by 44 minutes on average. The records showed no sign that staff had noticed ([Oppenheimer et al., 2025](https://doi.org/10.1016/j.jogc.2025.103128)).

British guidance asks staff to tell the two hearts apart at least every five minutes while the mother is pushing ([NICE NG229, 1.4.35](https://www.nice.org.uk/guidance/ng229/chapter/Recommendations)). Whether that happened, and what the monitor was following in between, has to be found in hours of recording afterwards.

## What it does

It is made for the people who go back through a birth: midwives and doctors in a case review, and the lead midwife for fetal monitoring who prepares it.

- **It reads the whole birth first.** 22 hours of recording take a few seconds, inside the browser. Your own files never leave your computer.
- **It keeps the five-minute record.** Each block gets one of three marks: *look again*, *can't tell*, or *no mix-up found*, with the reason.
- **It brings you to every doubtful moment.** You see the screen, the mother's pulse and the alarm on the same second, and you decide.
- **Only then do the software and the electrode answer.** The software gives its reason. Where an electrode was attached, it shows whether the screen was right, and what the software did not list.
- **It hands you a record.** One row per moment, with your decision and your remarks, to print or save as a table.

It works with the numbers the monitor already stores: the belt, the mother's pulse and the contractions.

Judging? [This three-minute tour](docs/JUDGING.md) says where to click and which parts are recorded or simulated.

## What it says

| Answer | Meaning |
|---|---|
| Likely not the baby | The number on the screen probably belongs to someone else. |
| Possibly not the baby | The same, while the mother's sensor is silent. |
| Can't tell | The reading can't be trusted at this second. |
| No mix-up found | The software found no mix-up. It says nothing about the baby's health. |
| Slow heart. Baby or mother? | A slow number may be a baby in trouble. Under 110 the software asks, and never says "not the baby". |

[Why no answer ever says that the baby is fine](docs/decisions/0002-never-say-the-baby-is-fine.md).

## Results

<!-- numbers from results/test.json -->
The test covers 50 births the software had never seen, scored once. The electrode on the baby's head decides every second in which it gave a number. In 45 births the screen was wrong at some point, 83 minutes in total.

| Share of wrong seconds noticed | Simulated monitor alarm | Whose Heartbeat? | Correct seconds flagged by mistake |
|---|---|---|---|
| All 50 births | 31% | **58%** | 3.3% for both |
| Range when the births are drawn again at random | 19 to 43% | 42 to 73% | |
| While the mother's sensor gave a number | 62% | **85%** | 4.8% for both |
| Settings fixed in advance, her sensor working | 39% | **76%** | 4.2% and 4.4% |
| The middle of the 28 births with half a minute or more of wrong numbers | 21% | **55%** | 3.3% for both |
| Without the birth that was wrong the longest | 29% | **56%** | 3.1% and 3.1% |

**The most dangerous seconds are those in which the screen showed 110 or more while the baby was under 100. The software let 8% of them pass.** The simulated alarm let 82% pass, and 58% with an extra reminder to put the mother's sensor back on.

With the settings of the demo the software flags 6% of the correct seconds and answers "can't tell" in another 28%, mostly while the mother's sensor is silent. When a baby's heart really was under 110 and the screen said so, it suspected the mother in 11% of the seconds, as often as the alarm (11%). So under 110 it asks "baby or mother?" and never says "not the baby".

**The five-minute record**, measured on the 25 design births: 35 blocks were marked *look again*, and 24 of them held a mix-up of 15 seconds or more. 59 were marked *no mix-up found*, and 3 of them held one.

**Stronger opponents**, tested on the 25 design births: with the software's waiting time and the best of 72 settings the alarm reached 26%, boosted trees on the same inputs 42%, the network 48% ([`results/opponents.json`](results/opponents.json)). When the mother's pulse arrives 12 seconds late, the alarm drops from 15% to 8% and the network from 48% to 36% ([`results/experiments.json`](results/experiments.json)). The [network that the Lille team published in 2022](docs/PROTOCOL.md#the-published-network-for-reference) noticed 90% of the wrong seconds on these births ([`results/published_network.json`](results/published_network.json)). It had learned from them, and it reads a finished recording from both ends.
<!-- numbers from results/test.json -->

All numbers: [`results/test.json`](results/test.json). The method was [written down before the locked births were scored](docs/PROTOCOL.md).

## What this project adds

**A measured answer for every second.** Public recordings come with experts' opinions about what the belt was following. For some births, though, the belt and the electrode on the baby's head were both published, as separate files with nothing to link them. Both files contain the same contraction curve. Matching those curves joined 75 belt recordings to 89 electrode recordings. The result is an open test that asks whose heart a birth monitor is showing, and lets the baby's own electrode answer. Anyone can repeat it with one command.

**A network that tells a slow baby from a mother.** Experts' labels taught the first version to call four out of five slow babies "the mother". The final one learned from the electrode, from real stretches of a mother's pulse spliced into her baby's recording, and from smooth slow-downs added to babies shown correctly.

**An answer that never looks far ahead.** What it says about a second uses nothing recorded more than 18 seconds later. [A test](web/test/blind.test.ts) overwrites everything after that, and the electrode too. No answer changes.

```mermaid
flowchart LR
  A[Belt] --> F
  B[Mother's pulse] --> F
  C[Contractions] --> F
  F[37 inputs per second] --> N[Causal convolution network<br>65,857 parameters, 11 layers<br>about ten minutes of memory]
  N --> P[Answer for each second,<br>18 seconds later]
  P --> R[Moments to decide<br>and the five-minute record]
  E[Electrode on the baby] -. checks the answers, never an input .-> P
```

The network was written for this project in PyTorch and trained on a laptop with about 700 births. In the browser it is plain TypeScript without a server, and a test compares both versions.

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

`node scripts/verify.mjs` runs every check of this repository (once, before it: `npx playwright install chromium webkit` in `web`), and `node scripts/verify.mjs --self-test` shows that those checks fail on broken input.

## Scope

- The recordings come from one hospital and one brand of monitor, from births in which staff had also attached the electrode. Mix-ups are more common there than in most births.
- The alarm is simulated from the recorded numbers. It rings when both are within 5 beats, because makers do not publish their exact rules.
- This is a research demo for recordings, not a medical device. The next steps are recordings from a second hospital and a trial with midwives in a real case review.

## Sources and credit

- Recordings, expert labels and the first deep-learning method for this problem: Samuel Boudet and colleagues, Lille Catholic Hospitals ([paper, 2022](https://doi.org/10.3390/bios12090691), [data](https://github.com/utsb-fmm/FHRMA), GPL-3.0). [How their network relates to this test](docs/PROTOCOL.md#the-published-network-for-reference). No code of theirs is used here.
- Built during ForgeHacks December 2026 by Sebastian Drazsky with Claude Code. Sebastian set the goal, the rules and the limits. Claude Code agents researched, wrote and reviewed the code. [The build log](docs/BUILD_LOG.md) shows who did what and what they caught.
- Libraries: PyTorch, NumPy, SciPy, scikit-learn, Vite and Playwright. Typefaces: Besley and Schibsted Grotesk.

GPL-3.0, like the data it is built on. See [LICENSE](LICENSE).
