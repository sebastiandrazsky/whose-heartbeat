# Three-minute tour for judges

You need a browser. No login, nothing to connect, no microphone or camera.

1. **The moment.** You hold the monitor's sensor. It says 137 is the baby's heart. Slide it, and it says 61 is. Choose one, and the blue line appears: what an electrode on the baby's head measured in the same seconds. The headline then says what the AI did without that line: in how many seconds of the mix-up it flagged the number, and in how many a simulated alarm rang. It counts the whole mix-up. The chart ends at the second of the question and shades the mix-up so far. **See what came after** replays the rest of the recording as if the AI had been listening. The mix-up happens again a minute later. The simulated alarm rings first, but on and off. The AI needs 19 seconds, and then doubts the number almost all the time. The counts of both stand at their rows once the replay has ended. They are no confirmed hits: the shaded part is where the AI doubted the number, and the electrode could check only 110 of its 467 seconds. The screen was wrong in 59 of them and right in 25. The AI's row is black from the start of the shaded part, because it marks the first 19 seconds looking back. After the AI's first flag the recording ran on for 7 minutes and 28 seconds. That is how long it lasted, not time won. By the end the baby may already have been born. The recording does not say. **See all 129 minutes** then draws back to the whole birth. The line is grey, and turns black where the AI doubts whose heart it was. Further down stands how long the first mix-up lasted and who noticed it.
2. **Four more moments**, further down the same page. In two of the five the screen was right, so always answering "the mother's" does not work. In one the AI misses most of the mix-up, and in one it doubts a number that was right. The headline says so each time.
3. **Review a birth.** 11 births, 22 hours, read in your browser while you look. Every box is five minutes. Open [Birth 8](https://sebastiandrazsky.github.io/whose-heartbeat/#review?birth=DopMHRTrain0158). The first page shows nothing of it, so you decide before you know. Use the buttons, or the keys B, M, X, C and U. The alarm, the AI and the electrode answer only after you. In Birth 7, the one from the first page, your answer is already there, with the electrode's reply. The replay has shown the moments after it, so the page says that you have seen their answers, and the record marks what you decide there.
4. At the end of that page is **the record of this birth**. It keeps every decision and says where a slow heart was hidden behind a normal number. Once the list is done, it asks about the stretches the AI left out. Save it as a table or print it. To see one without deciding, open [a finished record](https://sebastiandrazsky.github.io/whose-heartbeat/#review?birth=DopMHRTrain0157&example=1) with example decisions. On the overview of the births it is behind **See a finished record**.
5. **Evidence** draws the test on 50 births, one column for each of the 45 in which the screen was wrong. Below it stand the price of its caution, whether it could warn during a birth, where it goes wrong, stronger opponents, where the gain comes from and how often a five-minute box is right.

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
