# Three-minute tour for judges

You need a browser. No login, no hardware, no microphone or camera.

1. **The moment.** The monitor says 137. Whose heartbeat is it? Answer, and the blue line appears: what an electrode on the baby's head measured in the same seconds. Then press **Play what happened next** and watch the lines meet again.
2. **Four more moments**, further down the same page. In two of the five the screen was right, so always answering "the mother's" does not work. In one the software misses the mix-up, and in one it doubts a number that was right.
3. **Review a birth.** 11 births, 22 hours, read in your browser while you look. Every box is five minutes. Open Birth 7 and decide on a moment with the keys M, B, X or U. The electrode answers after you, never before.
4. At the end of that page is **the record of this birth**. After your last decision it also lists the mix-ups the software did not. Save it as a table or print it.
5. **Evidence** shows the test on 50 births, what each comparison costs in false flags, and how far a five-minute box can be trusted.

## What is real

| Part | Source |
|---|---|
| All heart rates, pulses and contractions | Recorded in real births at one hospital, published without names |
| The electrode readings that decide who was right | Recorded in the same births, matched by the contraction curve |
| The software's answers | Computed in your browser while you watch. Each birth is read by a network that was not trained on it |
| The alarm it is compared with | Simulated from the recorded numbers |
| Playback | Recorded data. Nothing is connected to a monitor |

## Where to look in the code

| Question | File |
|---|---|
| How is the network built and trained? | `pipeline/heartbeat/model.py`, `pipeline/heartbeat/train.py` |
| How were belt and electrode files matched? | `docs/decisions/0001-pair-the-public-files.md`, `pipeline/heartbeat/dataset.py` |
| How was it tested, and what changed before the test? | `docs/PROTOCOL.md` |
| What may the screen say? | `web/src/core/verdict.ts` |
| How is a five-minute box decided? | `web/src/core/record.ts` |
| Can the software see the electrode, or the future? | `web/test/blind.test.ts` |
| Does the browser compute the same as the training code? | `web/test/parity.test.ts` |
| Which agent did what, and what went wrong on the way? | `docs/BUILD_LOG.md` |
