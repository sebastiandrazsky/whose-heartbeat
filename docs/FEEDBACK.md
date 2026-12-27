# What a doctor's feedback changed

On 27 December 2026 a medical doctor who works outside obstetrics went through the site and wrote down what was missing. The points are in my words.

| What was unclear or missing | What changed | See it |
|---|---|---|
| What the site is for, and what staff should take from it | A new opening, and a line that says for whom it is: where to look first, and what to learn for the next birth | [The moment](https://sebastiandrazsky.github.io/whose-heartbeat/), [code](../web/src/ui/moment.ts) |
| That it matters most for births without an electrode | The answer on the first page says that most births have none. The practice ends with a stretch no electrode can check | [No electrode](https://sebastiandrazsky.github.io/whose-heartbeat/#spot?step=4) |
| Which curve is which, and what monitors can do already | Names on the curves, and a sentence about the alarms some monitors have | [The moment](https://sebastiandrazsky.github.io/whose-heartbeat/) |
| Contractions, the mother's pulse and the stage of labour in the examples | All three are shown. The stage stands only where the data set notes it, in 8 of the 11 births | [An example](https://sebastiandrazsky.github.io/whose-heartbeat/#moment?case=3) |
| How to recognise a mix-up, and what to do then | Three clues, three births to practise on, and after each decision of a review a hint for that moment and what the British guideline asks staff to do | [Spot it yourself](https://sebastiandrazsky.github.io/whose-heartbeat/#spot), [code](../web/src/core/clues.ts) |
| What the AI goes by, in simple words | The page says that a network can't name its reasons, and lets you take a sensor away. It shows what changes in one half minute and over 25 births | [Take a sensor away](https://sebastiandrazsky.github.io/whose-heartbeat/#spot?step=5) |
| An Evidence page too full to read, with the false hints far down | Short statements at the top. One says how many hints were false where the monitor was almost always right: 25 of 32 | [Evidence](https://sebastiandrazsky.github.io/whose-heartbeat/#evidence), [code](../web/src/ui/results.ts) |

## The opening, before and after

**Before:** A birth monitor can show the mother's heart as the baby's. My AI marks where to look afterwards. This birth is real.

**After:** During labour, a belt on the mother's belly records the baby's heartbeat (CTG). Sometimes it picks up hers instead, and a baby in trouble can look fine. After the birth, my AI marks where to look.

## What this feedback is

It is independent professional feedback on the product. It is not a clinical validation and not an approval. It changed what the site says and shows. The electrode's measurements, the frozen network, its thresholds and the test stayed as they were.
