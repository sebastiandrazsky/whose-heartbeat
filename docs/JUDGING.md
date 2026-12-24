# Three-minute tour for judges

**[Open the demo](https://sebastiandrazsky.github.io/whose-heartbeat/)**. You need a browser. No login, nothing to connect, no microphone or camera.

1. **The moment.** Slide the monitor's sensor over the belly and choose: which heart is the baby's? Then the sensor on the baby's head (electrode) answers in blue, and the headline counts how many wrong seconds my AI and a simulated alarm caught. **See all 129 minutes** shows the whole birth, black where my AI doubts the number.
2. **Four more moments**, further down the page. Of all five, the monitor was right in two. My AI is not always right either, and the headline says so.
3. **Review a birth.** Press **Start with Birth 5**. Read the lines and decide whose heart it is. You know that my AI doubts this moment. What it says, the alarm and the electrode follow after you have decided. I picked this birth by hand. It is a good example, not an average one. In this moment the alarm rings too, a little later.
4. **The record** stands at the end of that page, with all your decisions, to print or save. No time? Open [a finished one](https://sebastiandrazsky.github.io/whose-heartbeat/#review?birth=DopMHRTrain0157&example=1).
5. **Evidence** shows the test on 50 births, what my AI's caution costs, and where it goes wrong. Each closed line opens to the numbers behind it.

[What these examples show, counted](METHOD.md#the-examples-on-the-page-counted). [A word you don't know?](GLOSSARY.md)

## What is new here

- **75 births in which belt and electrode belong together.** The files were public, but nothing said which ones are from the same birth. Their contraction curves did.
- **A test that anyone can repeat**, with the baby's own electrode as the judge.
- **A review in which a person judges each moment first.** The AI picks the moments. Its answer, the alarm's and the electrode's come after the person has decided.

Networks for this mix-up exist. For a finished recording the one the Lille team published in 2022 is probably the stronger detector, but it learned from these same recordings, so it can't be tested fairly on them. It could be put into this test and this review. [How the two compare](METHOD.md#the-network-from-lille).

## The five criteria, and where the proof is

| Criterion | What to look at | Proof |
|---|---|---|
| Real-World Impact & Relevance | A known cause of delay at births, and a list that shows a review team where to look, in recordings that would otherwise have to be searched by eye | [The problem](../README.md#the-problem), [where its figures come from](SOURCES.md) |
| Technical Implementation & AI Use | My own network, trained for this one question and scored once on 50 birth recordings it had never seen. Of all wrong seconds it found 58%, a simulated alarm 31%, with equally many false flags. When a normal number hid a slow heart, the alarm stayed silent in 82% of those seconds, and an alarm that also reports a silent sensor in 58%. My AI let 8% pass. The price: of the correct seconds it flagged 6.0% by mistake, and in 28% it said "can't tell" | [The network](../pipeline/heartbeat/model.py), [test plan](PROTOCOL.md), [result](../results/test.json), [a test that it never sees the electrode or the future](../web/test/blind.test.ts) |
| Innovation & Creativity | Two public sets of files, joined by their contraction curves, so that the baby's own sensor is the judge. A person judges each moment before the AI's answer and the electrode are shown | [How they were matched](decisions/0001-pair-the-public-files.md), [the code](../pipeline/heartbeat/pair.py), [why the person decides first](decisions/0005-the-person-decides-first.md) |
| Execution & Completeness | A question to answer, 11 births to review, a record to print, your own files. No server | [The demo](https://sebastiandrazsky.github.io/whose-heartbeat/), [the tests that click through it](../web/e2e/journey.spec.ts), [runs of build and unit tests](https://github.com/sebastiandrazsky/whose-heartbeat/actions), [run it yourself](../README.md#run-it) |
| Presentation & Communication | A film under three minutes, this tour, and a list of what went wrong | [The film in words](TRANSCRIPT.md), [what went wrong](CORRECTIONS.md) |

## What is real

| Part | Source |
|---|---|
| All heart rates, pulses and contractions | Recorded in real births at one hospital, published without names |
| Where the two hearts lie on the belly, on the first page | Made up. Both numbers there were recorded, in the same second of one birth |
| The electrode readings that decide who was right | Recorded in the same births, matched by the contraction curve. `uv run python -m heartbeat.pair` finds the matches again |
| My AI's answers | Computed in your browser while you watch. Each birth is read by a network that was not trained on it |
| The alarm it is compared with | Simulated from the recorded numbers |
| The heartbeats you hear | Made by computer, at the speed of the recorded heart rate |
| Playback | Recorded data, with each answer of my AI shown as late as it would have come. Nothing is connected to a monitor, and my AI has never been tried during a birth |

## Where to look in the code

| Question | File |
|---|---|
| How is the network built and trained? | [`model.py`](../pipeline/heartbeat/model.py), [`train.py`](../pipeline/heartbeat/train.py) |
| How were belt and electrode files matched? | [Decision 1](decisions/0001-pair-the-public-files.md), [`pair.py`](../pipeline/heartbeat/pair.py) |
| How was it tested, and what changed before the test? | [`PROTOCOL.md`](PROTOCOL.md) |
| What may the screen say? | [`verdict.ts`](../web/src/core/verdict.ts) |
| How is a five-minute box decided? | [`record.ts`](../web/src/core/record.ts) |
| Can my AI see the electrode, or the future? | [`blind.test.ts`](../web/test/blind.test.ts) |
| Does the browser compute the same as the training code? | [`parity.test.ts`](../web/test/parity.test.ts) |
| What went wrong on the way, and what changed? | [`CORRECTIONS.md`](CORRECTIONS.md) |
