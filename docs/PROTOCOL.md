# How the model is tested

Written before any locked birth was scored. After the commit called "Lock", no code, threshold or split in `pipeline/` changed until the scoring. The last section lists what changed on the way, and why. After the scoring this text was edited for clarity, the notes on makers' alarms, on the reminder, on the delay and on the run with the authors' test folders were added, and the sentence on who tried to break the test was reworded. The original is in revision 0936074.

Result files name commits by the id they had when they were written. The commit messages were edited before publication, so the published ids differ; [results/revisions.json](../results/revisions.json) lists both. Files, order and dates are the same.

## Question

When the screen shows a heart rate that is not the baby's, who notices: a simple comparison of the two hearts, as monitors describe it, or the model?

## Truth

The electrode on the baby's head. More than 20 beats a minute away from the belt in three of four samples of a second: the screen was wrong. Less than 8 away: it was right. Other seconds are not scored, and neither are seconds without an electrode reading. Pieces of electrode signal shorter than 5 seconds do not count, because they are often the electrode's own fault. Expert labels are never used for scoring.

## Births

75 births have both a belt and an electrode recording. They were split once, by birth, before the network was designed:

- 25 design births. Used to choose the network, its training and both thresholds.
- 50 locked births. Scored once, after everything below was frozen. The saved result comes from that one run. The published check repeats the scoring and compares it with the saved result.

The other recordings have no matching electrode, or less than three minutes of overlap with one, and only help with training. The public set contains some recordings twice, whole or in part, under other names. Ten such copies are left out. A test compares the belt signal of all recordings at every time shift and fails if a design or locked birth holds a stretch twice, or if any stretch appears in two different births.

The files carry no dates and no patient numbers. So shared signal can be ruled out, but not that two separate recordings come from the same mother or show other hours of the same birth. The paper describes the files as excerpts of 635 recordings, 38 of them from pregnancy.

The recordings in the demo come from locked births, each read by a network that was not trained on it. The five moments on the first page were picked by hand to show five different situations, among them a mix-up the model misses and a right number it doubts. They are examples, not a measurement. The questions of the first version of the demo also came from locked births. They were picked by hand from the recorded signals before the lock and before this project's alarm or network had been run on them. No threshold, network or number in the results was changed because of any of these.

An early exploratory test looked at all pairs before the split existed. Boosted trees noticed 41% of the wrong time at 5% false flags where the mother's sensor worked, and a simple rule about 16 to 22%. No choice was taken from it.

(Added on 24 December, moved here from [decision 1](decisions/0001-pair-the-public-files.md).) While the matching command was written, one run also compared the contraction curves in the authors' own test folders. Nothing from it was kept, and the command leaves those folders out.

## Training for the locked test

Five groups of ten births. For each group a new network is trained on everything except those ten births. The recipe, including the number of steps, comes from the design births. Nothing is tuned afterwards.

How much luck is in one training run? On the design births, three runs that differ only in their random start noticed 48%, 48% and 45% of the wrong seconds. Averaging them gave 47%. So one network is used, the first.

At 5% false flags the first run took 14.6% of the slow but correct seconds for the mother, the other two 15.7% and 15.4%. Before training, 15% had been set as the most that is acceptable. This is a narrow pass, and the reason why the program never says "not the baby" under 110.

The same network without its long memory was also scored on the design births. It noticed 31% ([decision note 3](decisions/0003-a-small-network-with-a-long-memory.md)). It is not scored on the locked births.

## Compared methods

1. Simulated monitor alarm: the baby's and the mother's number within 5 beats of each other, in three of the four samples of a second. Both sensors must deliver a new number for that. The app keeps showing her last number for up to 6 seconds, and the alarm does not use it. This is an approximation. It reacts at once. (Corrected on 22 December: this text used to say that makers do not publish their rules. Some manuals do. The Sonicaid FM800 warns when two rates stay within 3 beats for more than three minutes. The GE Corometrics 250cx compares the timing of single beats for about a minute, which these files do not contain. The Philips Avalon, on which these births were recorded, warns when the two numbers are the same or very similar: newer versions at once unless a delay is set, an older one after about a minute. Its manual does not say how close they must be. The rule of the FM800 was added to `results/experiments.json` for the design births, where it never rang.) On the design births, other time shifts and double rates did not help it. Waiting longer did later, see *Stronger opponents* below.
2. The same alarm plus a reminder whenever the mother's sensor has been silent for a minute. Simple, no AI, and a serious competitor. (Added on 23 December: in the scoring the reminder is switched off up to 15 seconds before her sensor returns, because it shares the test made for the model, which answers late. The code did this before the lock, but this text did not say it. On the design births the alarm with this reminder lets 62% of the most misleading seconds pass (110 or more on the screen, the baby under 100), and the reminder comes up in 21% of the correct ones. If it stayed on until her sensor returns, these would be 56% and 22%. Counted from the recorded numbers, without a network ([results/counts.json](../results/counts.json)). The 50 births were not counted again.)
3. This model, with both thresholds taken from the design births.

## Numbers reported

Main result: the share of wrong seconds noticed by the model and by the alarm when both flag the same share of correct seconds. For this one comparison the model's threshold is set on the scored births themselves, so that its false flags match the alarm's. A second row does the same at 5%, where the alarm gets the tolerance that suits it best.

All seconds are pooled, so births with long mix-ups weigh more. These are therefore reported next to it, whatever they show:

- a range from drawing the births again 1,000 times
- the same comparison without the birth that has the longest mix-ups
- births where the screen was mostly right and births where it was mostly wrong, with false flags in each
- the middle birth
- seconds in which the mother's sensor gave a number, where the alarm can work

With the fixed thresholds from the design births: wrong seconds that nobody questioned, the same while the screen showed 110 or more and the baby was under 100, correct seconds wrongly doubted, slow but correct readings taken for the mother, and all of it split by whether the mother's sensor was working.

Mix-ups of 15 seconds or more: how many were flagged for five seconds in a row before they ended. Undecided gaps of up to 10 seconds belong to a mix-up. Delay is only measured for mix-ups that began after 30 seconds without one. (Added on 23 December: at least 5 of these seconds must also be shown to be right. The code asked for this before the lock, but this text did not say it.) (Added on 24 December: this is counted in the finished recording. After five flagged seconds in a row the model's answer comes 24 seconds after the start at the earliest, so in a shorter mix-up it comes after the end.)

## The published network, for reference

The Lille team published a network for the same question. It reads a finished recording from both ends, and it was trained on the recordings used here. It can therefore not be tested fairly on them, and it is not one of the compared methods. On the design births it noticed 90% of the wrong seconds at the alarm's share of false flags, where this model noticed 48% and the alarm 15%. How much of that comes from having seen these births, and how much from reading the future, cannot be told from these files.

## Log

The one scoring run is written to `results/scoring_log.txt`. Later runs with `--check` compute everything again and compare it with the saved result. The log also names the runs on the design births, and the one run of two opponents on the locked births that was not planned. The end of this page tells what it gave.

## What changed before the lock

Before the lock, three separate attempts were made to break this test. None of them scored a locked birth. They led to these corrections:

- The alarm compared the mother's number from 5 and 12 seconds later. In these files both numbers belong to the same moment. The alarm, the network's inputs and the artificial training examples now use that. The Lille paper reports that on Philips monitors the mother's number arrives 5 or 12.5 seconds late. In the public files that seems to be evened out: on the design births, screen and mother were within 5 beats in 50% of the wrong seconds with both numbers, in 39% if her number is taken 5 seconds later and in 33% at 12 seconds ([results/counts.json](../results/counts.json)).
- The electrode was shifted by half a second in one direction. It needed a quarter of a second in the other.
- Four more copies were found, all without the mother's pulse, so the alarm could not have worked in them.
- The first version of the main result had no range, and hid that a few births decide much of it.

## After the locked test

On 22 December, while the texts were being checked, the locked scoring was repeated with the same numbers, and further splits of the 50 births were computed. Nothing was changed because of them, and none of them is used or reported.

The same evening the simulated alarm was counted once more on the 132 wrong stretches, because an automated review asked how often it had rung at all. It rang for at least one second in 76 of them, and for five seconds in a row in 53, as reported. No network was run for this. The 76 stands only here and in no results file.

On 23 December the lists of the 11 demo births were counted, from the answers of the frozen networks ([results/demo_list.json](../results/demo_list.json)): they list 153 moments, leave out 34 stretches in which the electrode shows the screen wrong for 15 seconds or more, and call 420 of the 1,329 minutes impossible to judge from these numbers. Nothing was changed because of it. (Corrected on 24 December: this text said 421 of 1,330, because the minutes of each birth had been rounded before they were added.)

On the same day two counts were made from the recorded numbers of all 75 births, and a third on the design births, without a network (`python -m heartbeat.counts`, [results/counts.json](../results/counts.json)). While the screen was wrong, it was within 10 beats of the mother's pulse in 18% of the seconds of the design births and in 38% of those of the locked births. When the alarm rang although the screen was right, both hearts were beating almost equally fast in 99% and 97% of the seconds. Nothing was changed because of it.

Later on 23 December an automated review asked how good this is in an ordinary birth. These recordings can't show that, because every baby in them had an electrode. They can only show births with few wrong numbers. These counts were made for it (`python -m heartbeat.ordinary`, [results/ordinary.json](../results/ordinary.json)). Nothing was changed because of them.

- **The 50 locked births.** Only the counts per birth in `results/test.json` were added up, in groups by the share of the checked seconds in which the screen was wrong. No recording was opened and no network was run. The limits, 5% and 30%, were set after the test, so all three groups are stored. In the 27 births under 5% the model noticed 26% of the wrong seconds and the alarm 7%, in the 12 births from 5 to 30% it was 32% and 16%, in the 11 births from 30% on, 73% and 39%. These 11 births hold 66% of all wrong seconds and 82% of those the model noticed. The false flags are equal only over all 50 births together. In the three groups the model flagged 1.4%, 1.5% and 19.1% of the correct seconds by mistake, the alarm 1.6%, 3.5% and 13.9%.
- **The second row at 5%**, promised above, was in the stored result from the start but shown nowhere. Now it stands on the Evidence page: alarm 34%, with a limit of 7 beats, model 66%.
- **The list.** On the 25 design births, with the frozen networks and thresholds, it holds 212 moments in 33 hours. For 156 of them the mother's sensor had given a number within the last minute. The review shows the others only on request, or from the start if her sensor was silent for most of the recording. The electrode could judge at least 5 seconds of 83 moments. In 52 the screen was wrong for at least half of these seconds, in 20 for none. In the 13 births under 5% it was 2 of 10, and in 6 the screen was never wrong. The settings of the model had been chosen on these 25 births.
- **Without the seconds in which both hearts are alike.** This choice helps the alarm, because nearly all its mistakes lie there. On the design births, leaving out the correct seconds in which both hearts beat almost equally fast, the alarm noticed 15% of the wrong seconds with 9 false ones. With as few the model noticed 8%, so here the alarm was ahead. The model needed 29 false seconds to notice as many as the alarm, and at 1% false flags it noticed 32%.
- **Gaps in her pulse.** In 17% of the wrong seconds of the design births her sensor had dropped out for up to five minutes, and the screen was within 10 beats of a straight line across that gap. The line is only an estimate. There the alarm noticed 0% and the model 70%, but the model also flagged 18% of the correct seconds as close to the line, against 3.5% of all.
- **What noticed and caught mean.** 53% of the wrong seconds of the design births showed a number under 110. There the page never says "not the baby", it asks whose number it is, but a flagged second counts as noticed. With equally many false flags overall, the model noticed 62% of these seconds and the alarm 25%. Of the wrong seconds with 110 or more on the screen it was 33% and 3%. With the settings of the demo the model caught 57 of the 88 wrong stretches, and in 23 of them its answer came after the end. Of the 20 stretches that began after 30 seconds without a wrong number it caught 8, and in 4 of them the answer came after the end. (Added on 24 December: of the wrong seconds the model found at equal false flags, 67% showed a number under 110.)
- **The dangerous seconds, split** (added on 24 December). The scoring stored only how many seconds passed in which the screen showed 110 or more and the baby was under 100. On the design births there were 814 of them. With the settings of the demo the model flagged 39%, said "can't tell" in 49% and let 12% pass.

The questions below came up later. They were answered on the 25 design births, with the frozen networks and thresholds. The first one was later asked on the 50 test births too, see the end of this page.

- **Stronger opponents** (`results/opponents.json`). A rule that waits as long as the model does, in 72 settings, and boosted trees on the same inputs. The best setting of each is compared, which favours them. At the alarm's share of false flags the rule noticed 26% of the wrong seconds, the trees 42% and the model 48%. The range for the difference between model and trees includes zero.
- **A rule that looks both ways** (`looking_both_ways` in the same file, added on 24 December). The page is offered only for finished recordings, so a simple rule may use what comes long after a second too. It draws a straight line across gaps in the mother's pulse of up to 0, 60 or 300 seconds, and averages the distance between screen and mother over 30, 60, 120, 180 or 300 seconds before and after. The best of these 15 settings (60 and 300) is compared, which favours the rule. At the alarm's share of false flags it found 38% of the wrong seconds and the model 48%, at 5% it was 48% and 55%. With the setting for each birth chosen on the other 24 the rule found 34%. The range for the model's lead over the best setting goes from -15 to +40 points, so it includes zero. In the 13 births under 5% the rule found 0% and the model 44%. (Added later on 24 December: 71 of the 100 seconds the model found there come from one birth, in which the alarm found 62. In the other 12 births the model found 29 of 147 and the alarm 28.) This rule was not run on the locked births.
- **The contraction curve.** The network reads it, but on the design births it brought nothing that could be measured: with a flat curve the same networks noticed 53% of the wrong seconds instead of 48%, with the curve of another birth between 47% and 52%. So no text claims a gain from it.
- **One input taken away** (`results/sensors.json`, added on 27 December). The page *Take a sensor away* silences a curve for the whole birth and shows one half minute, which I chose. This asks the same of all 25 design births, at the alarm's share of false flags: with everything the network finds 48% of the wrong seconds, without the mother's pulse 26%, without the contractions 45%, without both 15%. The loss without her pulse is 9 to 37 points when the births are drawn again. The range without the contractions includes zero. The flat curve of the bullet above is another way to take the contractions away: held at each birth's own mean, the network finds 53%. Nothing was set or changed, and no locked birth was opened.
- **A slow finger clip** (`results/experiments.json`, `late_finger_clip`). The mother's pulse is delayed by up to 12 seconds.
- **Swapped hearts** (`swap`). In 42 stretches where the screen was right, 40 seconds of the mother's real pulse are written over it.
- **The five-minute record** (`five_minute_record`). A block is marked *look again* when at least 15 of its seconds were flagged while the mother's sensor was working, *no mix-up found* when at least 60 seconds were clear, and *can't tell* otherwise. (Added on 23 December: a mix-up across the border of two blocks could leave both marked *no mix-up found* although it stood on the list. Now a block into which a listed moment reaches is marked *look again*, or *can't tell* if that moment was found without the mother's sensor. On the design births this changed 3 marks, 2 of them from *no mix-up found*. None of the 3 is among the blocks checked here, so the counts are the same under both rules, see `marks_that_follow_the_list`.) The result file still uses the older names `told apart` and `not told apart`. It is checked in the 118 blocks in which the electrode could show for at least a minute whether the screen was right or wrong. For the alarm with the reminder, a second is clear only if both sensors gave a number in it. (Added on 23 December: that is stricter than the reminder described above. If a second counted until her sensor had been silent for more than a minute, the alarm would clear 58 blocks instead of 48, and 11 of them instead of 2 would hold at least 15 wrong seconds. Counted from the recorded numbers, without a network ([results/counts.json](../results/counts.json)).)

On 24 December the lists of the 11 demo births were read through once more, together with what the electrode says about each listed moment, as the page shows it to every visitor. This was done to choose the birth the page offers after the first one. Birth 10 was picked, opened at its sixth moment, because in four moments in a row the number there is mostly normal, while the electrode shows it to be wrong and the baby's heart to be slow for a part of the time. Later that day the opening was moved by hand to its seventh moment. In the sixth the mother's pulse lies on the monitor's line and the simulated alarm rings too, so it does not show what an AI is needed for. In the seventh her sensor gives no number until the last second, the alarm stays silent, and the AI flags 64 of the 117 seconds. It is an example picked by hand and no result. The same day the page changed to Birth 5, opened at its tenth moment. In Birth 10 nobody can tell from the numbers alone whose heart it was, and none of its boxes is white. In Birth 5 the monitor's line runs along the mother's pulse, so a person can answer, and more than half of its boxes are white. The simulated alarm rings in that moment, too. No rate was computed from it, and the networks, the settings, the lists and the results stayed as they were.

The same day two other methods were run on the 50 test births during an automated review of this package. The plan does not foresee that. The waiting rule and the boosted trees had settings picked on the design births, and the rule was also tried in all its settings. At the alarm's share of false flags the rule noticed 39% of the wrong seconds, the trees 50% and the model 58%, as before. The range for the difference between model and trees goes from -2 to +18 points, so it includes zero. The network that had learned from all births was read on them too, which says nothing, because it knew them. So of the questions above, the one about stronger opponents has now been asked on the test births too. Its output was not kept, the figures were noted by hand here. The networks, the settings and the results stayed as they were.

On 26 December, still outside the plan, three things were stored that the texts had named or needed. Nothing was set, chosen or changed because of them, and the score of my AI had been fixed since 22 December.

- **The same two methods once more** (`python -m heartbeat.opponents --locked`, [results/opponents_test.json](../results/opponents_test.json)), with the settings picked on the design births. The figures came out the same: 39%, 50% and 58%. The lead of my AI over the rule goes from +12 to +29 points. At 5% false flags the rule noticed 44%, the trees 60% and the model 66%.
- **What the one result consists of** (`python -m heartbeat.ordinary --locked`, [results/ordinary_test.json](../results/ordinary_test.json)). Until then the texts described the parts of the result, such as the wrong numbers of 110 or more, on the design births only. The frozen networks read the 50 test births again, and the same counts were made there. A test checks that the parts add up to the stored result. 70% of the wrong seconds showed 110 or more. Of these the model noticed 54% and the alarm 22%. Of the 1,511 dangerous seconds the model flagged 58%, said "can't tell" in 34% and let 8% pass. The list held 425 moments, the electrode could judge 170 of them, and 117 were real. In the 27 births under 5% it was 7 of 32. Without the seconds in which both hearts are alike, the alarm noticed 31% with 33 false ones, and the model needed 170 to notice as many.
- **One figure at 1% false flags.** The model noticed 30% of the wrong seconds there, between 16% and 49% when the births are drawn again. It stands beside the figure of the network from Lille. The log holds two lines for these counts, because this figure was added and everything was counted again.

On 27 December one more part of the one result was counted, again with the frozen networks and thresholds and with nothing set or changed. An automated review had counted it first, because a text said that the model "doubted" only 11% of a baby's slow heartbeats.

- **Both answers to a slow heart** (`python -m heartbeat.slow`, [results/slow_hearts.json](../results/slow_hearts.json)). The scoring had stored how often the model suspected the mother while a baby's heart was under 110 and the screen said so: in 11% of the 5,464 seconds, as often as the alarm. It had not stored how often the model said "can't tell" there: in 51%. The other 38% passed. On the design births it was 15%, 35% and 50% of 3,778 seconds.

The texts now name the figures of the test births first.
