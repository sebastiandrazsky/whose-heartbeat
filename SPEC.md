# What this software must do

These rules hold for the code, the page and every text about them. If code and rule disagree, one of the two is a mistake and has to be corrected. The words are explained in the [glossary](docs/GLOSSARY.md), the reasons stand in [docs/decisions](docs/decisions).

## What it says

1. For every second it gives one of four answers: *likely not the baby*, *can't tell*, *no mix-up found*, *no reading*. While the mother's sensor has been silent for more than 60 seconds, *likely* becomes *possibly*.
2. It never says that the baby is fine, and it never shows a corrected heart rate. The number on the screen is always the monitor's own.
3. When the screen shows less than 110, it never answers "not the baby", in words, marks, lists, tables or print. When in doubt, it asks whose number it is, and after a decision in the review it says why it only asks. In the chart, the list, the table and the print the number beside the answer decides: a low number never stands beside an answer about another, normal one. While a recording plays, a low number without an answer of its own gets the question.
4. When the mother's sensor has given no number for more than 60 seconds, it confirms nothing: no second counts as *no mix-up found*.
5. The person decides first. The alarm, the AI and the electrode answer after that. If the decision is changed then, the record keeps the first one beside it, also when no electrode could check it. What nobody has decided is printed and saved without the answers of the AI and the electrode. If the first page, its replay or the finished record has already shown the answers to a moment, the page says so instead of *decide first*, and the record, the print and the saved table mark that decision with *answer seen before* and do not count it as agreeing with the electrode.
6. It describes recordings. It gives no instructions for the bedside and never claims to have been used during a birth.

## What it may know

7. An answer uses nothing recorded later than 18 seconds after the second it is about.
8. The electrode on the baby's head is the judge and never an input. In a review it is shown only after the person has decided. A moment the AI left out is the one exception: only the electrode can find it, so its number stands beside the question. On the page *The match* a visitor lays the electrode's file over a birth, so there it is shown without a decision, and a later decision about these minutes is marked with *answer seen before*. On the first page the AI answers after the decision too, and a moment before the electrode, so that everybody sees what it said without it.
9. It reads the belt, the mother's pulse and the contractions, four samples a second. An own table in which a cell is cut in two is refused with the line where it happens. If the table has a column with the time of each row, missing rows are refused as well. Without that column nobody can notice them, and the page says so. If another column then rises evenly from row to row by something other than a quarter of a second, the page asks the person to check the length. Three seconds without any change in the belt or the electrode count as no signal. A steady pulse of the mother does not.
10. A birth in the demo is only read by a network that was trained without it. A visitor's own file is read by the network trained on all births.
11. It runs completely in the browser. Nothing is sent to another server, and an opened recording never leaves the computer. A review stays in the tab.

## How it counts

12. A second is wrong when screen and electrode are more than 20 beats a minute apart in at least three of its four samples, and right when they are less than 8 apart. Seconds in between are not scored. On the first page and in the record the electrode's last number counts for up to three more seconds; in the test it does not.
13. The alarm it is compared with is simulated: it rings at once, in every second in which both sensors give numbers within 5 beats of each other in at least three of four samples. Every text that names it says that it is simulated.
14. As a rule a moment on the list needs 15 flagged seconds in one piece. There is one exception, so that no box marked *look again* is without a moment: if a five-minute box has 15 flagged seconds or more, but only in shorter pieces, its longest piece is listed. Pauses of up to 10 seconds do not end it, and after 120 seconds a new one begins. No second is asked about twice, so one answer never decides two moments. Where a birth is chosen, the page says how many such moments were real on the test births, in all of them and in those with few wrong numbers.
15. The record has boxes of 300 seconds. *Look again*: at least 15 flagged seconds while the mother's sensor was working. *No mix-up found*: fewer than that, and at least 60 seconds without a doubt. Otherwise *can't tell*. The marks never contradict the list: a box into which a listed moment reaches is marked *look again*, and never *no mix-up found* if that moment is only a possible one, without the mother's sensor. A last piece of less than a minute joins the box before it. Every second of the recording is counted in its box. The numbers beside a decision are those of one fixed second, the one the review opens that moment with, wherever the visitor looked before deciding.

## What may be claimed

16. The plan allows one scoring on the 50 locked births, and my AI was scored there once. The settings, 0.416 for a flag and 0.036 for a doubt, were chosen on the 25 design births and stay as they are. On 24 December two other methods were run on the locked births too, outside the plan ([what was run](docs/PROTOCOL.md#after-the-locked-test)). On 26 December that run was repeated and stored, and the parts of the one result were counted with the frozen networks. The figures of the two methods are marked wherever they stand, and nothing about my AI was changed because of any of this.
17. Every number in a text comes from a stored result or a named source. The exceptions are named where they stand: the stored figures of the first networks and of the network from Lille are records of runs that were not kept. The measured error rates stand next to the claims. A birth or a moment that was picked by hand is named as picked, where the page itself leads to it.

Each rule has a test in `web/test`, `web/e2e`, `pipeline/tests` or `scripts/verify.mjs`, or is checked by reading.
