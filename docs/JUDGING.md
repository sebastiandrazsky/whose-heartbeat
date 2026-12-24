# Three-minute tour for judges

You need a browser. No login, nothing to connect, no microphone or camera.

1. **The moment.** You hold the monitor's sensor. It says 137 is the baby's heart. Slide it, and it says 61 is. Choose one, and the blue line appears: what the sensor on the baby's head, an electrode, measured in the same seconds. The headline says how many of the mix-up's seconds the AI caught without that line, and how many a simulated alarm caught. **See all 129 minutes** draws back to the whole birth. The line and the five-minute boxes under it turn black where the AI doubts whose heart it was, and **Go through this birth** leads on into the review. If you have time left: **Replay the next nine minutes** plays the rest as if the AI had been listening. The alarm rings first, but on and off. The AI needs 19 seconds, and then doubts the number almost all the time. These are no confirmed hits: the electrode could check only 110 of the 467 shaded seconds. The screen was wrong in 59 and right in 25, and in 26 the two numbers were 8 to 20 beats apart. The AI doubted 21 of the 25 right ones too. By the end the baby may already have been born. The recording does not say.
2. **Four more moments**, further down the same page. In two of the five the screen was right, so always answering "the mother's" does not work. In one the AI misses most of the mix-up, and in one it doubts a number that was right. The headline says so each time.
3. **Review a birth.** 11 births, 22 hours, read in your browser while you look. Every mark is five minutes. Press **Start with Birth 10**, or open [the same moment](https://sebastiandrazsky.github.io/whose-heartbeat/#review?birth=DopMHRTrain0198&at=1064) from here. The first page shows nothing of it, so you decide before you know. Use the buttons, or the keys B, M, X, C and U. The alarm, the AI and the electrode answer only after you. I picked this birth by hand from the lists of all 11, and also the moment it opens with, the seventh. There the mother's sensor gives no number until the last second, so there is nothing to compare, and the simulated alarm stays silent. The screen shows a normal number all the time. The AI flags 64 of the 117 seconds and is unsure in the rest. The electrode could check 109 seconds: wrong in 63, right in 23, too close to call in 23. In moments 6 to 9 the screen shows a mostly normal number, and behind it the baby's heart is slow for a while. In moment 6 the simulated alarm rings too. In moments 7 to 9 it hardly rings. It is a good example, not an average one. In moments 1, 2, 3 and 5 the electrode does not settle who was right. [Birth 8](https://sebastiandrazsky.github.io/whose-heartbeat/#review?birth=DopMHRTrain0158) is the other kind: in most of its moments the screen shows a low number. There the AI only asks whose it is, because a low number can also be a baby in trouble. The simulated alarm makes no such difference, and rings. In Birth 7, the one from the first page, your answer is already there, with the electrode's reply. The replay has shown the moments after it, so the page says that you have seen their answers, and the record marks what you decide there.
4. At the end of that page is **the record of this birth**. It keeps every decision. Where the baby had an electrode on its head, it also says how long a normal number hid a slow heart. The AI alone can't know that. Once the list is done, it asks about the stretches the AI left out. Save it as a table or print it. To see one without deciding, open [a finished record](https://sebastiandrazsky.github.io/whose-heartbeat/#review?birth=DopMHRTrain0157&example=1) with example decisions. On the overview of the births it is behind **See a finished record**, and **Open your own file** stands beside it.
5. **Evidence** draws the test on 50 births, one column for each of the 45 in which the screen was wrong. Below it stand three pairs of figures, with the price of its caution, and where it goes wrong. Everything else is a list of closed lines. Each says its result and opens to the numbers behind it: births with few wrong numbers, where the gain comes from, stronger opponents, how often a five-minute box is right and whether it could warn during a birth.

## What is real

| Part | Source |
|---|---|
| All heart rates, pulses and contractions | Recorded in real births at one hospital, published without names |
| Where the two hearts lie on the belly, on the first screen | Made up. Both numbers there were recorded, in the same second of one birth |
| The electrode readings that decide who was right | Recorded in the same births, matched by the contraction curve. `uv run python -m heartbeat.pair` finds the matches again |
| The AI's answers | Computed in your browser while you watch. Each birth is read by a network that was not trained on it |
| The alarm it is compared with | Simulated from the recorded numbers |
| Playback | Recorded data, with each AI answer shown as late as it would have come. Nothing is connected to a monitor, and the AI has never been tried during a birth |

## Where to look in the code

| Question | File |
|---|---|
| How is the network built and trained? | `pipeline/heartbeat/model.py`, `pipeline/heartbeat/train.py` |
| How were belt and electrode files matched? | `docs/decisions/0001-pair-the-public-files.md`, `pipeline/heartbeat/pair.py` |
| How was it tested, and what changed before the test? | `docs/PROTOCOL.md` |
| What may the screen say? | `web/src/core/verdict.ts` |
| How is a five-minute box decided? | `web/src/core/record.ts` |
| Can the AI see the electrode, or the future? | `web/test/blind.test.ts` |
| Does the browser compute the same as the training code? | `web/test/parity.test.ts` |
| What went wrong on the way, and what changed? | `docs/CORRECTIONS.md` |
