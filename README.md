# Whose Heartbeat?

Birth monitors sometimes show the mother's pulse as if it were the baby's. This software notices, using only the numbers the monitor already records.

**[Try it in your browser](LINK_DEMO)** (no login, nothing to install, no extra hardware) or [watch the video](LINK_VIDEO).

![A real recording. The screen says 1XX. The electrode on the baby says XX.](docs/images/reveal.png)

## The problem

During labour a belt sensor listens for the baby's heart through the mother's skin. It can slip onto the mother's own pulse. The monitor then shows a steady, healthy-looking number while nobody is watching the baby.

Doctors in Canada reviewed 34 closed legal cases of babies harmed by lack of oxygen at birth. In 13 of them this mix-up had delayed the birth, by 44 minutes on average. The records showed no sign that staff had noticed it ([Oppenheimer et al., 2025](https://doi.org/10.1016/j.jogc.2025.103128)).

In the pushing stage, British guidelines ask staff to tell the two heartbeats apart [at least every five minutes](https://www.nice.org.uk/guidance/ng229/chapter/Recommendations). Monitors also have an alarm for this. It compares the two numbers, so it needs the mother's sensor and stays silent when that sensor is off.

## What it does

A small neural network reads the belt signal, the mother's pulse and the contractions, second by second. It gives one of three answers:

| Answer | What it means |
|---|---|
| Likely not the baby | The baby's heart rate is unknown. Check now. |
| Can't tell | The reading can't be trusted, or the mother's sensor is silent. |
| No mix-up found | Nothing suspicious. This does not say the baby is well. |

It never says the baby is fine. When the number is below 110, every answer asks for help, because a slow reading can be the mother or a baby in trouble. The reasons are in [this decision note](docs/decisions/0002-never-say-the-baby-is-fine.md).

In the demo you can:

- guess for yourself on real recordings, then see what the electrode on the baby's head measured
- replay a whole birth and unplug the mother's sensor while it runs
- open a `.fhrm` recording of your own. It never leaves your computer.

Judging? [This three-minute tour](docs/JUDGING.md) says where to click and which parts are recorded, simulated or generated.

## Does it work?

RESULTS_BLOCK

The full method was [written down before the locked births were scored](docs/PROTOCOL.md). All numbers are in [`results/test.json`](results/test.json).

## How the AI works

```mermaid
flowchart LR
  A[Belt sensor] --> F
  B[Mother's sensor] --> F
  C[Contractions] --> F
  F[37 inputs per second] --> N[Neural network<br>65,857 numbers, 11 layers<br>about ten minutes of memory]
  N --> P{Chance that this<br>is not the baby}
  P --> V[One of three answers]
  E[Electrode on the baby] -. only to check .-> V
```

Nobody publishes recordings with a ready-made answer to "is this the baby?". So the first step was to make one. The public belt recordings and electrode recordings of the same births are separate files, but both contain the same contraction curve. Matching those curves linked 75 belt recordings to 89 electrode recordings from the same 75 births, and with them a measured answer for every second in which both sensors gave a number.

The network is a causal convolution network written for this project in PyTorch. It learned from about 700 births. Two kinds of artificial examples are mixed into its training: real stretches of a mother's pulse spliced into her baby's recording, and smooth slow-downs added to correctly shown babies. The second kind is there so that it does not mistake a slowing baby for the mother.

It was trained on a laptop. In the browser it runs as plain TypeScript with no server, and a test checks that both versions give the same answer.

## Run it

You need Node 22 or newer. No other hardware.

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

## Limits

- All recordings come from one hospital and one monitor brand.
- It was tested on recordings, not beside a bed. No clinician has reviewed it. This is a research demo and not a medical device.
- Only births where staff also attached the electrode can be checked. Those births are often the difficult ones, so mix-ups are more common here than in most births.
- Using it live would need the hospital's own engineers to connect it to the monitor's data output. The demo replays recordings and does not claim more.
- The electrode is a very good judge but not a perfect one. It can slip, and if the baby has no heartbeat it can pick up the mother. On the design births, experts disagreed with it in about one of ten wrong seconds.
- The alarm it is compared with is simulated from the recorded numbers. Makers do not publish their exact rules.
- It can still miss a mix-up, and it can doubt a correct reading. The numbers above say how often.

## Prior work and sources

- Recordings, expert labels and the idea of detecting this with deep learning: Samuel Boudet and colleagues, Lille Catholic Hospitals ([paper, 2022](https://doi.org/10.3390/bios12090691), [data and code](https://github.com/utsb-fmm/FHRMA), GPL-3.0). Their network reads a finished recording from both ends and was trained on the recordings used here. It notices far more on them ([details](docs/PROTOCOL.md#the-published-network-for-reference)), but that is no fair test of it. If you only want to review old recordings, look at theirs first. This one reads forward only, so it could run live, and it was tested on births it had not seen. No code of theirs is used here.
- What staff should do when in doubt: [NICE guideline NG229](https://www.nice.org.uk/guidance/ng229/chapter/Recommendations), sections 1.4.5 to 1.4.8 and 1.4.35.
- Built during ForgeHacks December 2026 by Sebastian Drazsky with Claude Code as a coding assistant. The assistant wrote most of the code. Libraries: PyTorch, NumPy, SciPy, Vite and Playwright. Font: Atkinson Hyperlegible Next.

GPL-3.0, like the data it is built on. See [LICENSE](LICENSE).
