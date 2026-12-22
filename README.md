# Whose Heartbeat?

Birth monitors sometimes show the mother's pulse as if it were the baby's. Whose Heartbeat? reads the recording and finds those minutes.

**[Open it in your browser](https://sebastiandrazsky.github.io/whose-heartbeat/)**. No login, nothing to install, no hardware.

![A recorded birth. The monitor says 130. At the same second the electrode on the baby's head measured 63.](docs/images/reveal.png)

On 50 births it had never seen, the model noticed **58% of the wrong seconds**. A simulated monitor alarm with the same share of false flags noticed 31%.

## Who it is for

After a difficult birth, midwives, doctors and investigators go back through hours of recording. They need to know which minutes they can trust. Whose Heartbeat? reads the recording first, lists every stretch in which the monitor was likely not showing the baby, and takes the reviewer there. The reviewer decides and saves the list.

It works with the numbers a monitor already records: the belt, the mother's pulse and the contractions.

## The problem

During labour a belt sensor listens for the baby's heart through the mother's skin. It can slip onto the mother's own pulse. The monitor then shows a steady, healthy-looking number while nobody is watching the baby.

Doctors in Canada reviewed 34 closed legal cases of babies harmed by lack of oxygen at birth. In 13 of them this mix-up had delayed the birth, by 44 minutes on average. The records showed no sign that staff had noticed ([Oppenheimer et al., 2025](https://doi.org/10.1016/j.jogc.2025.103128)).

Monitors have an alarm for this. It compares the two numbers. When the mother's sensor gives nothing, or gives her pulse a few seconds late, the alarm stays silent.

## What you can do

- **See one moment.** The monitor says 130. Decide whose heartbeat that is, then see what the electrode on the baby's head measured.
- **Try to fool it.** Take the mother's sensor off, or write her pulse into a correct stretch of the recording. The model answers again, live, in your browser.
- **Review a birth.** The browser reads 11 births, 22 hours of recording, and ranks them. Step through the moments with the keyboard, mark each one, save the list. Or open your own recordings. They never leave your computer.
- **Check the evidence.** Every comparison, its cost, and two cases in which the model was wrong.

Judging? [This three-minute tour](docs/JUDGING.md) says where to click and which parts are recorded, simulated or generated.

## The answers

| Answer | What it means |
|---|---|
| Likely not the baby | The baby's heart rate at this second is unknown. |
| Can't tell | The reading can't be trusted, or the mother's sensor is silent. |
| No mix-up found | The model found no mix-up. This says nothing about the baby's health. |
| Slow. Baby or mother? | Under 110, the model never says "not the baby". It asks. |

No answer ever says that the baby is fine. [Why](docs/decisions/0002-never-say-the-baby-is-fine.md).

## Results

<!-- numbers from results/test.json -->
The test covers 50 births the model had never seen, scored once. The electrode on the baby's head decides every second. In 45 births the screen was wrong at some point, 83 minutes in total.

| Share of wrong seconds noticed | Simulated monitor alarm | This model | Right seconds flagged by mistake |
|---|---|---|---|
| All 50 births | 31% | **58%** | 3.3% for both |
| Range when the births are drawn again at random | 19 to 43% | 42 to 73% | |
| While the mother's sensor gave a number | 62% | **85%** | 4.8% for both |
| Settings fixed in advance, her sensor working | 39% | **76%** | 4.2% and 4.4% |
| The middle of the 28 births with half a minute or more of wrong numbers | 21% | **55%** | 3.3% for both |
| Without the birth that has the longest mix-ups | 29% | **56%** | 3.1% and 3.1% |

**When the screen looked healthy and the baby was under 100, the alarm stayed silent in 82% of the seconds. The model let 8% pass.** With an extra reminder to put the mother's sensor back on, the alarm still let 58% pass.

The price is a second look. With the settings of the demo the model flags 6% of the right seconds and answers "can't tell" in another 28%, mostly while the mother's sensor is silent. When a baby's heart really is slow, it takes the baby for the mother in 11% of the seconds, as often as the alarm does (11%).

Stronger opponents, tested on the 25 design births: with the model's waiting time and the best of 72 settings the alarm reached 26%, boosted trees on the same inputs 42%, the model 48% ([`results/opponents.json`](results/opponents.json)). When the mother's pulse arrives 12 seconds late, the alarm drops from 15% to 8% and the model from 48% to 36% ([`results/experiments.json`](results/experiments.json)).
<!-- numbers from results/test.json -->

The method was [written down before the locked births were scored](docs/PROTOCOL.md). All numbers are in [`results/test.json`](results/test.json).

## How the AI works

```mermaid
flowchart LR
  A[Belt sensor] --> F
  B[Mother's sensor] --> F
  C[Contractions] --> F
  F[37 inputs per second] --> N[Neural network<br>65,857 parameters, 11 layers<br>about ten minutes of memory]
  N --> P{Chance that this<br>is not the baby}
  P --> V[Answer after 18 seconds]
  E[Electrode on the baby] -. only checks .-> V
```

**A measured answer for every second.** The public recordings come with experts' opinions, not with a measurement of whether the belt was right. But for some births the belt and the electrode on the baby's head were both published, as separate files with nothing to link them. Both files contain the same contraction curve. Matching those curves joined 75 belt recordings to 89 electrode recordings.

**Trained to tell a slow baby from a mother.** The network is a causal convolution network, written for this project in PyTorch and trained on a laptop with about 700 births. Two kinds of made examples are mixed in: real stretches of a mother's pulse spliced into her baby's recording, and smooth slow-downs added to babies shown correctly.

**It reads forward only.** The answer about a second uses nothing recorded more than 18 seconds later, so the same network could run beside a live monitor. [A test](web/test/blind.test.ts) overwrites everything after those 18 seconds, and the electrode too. No answer changes.

**It runs in the browser.** The trained network is plain TypeScript there, with no server. A test compares both versions.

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

- The recordings come from one hospital and one brand of monitor, from births in which staff had also attached the electrode. Those are often the difficult ones, so mix-ups are more common here than in most births.
- The alarm is a simulation from the recorded numbers, not a copy of one product. It rings when both numbers are within 5 beats.
- This is a research demo for recordings, not a medical device. The next steps are recordings from a second hospital and a review by midwives.

## Sources and credit

- Recordings, expert labels and the first deep-learning method for this problem: Samuel Boudet and colleagues, Lille Catholic Hospitals ([paper, 2022](https://doi.org/10.3390/bios12090691), [data](https://github.com/utsb-fmm/FHRMA), GPL-3.0). Their network reads a finished recording in both directions and was trained on these births ([how it compares](docs/PROTOCOL.md#the-published-network-for-reference)). No code of theirs is used here.
- What staff should do when in doubt: [NICE guideline NG229](https://www.nice.org.uk/guidance/ng229/chapter/Recommendations), sections 1.4.5 to 1.4.8 and 1.4.35.
- Built during ForgeHacks December 2026 by Sebastian Drazsky with Claude Code. Sebastian set the goal, the rules and the limits. Claude Code agents researched, wrote and reviewed the code. [The build log](docs/BUILD_LOG.md) shows what they caught. Libraries: PyTorch, NumPy, SciPy, Vite and Playwright.

GPL-3.0, like the data it is built on. See [LICENSE](LICENSE).
