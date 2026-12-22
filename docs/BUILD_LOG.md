# Build log

Built from 22 December 2026 for ForgeHacks by one person with Claude Code. Sebastian set the goal, the rules and the limits. Agents did the research, the code and the reviews.

## Who did what

One main agent wrote the code and was the only one allowed to change it. The others worked in groups, each agent with its own question and without seeing the others' answers.

| Group | Agents | Their task | What it changed |
|---|---|---|---|
| Discovery | 10 | Find open recordings with a measured truth, and problems worth solving | This problem and this data were chosen |
| Sceptics | 9 | Argue against each candidate: has it been done, can it be tested, who would be misled | An earlier favourite was dropped. The software never says that a baby is fine |
| Breakers | 3 | Break the evaluation before the locked births are scored | Four hidden copies found, a timing error corrected, every network trained again |
| Judges | 8 | Judge the first complete version as a stranger would: page, texts, film, repository | It explained too much and showed too little. The app was rebuilt around one moment |
| Rivals and evidence | 7 | Compare with published work, build stronger opponents, find ways the app fails | The five-minute record, the two stronger opponents, flags without the mother's pulse are listed apart |
| Designers | 3 | Build three working versions of the same moment, separately | The splitting line, the instrument and the handle each come from a different one |
| Fresh viewers | 5, then 6, then 6, then 4 | Use the site without being told what it is | See the last section |

Decisions are in `docs/decisions`, the test plan is in `docs/PROTOCOL.md`.

## What went wrong, and what changed

| What we saw | What it was | What changed |
|---|---|---|
| The first network found 90% of what the hospital's experts had marked, then said "the mother" in 80% of the time in which the baby's heart really was slow | Expert labels are not the same as a measurement | The electrode is the judge. Training uses it too |
| The second network caught four times more than the simulated alarm but still dismissed 23% of slow baby minutes | It had seen too few slowing babies | Correct slow readings weigh more in training, and smooth slow-downs are added to correct stretches. 14% on the same births ([stored figures](../results/early_networks.json)) |
| Two recordings failed in exactly the same way | The public set contains recordings twice under other names. First six were found, then ten | Copies are left out. A test compares all recordings at every time shift |
| A tenth of the mother's readings vanished in the cleaned-up code | A steady finger-clip value was treated as a frozen one | Her channel is kept as recorded, with a test |
| The app explained a jump "from 125" when the recording said 145 | An average that straddled the jump | The explanation uses the clearest step. The test that caught it stays |
| A reviewer measured that the two heart rates in these files belong to the same moment. The project had compared them 5 and 12 seconds apart | An early estimate of the finger clip's delay, never checked again | Alarm, network inputs and training examples corrected before the locked test, and every network trained again. The alarm got slightly better, from 13% to 15% on the design births |
| In births where the screen was wrong most of the time, nearly everything was flagged, right or wrong | The model notices that a whole recording is wrong, and cannot pick out moments in it | The Evidence page shows the four such births in the locked test as a row of their own, next to the middle birth |
| The answer rule for slow numbers looked at the number from 18 seconds ago | The answer is late, the screen is not | It uses the lower of both numbers |
| The release check accepted a demo with empty networks | It only looked at the file size | It now rebuilds the demo and compares every byte |
| The quiz said "likely not the baby" at 88 beats | The rule for slow numbers was only applied on one page | One function writes all messages, and a browser test checks the rule |
| The quiz gave points. On the five hand-picked moments the simulated alarm got 3 and the model 2, although the model had questioned all three wrong screens | "Can't tell" and "baby or mother?" earned nothing, but a ringing alarm earned a point | No more points for machines. The quiz now counts how often each one spoke up, on wrong and on right screens. Changed after the locked test, which does not use the quiz |
| A button became dark text on a dark background once it was pressed and the pointer stayed on it | Two style rules in the wrong order. Nobody saw it until the app was filmed | Fixed, with a browser test |
| Two of six listed moments opened on "No reading" instead of the flag they were listed for | The answer comes 18 seconds late, and by then the belt had lost the heart | The list opens where the belt still gives a number, and an answer about the seconds before stays on the screen when the belt drops out |
| When the connection dropped between two questions the page said "Failed to fetch" and the button stayed dead | Only a missing file was handled, not a missing network. The rehearsal that switches the server off found it | A plain sentence, and the same button tries again |
| The page said that belt and mother both showed about 90 when the first case began | The story had been written from the picture, not from the recording | Rewritten from the raw numbers: the belt lost the baby, came back at 115, and the mother's pulse was 113 |
| The first page said that the mix-up lasted 38 seconds | It counted a few seconds in which the belt was still losing the baby. A reviewer read the raw numbers | A mix-up now begins where the belt comes back on another heart: 31 seconds, wrong in every second the electrode could check |
| The record said "in one stretch the baby's heart was slow" above a table with four such stretches | The sentence skipped what the software had left out. Seen while filming | It counts every row of the table, and a browser test compares the two |
| Two births exported under the same file name shared one review | The review was stored under the name and the length. An agent sent to break the page opened two different `good.csv` | A mark of the content is part of the key. A browser test opens two births with one name |
| The scale of the chart moved a little when the baby's hidden number was high | The hidden line took part in choosing the scale | Before the decision the chart does not know the electrode. Checked with the same birth with and without one |
| A decision vanished when a list was switched off | The record was built from the list in view | Every decision stays in the record |

Five agents who had not worked on the project reviewed this version, one each for the rules, the claims, the film, the product and the overall impression. The film's reviewer asked for the birth to be seen before the explanation. The product's reviewer found sixteen faults, among them the three above.

## What fresh viewers misunderstood

Four groups of AI viewers used the site without being told what it is. In the last one each had a role: a phone user, a judge, a midwife and someone who checks numbers. They wrote down what they saw first, what they thought it meant and where they got stuck. No person has been tested yet.

| What they saw | What they thought | What changed |
|---|---|---|
| "76 beats too high" beside the monitor's number | That 76 was the mother's pulse | The gap is a line between two numbers, and the words say "76 beats below the monitor" |
| "Alarm: silent" next to black alarm marks | A contradiction, or that no alarm had ever rung | "Not ringing" with the second it belongs to, and the heading counts: how long the mix-up lasted, how long the alarm rang, how long the software flagged |
| The software's opinion before their own decision | That the answer was already given | In a review the software and the electrode answer after the decision |
| "The electrode could check 0 moments. In 0 the screen was wrong" | All clear | The record says what could not be checked, and what the software did not list |
| A birth full of hatched blocks and a short list of moments | That the rest was fine | The blocks nobody can judge have their own list to step through |
| 58% on one page and 70% on another | A mistake | Both stand side by side: one at the alarm's share of false flags, one with the settings of the site |
| The published network of 2022 only among the sources | That a stronger rival was being kept quiet | It stands in the table of opponents with its 90% and what it had learned from |
| A record with one row per moment and many numbers | That someone else would have to find out what mattered | Its first sentence says how often and how long the baby's heart was slow behind a normal number |
| The stretches the software had left out, in the list from the start | That the answer for the moments around them was given away | They come after the last listed moment is decided |
