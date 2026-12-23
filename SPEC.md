# What this software must do

1. Read the belt heart rate, the mother's pulse and the contractions at four samples a second, from a `.fhrm` file.
2. For every second, answer one of: likely not the baby (possibly, while the mother's sensor is silent), can't tell, no mix-up found, no reading.
3. Never answer that the baby is fine, and never show a corrected heart rate.
4. When the screen shows less than 110, never answer "not the baby". When in doubt, ask whose number it is.
5. Confirm nothing when the mother's sensor has been silent for a minute.
6. Use nothing recorded later than 18 seconds after the second in question. The electrode is never an input.
7. Run completely in the browser. Send nothing to any other server.
8. In the moments and the review, only use networks that were trained without the birth being shown. Your own files are read by a network trained on all births.
9. Show the measured error rates next to the claims.

Each point has a test in `web/test`, `web/e2e`, `pipeline/tests` or `scripts/verify.mjs`.
