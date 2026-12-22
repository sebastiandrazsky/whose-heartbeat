# Build log

Built from 22 December 2026 for ForgeHacks. One person, with Claude Code as the coding assistant. Times are Vienna time. The commits carry the exact dates.

## Who did what

- One main agent wrote the code and was the only one allowed to change it.
- Separate reviewer agents got the finished parts with the task to break them. They could read and run things, not edit.
- All decisions are in `docs/decisions`, the test plan is in `docs/PROTOCOL.md`.

## What went wrong, and what changed

| What we saw | What it was | What changed |
|---|---|---|
| The first network agreed with the hospital experts almost perfectly, then called 80% of slow babies "the mother" when checked against the electrode | Expert labels are not the same as a measurement | The electrode is the judge. Training uses it too |
| The second network caught four times more than today's alarm but still dismissed 23% of slow baby minutes | It had seen too few slowing babies | Correct slow readings weigh more in training, and smooth slow-downs are added to correct stretches. 14% on the same births |
| Two recordings failed in exactly the same way | The public set contains six recordings twice under other names | Copies are left out. A test makes sure that no recording counts twice |
| A tenth of the mother's readings vanished in the cleaned-up code | A steady finger-clip value was treated as a frozen one | Her channel is kept as recorded, with a test |
| The app explained a jump "from 125" when the recording said 145 | An average that straddled the jump | The explanation uses the clearest step. The test that caught it stays |
| The quiz said "likely not the baby" at 88 beats | The rule for slow numbers was only applied on one page | One function writes all messages, and a browser test checks the rule |
