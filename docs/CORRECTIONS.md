# What went wrong, and what changed

Everything was built from 22 December 2026 on. Decisions are in `docs/decisions`, the test plan is in `docs/PROTOCOL.md`. The first two columns are history. What holds today stands in the last column and in [SPEC.md](../SPEC.md).

| What we saw | What it was | What changed |
|---|---|---|
| The first network found 90% of what the hospital's experts had marked, then said "the mother" in 80% of the time in which the baby's heart really was slow | A good score on experts' labels did not show what happens when a baby's heart is slow | The electrode is the judge. Training uses it too |
| The second network caught four times more than the simulated alarm but still dismissed 23% of slow baby minutes | It had seen too few slowing babies | Correct slow readings weigh more in training, and smooth slow-downs are added to correct stretches. 14% on the same births ([stored figures](../results/early_networks.json)) |
| Two recordings failed in exactly the same way | The public set contains recordings twice under other names. First six were found, then ten | Copies are left out. A test compares all recordings at every time shift |
| A tenth of the mother's readings vanished in the cleaned-up code | A steady finger-clip value was treated as a frozen one | Her channel is kept as recorded, with a test |
| The app explained a jump "from 125" when the recording said 145 | An average that straddled the jump | The explanation uses the clearest step. The test that caught it stays |
| A measurement showed that the two heart rates in these files belong to the same moment. The project had compared them 5 and 12 seconds apart | An early estimate of the finger clip's delay, never checked again | Alarm, network inputs and training examples corrected before the locked test, and every network trained again. The alarm got slightly better, from 13% to 15% on the design births |
| In births where the screen was wrong most of the time, nearly everything was flagged, right or wrong | The model notices that a whole recording is wrong, and cannot pick out moments in it | The Evidence page shows the four such births in the locked test as a row of their own, next to the middle birth |
| The answer rule for slow numbers looked at the number from 18 seconds ago | The answer is late, the screen is not | While time runs, a low number without an answer yet gets the question whose it is. In the record, a low number decides the words beside it. This rule was lost once when the app was rebuilt, and a test holds it now |
| The release check accepted a demo with empty networks | It only looked at the file size | It now rebuilds the demo and compares every byte |
| The quiz said "likely not the baby" at 88 beats | The rule for slow numbers was only applied on one page | One function writes all messages, and a test checks the rule |
| The quiz gave points. On the five hand-picked moments the simulated alarm got 3 and the model 2, although the model had questioned all three wrong screens | "Can't tell" and "baby or mother?" earned nothing, but a ringing alarm earned a point | No more points for machines. The quiz now counts how often each one spoke up, on wrong and on right screens. Changed after the locked test, which does not use the quiz |
| A button became dark text on a dark background once it was pressed and the pointer stayed on it | Two style rules in the wrong order. Nobody saw it until the app was filmed | Fixed. The button is gone since the app was rebuilt |
| Two of six listed moments opened on "No reading" instead of the flag they were listed for | The answer comes 18 seconds late, and by then the belt had lost the heart | The list opens where the belt still gives a number, and an answer about the seconds before stays on the screen when the belt drops out |
| When the connection dropped between two questions the page said "Failed to fetch" and the button stayed dead | Only a missing file was handled, not a missing network. The rehearsal that switches the server off found it | A plain sentence, and the same button tries again |
| The page said that belt and mother both showed about 90 when the first case began | The story had been written from the picture, not from the recording | Rewritten from the raw numbers: the belt lost the baby, came back at 115, and the mother's pulse was 113 |
| The first page said that the mix-up lasted 38 seconds | It counted a few seconds in which the belt was still losing the baby. The raw numbers showed it | A mix-up now begins where the belt comes back on another heart: 31 seconds, wrong in every second the electrode could check |
| The record said "in one stretch the baby's heart was slow" above a table with four such stretches | The sentence skipped what the software had left out. Seen while filming | It counts every row of the table, and a browser test compares the two |
| Two births exported under the same file name shared one review | The review was stored under the name and the length. Found by opening two different files called `good.csv` | A mark of the content is part of the key. A browser test opens two births with one name |
| The scale of the chart moved a little when the baby's hidden number was high | The hidden line took part in choosing the scale | Before the decision the chart does not know the electrode. Checked with the same birth with and without one |
| A decision vanished when a list was switched off | The record was built from the list in view | Every decision stays in the record |
| The record kept a first answer only where the electrode could check it. Elsewhere someone could follow the AI after it had answered, and the record looked like their own judgement | It was built that way, and all tests agreed. Found by Prelint, which compares each pull request with [SPEC.md](../SPEC.md) | The first answer always stays beside the new one, in the record and in the saved table |
| Two blocks could say "no mix-up found" while a mix-up across their border stood on the list | Each block counted only its own seconds. A first correction changed just the sentence below the mark. Found by Prelint | No block may contradict the list. On the design births this changed three marks |
| The pull request that wrote down "every number comes from a stored result" typed one by hand | Nobody had compared the new rule with the page. Found by Prelint | The number comes from the results, and the release check refuses typed ones |

## What was unclear on the page

| On the page | How it could be read | What changed |
|---|---|---|
| "76 beats too high" beside the monitor's number | 76 is the mother's pulse | The gap is a line between two numbers, and the words say "76 beats below the monitor" |
| "Alarm: silent" next to black alarm marks | A contradiction, or no alarm had ever rung | "Not ringing" with the second it belongs to, and the heading counts: how long the mix-up lasted, how long the alarm rang, how long the software flagged |
| The software's opinion before their own decision | The answer is already given | In a review the software and the electrode answer after the decision |
| "The electrode could check 0 moments. In 0 the screen was wrong" | All clear | The record says what could not be checked, and what the software did not list |
| A birth full of hatched blocks and a short list of moments | The rest is fine | The blocks nobody can judge have their own list to step through |
| 58% on one page and 70% on another | A mistake | Both stand side by side: one at the alarm's share of false flags, one with the settings of the site |
| The published network of 2022 only among the sources | A stronger rival is being kept quiet | It stands in the table of opponents with its 90% and what it had learned from |
| A record with one row per moment and many numbers | Someone else has to find out what matters | Its first sentence says how often and how long the baby's heart was slow behind a normal number |
| The stretches the software had left out, in the list from the start | The answer for the moments around them is given away | They come after the last listed moment is decided |
| "52 of 83 such moments were real", before the first decision | The list is right more often than not, in every birth. A few very wrong births pull the count up. Found by Prelint | Beside it stands the count where few numbers were wrong: 2 of 10 |
| "Stayed on it: in 448" of 467 seconds, after the replay | The AI had been there from the first second. It marks the first 19 looking back. Found by Prelint | The AI's row in the chart says so. The sentence says that the alarm rang first |
| "My AI needed 19 seconds, but then stayed on it. It flagged 448" of 467 seconds, after the replay | 448 confirmed hits. The electrode could check only 110 of the 467 seconds. The screen was wrong in 59 of them and right in 25 | The headline says that the AI doubted the number, and names no count. What the electrode could check stands in blue in the chart and in the text below it |
| "My AI never saw the electrode", after the first answer | The AI was never taught with electrodes. It was, in other births | "My AI never saw this electrode" |
| "Decide first", in the review of the first birth after its replay | Those decisions were made without knowing the answer. The replay had shown the alarm, the AI and the electrode for four of these moments just before, and the record did not say so | The review says which answers were on the screen before, and the record marks those decisions |
