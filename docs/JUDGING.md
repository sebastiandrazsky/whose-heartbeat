# Three-minute tour for judges

You need a browser. No login, no hardware, no microphone or camera.

1. **Your turn.** Look at the strip and answer the question. The blue line that appears afterwards is what an electrode on the baby's head measured in the same minute.
2. **Next recording**, four more times. Two of the five are babies shown correctly, so always answering "no" does not work. At the end you see your score, and how often the simulated alarm and the model spoke up.
3. **Watch a birth**, then press Play. Press **Unplug the mother's sensor**. The model goes on reading, but it stops confirming anything and asks for the finger clip.
4. In the same view, press **Show the electrode on the baby**. The amber stretches are what the model flagged. Some mix-ups have no amber: those are the ones it missed.
5. **Does it work?** shows the test on 50 births, where the model is weak, and what the test cannot show.

## What is real

| Part | Source |
|---|---|
| All heart rates, pulses and contractions | Recorded in real births at one hospital, published without names |
| The electrode readings that decide who was right | Recorded in the same births, matched by the contraction curve |
| The alarm the model is compared with | Simulated from the recorded numbers |
| "Unplug the mother's sensor" | Simulated: her numbers are removed from that second on |
| The live feeling of the replay | Recorded data played back. Nothing is connected to a monitor |
| The heartbeat you hear | Generated from the recorded rate |

## Where to look in the code

| Question | File |
|---|---|
| How is the network built and trained? | `pipeline/heartbeat/model.py`, `pipeline/heartbeat/train.py` |
| How were belt and electrode files matched? | `docs/decisions/0001-pair-the-public-files.md`, `pipeline/heartbeat/dataset.py` |
| How was it tested, and what changed before the test? | `docs/PROTOCOL.md` |
| What may the screen say? | `web/src/core/verdict.ts` |
| Does the browser compute the same as the training code? | `web/test/parity.test.ts` |
| What went wrong on the way? | `docs/BUILD_LOG.md` |
