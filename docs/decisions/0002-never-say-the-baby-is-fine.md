# 2. The screen never says the baby is fine

A tool that says "this is the baby, all good" can do harm if it is wrong. So there are three answers:

- Likely not the baby. The baby's heart rate is unknown.
- Can't tell. Check the mother's pulse.
- No mix-up found. This does not say the baby is well.

If the number on the screen is under 110, every answer changes. A slow reading may be the mother, or a baby in trouble. Both need someone at the bed.

- The model suspects a mix-up or is not sure: "Slow rate. Baby or mother?", with "get help and check now".
- The model sees no mix-up: "Slow rate. No mix-up found.", with "treat it as the baby's heart and get help".

The network can be wrong about slow readings, so nothing important may depend on it there. In the quiz, such a question is shown as "asked for a check", not as a right answer.

The model never hides the trace and never shows a corrected heart rate.
