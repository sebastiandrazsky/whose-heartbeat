# Tour for judges

Scored once on 50 birth recordings it had never seen, my AI found 58% of the seconds in which the birth monitor was wrong. A simulated monitor alarm found 31%. Both gave a false warning equally often.

**[Open the demo](https://sebastiandrazsky.github.io/whose-heartbeat/)**. It runs in your browser: no login, nothing to install, nothing to connect.

**[Watch the film](https://youtu.be/NYFdUpCRKh8)**, under three minutes.

## If you have three minutes

1. Answer the question on [the first page](https://sebastiandrazsky.github.io/whose-heartbeat/). It is one second of a real birth.
2. Press **Could you have noticed?** and judge one more birth yourself.
3. Read the three statements at the top of [Evidence](https://sebastiandrazsky.github.io/whose-heartbeat/#evidence).

## If you have ten

1. **The moment.** During labour, a belt on the mother's belly records the baby's heartbeat (CTG). Slide its sensor to the heart you think is the baby's. My AI answers, then the sensor on the baby's head (electrode) in blue. The headline counts how many wrong seconds my AI and a simulated alarm caught.
2. **Spot it yourself.** Press **Could you have noticed?** Three clues gave the mix-up away. Use them on another birth: whose heartbeat is it? You decide before anything answers. There are three such births. In one the slow heart really is the baby's. In one the number was wrong, and nobody can say whose heart it was, so *I can't tell* is a right answer too.
3. **[Take a sensor away](https://sebastiandrazsky.github.io/whose-heartbeat/#spot?step=5).** A neural network can't name its reasons, so test it. Switch off the electrode, and nothing changes: my AI never uses it. Switch off the contractions, and 29 flagged seconds become 10, in this half minute, which I chose. Over the 25 births I built it with, the mother's pulse matters most: without it the network finds 26% of the wrong seconds instead of 48%, without the contractions 45%.
4. **Review a birth.** Press **Start with Birth 5**, the example I picked by hand. Decide whose heart it is. Then the alarm, my AI and the electrode answer, and the page shows how to notice such a moment and what the British guideline asks staff to do.
5. **The record** stands at the end of that page, with all your decisions, to print or save. No time? Open [a finished one](https://sebastiandrazsky.github.io/whose-heartbeat/#review?birth=DopMHRTrain0157&example=1).
6. **The match.** Slide an electrode file along a birth until the contractions fit, or let the page try every position. That is how I found the truth for 75 births.
7. **Evidence** shows the test on 50 births: what my AI found, how often it flags by mistake, where most of its hints were false, and where the alarm is ahead. Below stand the limits, and each closed line opens to the numbers behind it.

[What these examples show, counted](METHOD.md#the-examples-on-the-page-counted). [A word you don't know?](GLOSSARY.md)

## What is new here

- **75 births in which belt and electrode belong together.** The files were public, but I found no list of which ones are from the same birth. Their contraction curves told me.
- **A test with open answers.** The baby's own electrode shows what was true. Anyone can repeat it, or [test their own method](../benchmark/README.md) on the same births.
- **A review in which a person judges each moment first.** The AI picks the moments. Its answer, the alarm's and the electrode's come after the person has decided.
- **Practice on real births, with the electrode to check.** It shows what a person can look for, and what changes my AI's answer when a sensor is taken away.

This builds on the work of the team in Lille, who published these recordings and, in 2022, a network for this mix-up. Data and code are open, so other networks can be tested this way, also theirs ([its published figures, next to mine](METHOD.md#the-network-from-lille)).

## The five criteria, and where the proof is

| Criterion | What to look at | Proof |
|---|---|---|
| Real-World Impact & Relevance | In 13 of 34 closed legal cases in Canada in which babies were harmed or died, experts judged that this mix-up had delayed the birth. In one hospital it was found in 721 of 1,313 recordings. My AI is for midwives and doctors who go back through a birth, also one without an electrode. In 22 hours of recordings it lists [153 moments](../results/demo_list.json), 146 minutes in total. It needs no new hardware: it reads what a birth monitor can already store | [The problem](../README.md#the-problem), [where its figures come from](SOURCES.md), [what a doctor's feedback changed](FEEDBACK.md) |
| Technical Implementation & AI Use | My own network, trained for this one question and scored once on 50 birth recordings it had never seen. Of all wrong seconds it found 58%, a simulated alarm 31%, with equally many false flags. With the settings of the demo it found 70%, flagged 6.0% of the correct seconds by mistake and said "can't tell" in 28% of them. When the screen hid a slow heart, my AI flagged 58% of those seconds, said "can't tell" in 34% and let 8% pass. The alarm flagged 18% and let 82% pass | [The network](../pipeline/heartbeat/model.py), [test plan](PROTOCOL.md), [result](../results/test.json), [the same figures as percentages](METHOD.md#results), [a test that it never uses the electrode, or anything more than 18 seconds ahead](../web/test/blind.test.ts), [the scoring, repeated by GitHub](https://github.com/sebastiandrazsky/whose-heartbeat/actions/workflows/repeat-the-test.yml) |
| Innovation & Creativity | Two public sets of files, joined by their contraction curves, so that the baby's own electrode shows what was true. A person judges each moment before the AI's answer and the electrode are shown. Whoever asks what the AI goes by can take a sensor away and see | [Match two files yourself](https://sebastiandrazsky.github.io/whose-heartbeat/#match), [how they were matched](decisions/0001-pair-the-public-files.md), [the code](../pipeline/heartbeat/pair.py), [why the person decides first](decisions/0005-the-person-decides-first.md), [what changes without a sensor](METHOD.md#what-changes-when-a-sensor-is-taken-away) |
| Execution & Completeness | A question to answer, births to practise on, 11 births to review, 153 moments to decide, a record to print, your own table to open. It runs in the browser, so a recording never leaves the computer. One command runs every check again, with the scoring | [The demo](https://sebastiandrazsky.github.io/whose-heartbeat/), [the tests that click through it](../web/e2e/journey.spec.ts), [runs of build and unit tests](https://github.com/sebastiandrazsky/whose-heartbeat/actions), [run it yourself](../README.md#run-it) |
| Presentation & Communication | [A captioned film](https://youtu.be/NYFdUpCRKh8) under three minutes, this tour, and seven short notes on why it is built this way | [The film in words](TRANSCRIPT.md), [the decisions](decisions) |

## What is real

| Part | Source |
|---|---|
| All heart rates, pulses and contractions | Recorded in real births at one hospital, published without names |
| Where the two hearts lie on the belly, on the first page | Drawn for the demo. Both numbers there were recorded, in the same second of one birth |
| The electrode readings that decide who was right | Recorded in the same births, matched by the contraction curve. `uv run python -m heartbeat.pair` finds the matches again |
| The stage of labour | Noted in the data set for 8 of the 11 births, and shown only there |
| My AI's answers | Computed in your browser while you watch. Each birth is read by a network that was not trained on it |
| The alarm it is compared with | Simulated from the recorded numbers |
| The heartbeats you hear | Made by computer, at the speed of the recorded heart rate |
| Playback | Recorded data, replayed. Each answer of my AI appears as late as it would have come. Nothing is connected to a monitor |

## Where to look in the code

| Question | File |
|---|---|
| How is the network built and trained? | [`model.py`](../pipeline/heartbeat/model.py), [`train.py`](../pipeline/heartbeat/train.py) |
| How were belt and electrode files matched? | [Decision 1](decisions/0001-pair-the-public-files.md), [`pair.py`](../pipeline/heartbeat/pair.py) |
| How was it tested, and what changed before the test? | [`PROTOCOL.md`](PROTOCOL.md) |
| Was the plan really fixed first? | `git diff 0936074 17208ae -- pipeline/heartbeat pipeline/splits.json pipeline/policy.json` is empty. The first commit locks the recipe, the thresholds and the plan, the second holds the score |
| What may the screen say? | [`verdict.ts`](../web/src/core/verdict.ts) |
| How is a five-minute box decided? | [`record.ts`](../web/src/core/record.ts) |
| Does my AI use the electrode, or anything more than 18 seconds ahead? | [`blind.test.ts`](../web/test/blind.test.ts) |
| How does taking a sensor away work? | [`spot.ts`](../web/src/ui/spot.ts), and [the test of its counts](../web/test/spot.test.ts) |
| Does the browser compute the same as the training code? | [`parity.test.ts`](../web/test/parity.test.ts) |
| What did testing find, and how was it fixed? | [`CORRECTIONS.md`](CORRECTIONS.md) |
