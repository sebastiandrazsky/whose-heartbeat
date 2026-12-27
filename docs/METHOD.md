# The full method and all results

The [README](../README.md) has the short version. This page holds what an engineer or a doctor would ask next. Where the figures from other people's work come from stands in [SOURCES.md](SOURCES.md).

## Was it really the mother?

In the moment on the first page the monitor says 137 and the electrode on the baby's head says 61. Could the belt have counted the slow heart twice? It is a fair question, twice 61 is 122. A minute later it happened again, and that time the baby's heart climbed from 60 to 106 within 20 seconds. A belt that counts double would have climbed from 120 to 212. The screen stayed near 130, and so did the mother's pulse. So it was most likely hers.

## The sensors, and what professionals call this

During labour a belt sensor listens for the baby's heart through the mother's skin. It can slip onto the mother's own pulse. The number on the screen still looks normal, and the baby's own heart is nowhere on it. An electrode on the baby's head is far more reliable, though it too can pick up the mother's heart [if the baby's has stopped](https://www.nice.org.uk/guidance/ng229/chapter/Recommendations). It can only be attached [once the waters have broken](https://doi.org/10.3390/bios12090691), and it can pass on an infection, so [continuous monitoring starts with the belt](https://doi.org/10.1016/j.ijgo.2015.06.020).

Professionals call this mix-up maternal heart rate artefact, or signal ambiguity, on the cardiotocograph (CTG). The belt is the external ultrasound transducer, the electrode the fetal scalp electrode.

## What it does

It is made for the people who go back through a birth: midwives and doctors in a case review, and the lead midwife for fetal monitoring who prepares it.

- **It starts with two hearts.** The first page puts the monitor's sensor in your hand, in one second of a real birth. You choose a heart, and the electrode on the baby's head answers. The headline then counts how many seconds of the mix-up the AI caught without that electrode, and how many a simulated alarm caught. A replay shows what came after.
- **It reads the whole recording.** The 11 births of the demo, 22 hours together, take a few seconds inside the browser. They are not typical births: they are all the test births in which the electrode shows the screen wrong for at least 20 seconds in a row, and also right for as long, not counting stretches that begin in the first two minutes or reach into the last 20 seconds of a recording. The rule about the first two minutes leaves out one birth (b186 in [test.json](../results/test.json)). In it the AI found 302 of 327 wrong seconds, but also flagged 71 of 119 right ones.
- **It keeps the five-minute record.** The recording is cut into blocks of five minutes. The app calls such a block a box. Each gets one of three marks: *look again*, *can't tell*, or *no mix-up found*, with the reason. No block says *no mix-up found* where a moment on the list reaches into it.
- **It brings you to the moments it doubts.** You see the screen and the mother's pulse, and you decide.
- **Only then do the alarm, the AI and the electrode answer.** Where an electrode was attached, it shows whether the screen was right. At the end you also decide on the stretches the AI left off its list.
- **It says how to notice such a moment.** Where the line broke off and how far it jumped, how often the number ran within 10 beats of the mother's pulse, and whether it was the second stage of labour. The page [takes this](../web/src/core/clues.ts) from the recording, not from the AI. Beside it stands what the [British guideline](https://www.nice.org.uk/guidance/ng229/chapter/Recommendations#use-of-cardiotocography-for-monitoring-during-labour) asks staff to do when in doubt.
- **It hands you a record.** One row per moment with the numbers behind it, your decision and the time of day, plus your remarks, to print or save as a table. Its first sentence says for how long you decided that the number was the mother's. Where an electrode was attached, it says how long the screen hid a slow heart.

The list says where to start. As a rule a moment needs 15 flagged seconds in one piece to get on it. If a five-minute block has that many only in shorter pieces, its longest piece is listed. In the 11 births of the demo the electrode shows [34 more](../results/demo_list.json) wrong stretches of 15 seconds or longer, and the page asks about them at the end. That is more than the 24 missed in the whole test below, because the rules differ: in the test, five flagged seconds in a row are enough.

It needs no new hardware. It works with the numbers a monitor can already store: the belt, the mother's pulse and the contractions. The mother's pulse has to be in the recording. Where it is missing, the AI mostly says *can't tell*. In the demo that is the answer for almost a third of the five-minute marks. It opens files in the hospital's research format (`.fhrm`) and tables (`.csv`, four rows a second, columns `belt` and `mother`, and `contractions` and `electrode` if there are any). A unit may follow each name in brackets, as in `belt (bpm)`. A column with the time of each row is only used to check the spacing. It is called `seconds`, `sec`, `time`, `t` or `timestamp`, and holds seconds, milliseconds or a time of day. Your own files never leave your computer.

### The examples on the page, counted

These births and moments were picked by hand. They show how the tool works and are no result. On the first page and in the record, the electrode's last number counts for up to three more seconds. In the test it does not.

- **The first moment**, Birth 7 at 1:59:20. The monitor says 137, the electrode says 61. The mother's pulse was 127 just before. In that minute the screen was wrong for about 31 seconds. The AI caught 29 of them, the simulated alarm 3. The electrode could check 27 of the 31.
- **Its replay.** A minute later it happened again, and the number stayed close to the mother's pulse until the recording ended, 467 seconds later. In the finished recording the AI doubted the number in 448 of these seconds. Played as if live, its first flag comes after 19 seconds. The simulated alarm rang first, on and off, in 203. The electrode could check 110 of the 467: the screen was wrong in 59 of them and right in 25, and in 26 the two numbers were 8 to 20 beats apart. Of the 25 right ones the AI doubted 21. The recording does not say when the baby was born.
- **The five moments of the first page.** In two of them the screen was right, so always answering "the mother's" does not work. In one the AI misses most of the mix-up, and in one it doubts a number that was right.
- **Birth 5**, the one to start a review with. It opens at the tenth of its 22 moments. The monitor's line runs along the mother's pulse there, within 10 beats in 38 of the 39 seconds in which her sensor gave a number, so a person can answer. In 48 of the 55 seconds the number is a normal one. The electrode could check all 55: wrong in 49, right in 2, too close to call in 4. In 31 of the 49 the baby's heart was slow. The AI flagged all 55 seconds, and the simulated alarm rang in 35. In moments 10 to 14 the electrode mostly disagrees with the screen. In moment 14 the mother's sensor gave one number, and the alarm stayed silent. In moments 3, 8, 9 and 16 the electrode does not settle who was right, and moment 1 it cannot check. The number is wrong more often here than in most births. **[Birth 11](https://sebastiandrazsky.github.io/whose-heartbeat/#review?birth=DopMHRVal0032)** is a calmer one: almost four hours, 7 moments, and in the second of them the monitor was right.
- **[Birth 8](https://sebastiandrazsky.github.io/whose-heartbeat/#review?birth=DopMHRTrain0158)** is the other kind. In most of its moments the screen shows a low number. There the simulated alarm rings, and the AI only asks whose number it is, because a low number can also be a baby in trouble.
- **Birth 7 in the review.** The first page and its replay have shown some answers before. The page says so, and the record marks what you decide there.

### The practice births

On [Spot it yourself](https://sebastiandrazsky.github.io/whose-heartbeat/#spot) a visitor learns three clues on the birth of the first page and uses them on other births. The clues are for people, and [their sources](SOURCES.md#the-clues-and-what-staff-do) are guidelines and the paper from Lille. I chose the births by hand, after the test, because each teaches something else. They are examples to practise on, not a test, and no result comes from them.

| Shown | Shaded part | The electrode says | My AI flagged | The simulated alarm rang in |
|---|---|---|---|---|
| Birth 7, the lesson | 31 seconds from 1:59:04 | not the baby | 29 | 3 |
| Birth 10 | 39 seconds from 15:42 | not the baby | 37 | 30 |
| Birth 2 | 40 seconds from 39:40 | the baby, and slow | 0 | 0 |
| Birth 9 | 32 seconds from 21:26 | a wrong number, and whose heart it was stays open | 10, and unsure in 16 | 0 |
| Birth 1 | 97 seconds from 2:50:18 | nothing, it had been silent for ten minutes | 94 | 38 |

**Birth 9 is the hard one.** At 21:53 the screen said 149 and the baby's heart was at 75, so the number was wrong. It can be the mother's pulse, which had last been at 116. It can also be the baby's slow heart counted twice: in the 27 seconds with both numbers the screen showed about 2.1 times the electrode's number. The mother's sensor gave an impossible 240 or nothing, so nothing settles it. *The mother's* and *I can't tell* both count as right.

[A test](../web/test/spot.test.ts) reads these births again and compares every count.

### What changes when a sensor is taken away

A neural network can't name its reasons. But one can take an input away and see whether the answer changes. [The page](https://sebastiandrazsky.github.io/whose-heartbeat/#spot?step=5) does that with the 31 seconds of the first mix-up. It replaces one curve with silence for the whole birth, and the same network reads the birth again, in the browser.

| Taken away | Flagged | Unsure | The simulated alarm rang in |
|---|---|---|---|
| Nothing | 29 | 2 | 3 |
| The baby's electrode | 29 | 2 | 3 |
| The contractions | 10 | 21 | 3 |
| The mother's pulse | 0 | 31 | 0 |

The electrode changes nothing, because it is never an input. My AI needs none to read a birth.

Without her pulse the network itself still suspects 30 of the 31 seconds. Then a rule of mine takes over: once her sensor has been silent for 60 seconds, a flag counts only as *unsure* ([*possibly not the baby*](#what-it-says)).

In this half minute, which I chose, the contractions matter most: without them the AI flags a third as much. Over all 25 births I built it with, it is the mother's pulse. With everything the network finds [48%](../results/sensors.json) of the wrong seconds, without her pulse 26%, without the contractions 45%, at equally many false flags. This was [counted on 27 December](PROTOCOL.md#after-the-locked-test), after the test, with the same networks. The contractions bring no gain that 25 births can show.

### The stage of labour

The Lille data set notes for some recordings where the second stage of labour begins (`Stage2_Start` in the experts' annotations, counted in quarter seconds). For 8 of the 11 births of the demo it does, and the site shows it there ([`library.py`](../pipeline/heartbeat/library.py)). The second stage runs from the full opening of the cervix up to the baby's birth. The data set does not say whether its mark means the full opening or the first push, so the site only says when the stage began, and calls it the last part before the birth. The AI is not told the stage. About the mother's health, her medicines and how the baby did, the public files say nothing, and neither does the site.

## What is new here

**An open test in which the baby's own electrode answers.** Public recordings come with experts' opinions about what the belt was following. The Lille team that published them could check them against the electrode on the baby's head: its experts looked at it when they labelled births that had one, and its own test used it as the judge. But the answers of that test are not public, only its authors can score with it, and belt and electrode were published as separate files, with no list of pairs that I could find. Both files contain the same contraction curve. Matching those curves joined 75 belt recordings to 89 electrode recordings, and [one command](../README.md#run-it) finds every match again. On [one page of the demo](https://sebastiandrazsky.github.io/whose-heartbeat/#match) you can put two files together by hand, and with [another command](../benchmark/README.md) you can test your own method on the same births.

**A teacher that anyone can use.** In these 75 births the electrode now says second by second whether the screen was right, so anyone can train and test with it. The Lille team had once tried automatic labels like these and then chose experts' labels. This project went the other way round. Its first network learned from the experts' labels alone. On 16 recordings with an electrode it said "the mother" in four of every five minutes in which the baby's heart really was slow, and its score on those labels had not shown it. Two later networks can be compared with each other, though not with that figure, because the count was another one: on the design births, the first to learn from the electrode took 23 of 100 slow but correct seconds for the mother, the recipe used today 14 ([stored figures](../results/early_networks.json)). Without the electrode, experts miss mix-ups too: in the Lille team's test, two of them who could not see it found 16% and 61% of the false signals ([paper, 2022](https://doi.org/10.3390/bios12090691)). That team also published [a network for this problem](PROTOCOL.md#the-published-network-for-reference). The [results](#results) say how the two compare.

**A review in which a person decides.** The AI brings the moments, asks first and answers after. What is left at the end is a record.

## What it says

| Answer | Meaning |
|---|---|
| Likely not the baby | The mother's sensor gave a number within the last minute, and the number on the screen is probably not the baby's. True for about seven of ten flagged seconds, on the 25 design births and on the 50 test births. In both, one second in eight was wrong. In births with fewer wrong numbers it is true less often. |
| Possibly not the baby | The same after her sensor had been silent for more than a minute. True for about one in three. |
| Can't tell | The reading can't be trusted at this second. |
| No mix-up found | The AI found no mix-up. It says nothing about the baby's health. |
| Low number. No mix-up found | Under 110, and nothing in the numbers points to the mother. This is not a check of the baby's health. |
| Low number. Whose is it? | A low number may be the mother's pulse, or a baby in trouble. Under 110 the AI never says "not the baby". |

[Why no answer ever says that the baby is fine](decisions/0002-never-say-the-baby-is-fine.md).

## How the AI works

My AI is a small neural network trained for this one question, not a chatbot. For every second it looks back over about eleven minutes of three signals and says how likely it is that the number on the screen is not the baby's. The network was written for this project in PyTorch and trained on a laptop with about 700 recordings. In the browser it is plain TypeScript without a server. [A test](../web/test/parity.test.ts) lets the networks of the site read 25 minutes of a real birth in both versions and compares the answers.

**A network that tells a slow baby from a mother.** The final version learned from the electrode where a birth has one and from the experts' labels elsewhere, from real stretches of a mother's pulse spliced into her baby's recording, and from smooth slow-downs added to babies shown correctly. About a third of the practice pieces hold such a spliced mix-up, correct low numbers count four times, and in many pieces the mother's sensor drops out ([`train.py`](../pipeline/heartbeat/train.py)). None of this happens in the test.

**An answer that never looks far ahead.** What it says about a second uses nothing recorded more than 18 seconds later, so the same network could one day run beside a monitor. [A test](../web/test/blind.test.ts) overwrites everything after that, and the electrode too. No answer changes.

Inside the network:

```mermaid
flowchart LR
  A[Belt] --> F
  B[Mother's pulse] --> F
  C[Contractions] --> F
  F[37 inputs per second] --> N[Causal convolution network<br>65,857 parameters, 11 layers<br>about eleven minutes of memory]
  N --> P[Answer for each second,<br>18 seconds later]
```

## Results

<!-- numbers from results/test.json -->
The test covers 50 birth recordings the AI had never seen. The result comes from one scoring run after everything was fixed. Later runs only repeated it, and [the protocol](PROTOCOL.md#log) lists what else was looked at. Each birth was read by one of five networks that had been trained without it, though with the other 40 test births. For 654 minutes belt and electrode were close enough or far enough apart to say who was right. In 83 of these minutes the screen was wrong, spread over 45 births. Wrong means more than 20 beats away from the electrode. The cause can be the mother's pulse, a slow heart counted twice, or noise.

| Share of wrong seconds found | Simulated monitor alarm | Whose Heartbeat? | Correct seconds flagged by mistake |
|---|---|---|---|
| All 50 births | 31% | **58%** | 3.3% for both |
| Range when the births are drawn again at random | 19 to 43% | 42 to 73% | |
| The 27 births with few wrong numbers, under 5% of the checked seconds | 7% | **26%** | 1.6% and 1.4% |
| With more false flags allowed, the alarm with its best limit (7 beats) | 34% | **66%** | up to 5.0% for both |
| Only seconds with a number from the mother's sensor, false flags matched again | 62% | **85%** | 4.8% for both |
| Settings of the demo, fixed in advance on other births | 31% | **70%** | 3.3% and 6.0% |

In the first row the two are 18 to 38 points apart when the births are drawn again. The AI found more in 29 births, the alarm in 4, and in 12 they were equal. To compare at equal false flags, the AI's threshold was set on these births, as the protocol had said before the scoring. The settings of the demo were fixed before, on the design births. With them the AI caught 108 of 132 wrong stretches of 15 seconds or more, the alarm 53.

**What *found* and *caught* mean.** The protocol says *noticed* for *found*. Every flagged second counts as found, also one with a number under 110, where the AI only asks whose it is. On the 50 test births, such low numbers were 30% of all wrong seconds and 34% of the ones the AI found. Of the others, the numbers of 110 or more, the AI found 54% and the alarm 22%, with equally many false flags overall. (On the design births low numbers were 53% and 67%, and of the others the AI found 33%, the alarm 3%.) A stretch is caught when five seconds in a row are flagged in the finished recording. The AI's answer to that comes 24 seconds after the start at the earliest, so in a shorter stretch it comes after the end. On the test births this was so in 47 of the 108 it caught.

**The list.** On the 50 test births it held 425 moments in 64 hours. The electrode could check 170 of them, and [117](../results/ordinary_test.json) were real: the screen was wrong for at least half of the checked time. In the 27 births with under 5% of the checked seconds wrong it held 130 moments in 35 hours, 32 could be checked and 7 were real. In 19 the screen was not wrong for a single second. On the 25 design births it was [52 of 83](../results/ordinary.json), and 2 of 10 in those with few wrong numbers. The AI's settings had been chosen on these. The page on which you choose a birth names the result on the test births.

**What slips through.** With the settings of the demo the AI flagged 70% of the wrong seconds, said "can't tell" in 25% and let 5% pass as the baby's. The alarm let 69% pass. In the most misleading seconds the screen hides a slow heart: it says 110 or more, and the baby is under 100. Of those the AI let 8% pass and the alarm 82%, or 58% with an extra reminder to put the mother's sensor back on. Passed means neither a flag nor a "can't tell". On the 50 test births there were [1,511](../results/ordinary_test.json) such seconds: the AI flagged 58% of them, said "can't tell" in 34% and let 8% pass. The alarm flagged 18%. On the 25 design births there were 814 ([counted](../results/ordinary.json)): the AI flagged 39%, said "can't tell" in 49% and let 12% pass.

**It asks for a second look instead.** With the same settings the AI flagged 6.0% of the correct seconds by mistake and said "can't tell" in 28%, mostly while the mother's sensor was silent. The alarm flagged 3.3%, and its reminder came up in another 22%.

**Slow hearts.** When a baby's heart really was under 110 and the screen said so, the AI suspected the mother in 11% of the seconds, as often as the alarm (11%), said "can't tell" in 51% and let 38% pass without a question ([results/slow_hearts.json](../results/slow_hearts.json)). At equally many false flags it was 5.5% against 11.0% on the 50 test births, but 10.3% against 10.6% on the 25 design births, so this is no advantage to rely on. So under 110 it asks whose number it is and never says "not the baby".

### Could it warn during a birth?

That test comes later, beside a running monitor, where nobody acts on it yet. But my AI answers 18 seconds after each moment, and on the recordings I counted how that works out. 37 of the wrong stretches began after 30 seconds without a wrong number, at least 5 of them shown to be right. The AI caught 29 of them, half of those 29 after 24 seconds. That is the shortest delay possible here: a first flag takes 19 seconds, and a catch needs five flagged seconds in a row. The simulated alarm caught 13, but it is quicker: half of its 13 within 9 seconds. In 11 of the 29 the mix-up was over before the AI's answer came. On the 25 design births the AI caught 8 of 20 and the alarm 1 of 20, and 4 of these 8 answers came after the end. The false flags are the ones above: 6.0% of the correct seconds flagged by mistake, against 3.3%.

In the birth of the first page the wrong number came back a second time. The simulated alarm rang first, but on and off. An AI that had been listening would have needed 19 seconds. After that the recording ran on for 7 minutes and 28 seconds. It is one example, chosen for the page. [The page replays it](https://sebastiandrazsky.github.io/whose-heartbeat/).

Beside a running monitor the mother's number may arrive late. That was tested too: with her number 12 seconds late my AI still found 36% on the design births, the alarm 8% (see *a slow finger clip* in [the protocol](PROTOCOL.md)).

<details>
<summary>More tests: the five-minute marks, other methods, where the gain comes from</summary>

| Share of wrong seconds found | Simulated monitor alarm | Whose Heartbeat? | Correct seconds flagged by mistake |
|---|---|---|---|
| Settings of the demo, while the mother's sensor was working | 39% | **76%** | 4.2% and 4.4% |
| The middle of the 28 births with half a minute or more of wrong numbers | 21% | **55%** | 3.3% for both |
| Without the birth that was wrong the longest | 29% | **56%** | 3.1% and 3.1% |

**The five-minute record**, measured on the 25 design births: 35 blocks were marked *look again*, and 24 of them held 15 or more wrong seconds. 59 were marked *no mix-up found*, and 3 of them held as many. The alarm with the reminder: 17 of 37, and 2 of 48. For the alarm, a second is clear only if both sensors gave a number in it. If it counted until the mother's sensor had been silent for a minute, the 2 of 48 would be [11 of 58](../results/counts.json).

**Other methods**, designed on the 25 design births: with the AI's waiting time and the best of 72 settings the alarm reached 26% there, boosted trees on the same inputs 42% and the network 48% ([`results/opponents.json`](../results/opponents.json)). Later, outside the plan, both were also run on the 50 test births. At the alarm's share of false flags the waiting rule found 39%, the trees 50% and the network 58%. The range of the lead over the trees goes from -2 to +18 points. The network was scored once, as planned, and nothing was changed afterwards. These later figures stand in [`results/opponents_test.json`](../results/opponents_test.json), and [the protocol](PROTOCOL.md#after-the-locked-test) tells how they came about.

**A rule that looks both ways.** The AI is offered only for finished recordings, and there a simple rule may use the whole file too. This one draws a straight line across short gaps in the mother's pulse and averages the distance between the screen and the mother over the time before and after each second. On the 25 design births, the best of its 15 settings (gaps of up to 60 seconds, 300 seconds to each side) found 38% of the wrong seconds at the alarm's share of false flags, the network 48%. At 5% false flags it was 48% and 55%. When the setting for each birth was chosen on the other 24, the rule found 34%. The range of the network's lead over the best setting goes from -15 to +40 points. This rule was not run on the 50 test births.

**A slow finger clip**, on the design births: when the mother's pulse arrives 12 seconds late, the alarm drops from 15% to 8% and the network from 48% to 36% ([`results/experiments.json`](../results/experiments.json)).

**Where the gain comes from**, on the same 25 births: while the screen was within 10 beats of the mother's pulse, comparing the two numbers was just as good (alarm 80%, AI 79%). That was 18% of the wrong seconds here (on the 50 test births it was 38%, [counted](../results/counts.json) from the recorded numbers). In another 13% her sensor gave a number and the screen was further away: alarm 0%, AI 56%. In 69% her sensor gave no number: alarm 0%, AI 39%. That includes the 17% in which the screen was within 10 beats of a straight line across a gap of up to five minutes in her pulse. The line is only an estimate. There the AI found 70%, but also flagged 18% of the correct seconds as close to it, against 3.5% of all.

</details>

### The network from Lille

The Lille team published [a network for this problem in 2022](PROTOCOL.md#the-published-network-for-reference). It had learned from these 25 births and it reads a finished recording from both ends, so a fair race needs it trained again without them. Here it found 90% of the wrong seconds. On births it had not seen, its authors measured 53% of the false signals at about 1% false flags, in 45 pieces they had picked because they were hard, and 93% in 30 routine recordings, judged by experts without an electrode. At 1% this AI finds 30% on its test births (16 to 49% when they are drawn again) and 27% on its design births. The births and the rules differ, so only a race on the same births can rank the two.

The answers of the Lille test are not public. The team [offers to score](https://github.com/utsb-fmm/FHRMA/wiki/FSDop,-FSMHR,-and-FSScalp) what others send in, and sending mine is a next step. The answers here are open: [test your own method](../benchmark/README.md).

<!-- numbers from results/test.json -->

The numbers of the 50 births are in [`results/test.json`](../results/test.json). The method was [written down before the locked births were scored](PROTOCOL.md).

## Scope

- The recordings come from one hospital and one brand of monitor, from births in which staff had also attached the electrode. Mix-ups are more common there than in most births. The files are excerpts without dates or patient numbers. Shared signal between training and test is ruled out, but not that another hour of the same birth was in training: the paper counts 635 recordings for training, and the public files hold 719 pieces after the copies are taken out.
- The alarm is simulated from the recorded numbers. It rings at once, as soon as both sensors deliver new numbers within 5 beats of each other. Makers use different rules. The births were recorded on Philips Avalon monitors, and Philips describes such a check for them: it warns when the two numbers are the same or very similar, in [newer versions](https://www.documents.philips.com/assets/Instruction%20for%20Use/20210520/99031acfd3674b57a9fcad2e00764463.pdf) at once unless a delay of 30 or 60 seconds is set, in [an older one](http://www.frankshospitalworkshop.com/equipment/documents/ecg/user_manuals/Philips%20Avalon%20FM20,30,40,40,50%20Fetal%20Monitor%20-%20User%20manual%20(2011).pdf) after about a minute. The manual does not say how close they must be, and the files do not say if it rang. Of the other makers, [one](http://www.frankshospitalworkshop.com/equipment/documents/ultrasonographs/user_manuals/Huntleigh%20Sonicaid%20FM-800%20Fetal%20Monitor%20-%20User%20manual.pdf) warns when two rates stay within 3 beats for more than three minutes, [another](http://www.frankshospitalworkshop.com/equipment/documents/ecg/user_manuals/GE%20Corometrix%20250cx%20Monitor%20-%20User%20manual.pdf) compares the timing of single beats for about a minute, and these files hold no single beats. On the design births the three-minute rule never rang.
- Right means less than 8 beats from the electrode. Seconds in between are not scored. When both hearts beat almost equally fast, nobody can say whose it was, and nearly all false flags of the alarm are such seconds ([97% on the 50 births](../results/counts.json)). Leaving them out helps the alarm, because that is where it makes its mistakes. Then, on the test births, the simulated alarm found 31% of the wrong seconds with 33 false ones. With 33 the AI finds 9%, with 170 the same 31%, and at 1% false flags 49%.
- The electrode is the judge. In rare cases an electrode picks up the mother too. The Lille team looked at its recordings and found no example.
- This is a research demo for recordings, not a medical device. No midwife or obstetrician has tested it yet: the first case review comes next, then recordings from a second hospital and the export files of common monitors. [What a doctor from another field changed](FEEDBACK.md).
- The network that reads your own file was trained on all 75 births, so the test result belongs to its five sister networks. The contractions served to match the files and brought no measurable gain as an input.
