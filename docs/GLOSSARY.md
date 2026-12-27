# Words

| Word | Meaning here |
|---|---|
| Screen, monitor | The number a birth monitor shows as the baby's heart rate. It comes from the belt. Professionals call the monitor a cardiotocograph, and its recording a CTG (cardiotocogram). |
| Belt | The sensor on the mother's belly that listens for the baby's heart through her skin. Professionals call it the external ultrasound transducer. |
| Mother's pulse, her sensor | The pulse from the mother's own sensor, in the same recording. |
| Electrode | The sensor on the baby's head. It is attached during some births. The judge of every comparison, never an input. Professionals call it the fetal scalp electrode. |
| Contractions | The third curve of the monitor, from a second sensor on the belly. Professionals call the sensor a tocodynamometer. |
| Second stage of labour | From the full opening of the cervix up to the baby's birth. The data set notes its beginning for 8 of the 11 births of the demo. The AI is not told. |
| Mix-up | The screen follows the mother's heart and calls it the baby's. The electrode shows that a number is wrong, not why, so the texts say "most likely the mother". Professionals call it maternal heart rate artefact, or signal ambiguity. |
| Wrong, right | A second in which screen and electrode are more than 20 beats apart, or less than 8. |
| The AI, my AI | The small neural network of this project. The protocol calls it the model. |
| Flagged | A second the AI marks, because its probability is above 0.416. |
| Doubt | A second above 0.036. The answer is then at most *can't tell*. Charts and practice births call it *unsure*. |
| Clue | Something a person can see in the monitor's curves, like a line that breaks off and comes back elsewhere. A reason to check, not a proof, and not a reason the AI gave. |
| Practice births | The births on *Spot it yourself*, chosen by hand after the test. No result comes from them. |
| Found, caught | A wrong second is found, or caught, when it is flagged, also under a low number. A wrong stretch is caught when five seconds in a row are flagged in the finished recording. The protocol says *noticed* for *found*. |
| Alarm | A simulated stand-in for the check in today's monitors: it rings while belt and mother's pulse are within 5 beats. |
| Reminder | An addition to the simulated alarm: it also comes up when her sensor has been silent for a minute. |
| Moment | A stretch on the review list, up to 120 seconds long and as a rule with at least 15 flagged seconds. |
| Box | Five minutes in the record of a birth, with one mark: *look again*, *can't tell* or *no mix-up found*. The method page, the protocol and the code call it a block. |
| Design births | 25 births used to build the network and to choose its settings. |
| Few wrong numbers | A birth in which the screen was wrong in under 5% of the seconds the electrode could check. It is not an ordinary birth: every baby in these recordings had an electrode. |
| Test births, locked births | 50 births kept apart until the recipe was frozen. The AI was scored on them once. |
| Replay | A recording that is played again. Nothing in this project has run during a birth. |
