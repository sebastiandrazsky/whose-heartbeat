# Where the outside figures come from

Every figure here was measured or written by other people. It stands in the [README](../README.md), on the [site](https://sebastiandrazsky.github.io/whose-heartbeat/), on the [method page](METHOD.md), in the [film](TRANSCRIPT.md) or in the Devpost entry. Figures about my own AI come from [`results`](../results), and [`claims.json`](../claims.json) lists which sentence takes which.

How each row was checked, on 24, 26 and 27 December 2026:

- **abstract**: read in the open abstract, as PubMed or arXiv shows it.
- **full text**: read in the free full text.
- **notes**: taken from the notes of this project. The source was not opened again for this check.

## The problem

| Figure | What it counts | Where it stands | Checked |
|---|---|---|---|
| 721 of 1,313 (55%) | Recordings of women in labour with a belt monitor, Ottawa Hospital, October 2011 to March 2012. In 721 of them the mother's heart rate lay on the baby's line at least once | Results of [Paquette et al., 2014](https://doi.org/10.1016/S1701-2163%2815%2930408-4) | abstract |
| 35 | Those of the 721 with an episode that might have led to harm. In 33 the mother's heart rate hid an abnormal line of the baby, in 2 a normal one. The paper does not say that harm happened | same | abstract |
| 34 cases | Closed legal cases in Canada, 2011 to 2020: babies born at term who had brain damage from a lack of oxygen, cerebral palsy, or were stillborn. These are not all births | Methods and Results of [Oppenheimer et al., 2025](https://doi.org/10.1016/j.jogc.2025.103128) | abstract |
| 13 of the 34 | Cases in which the experts judged that the mix-up had delayed the birth | same, Results | abstract |
| 44 minutes | The average delay in these 13, as the experts estimated it (44.2, give or take 21.9) | same, Results | abstract |
| Three experts, two hours, ten minutes | They went through the last two hours of every birth in steps of ten minutes, each on their own | same, Methods | abstract |
| No sign that staff had noticed | The medical records showed no recognition of the mix-up | same, Results | abstract |
| Such harm may be preventable | The authors' conclusion: by teaching staff about the mix-up and by routinely using technologies that detect it | same, Conclusion | abstract |
| 213,798 births | Vaginal births at term in the Helsinki region, 2005 to 2023: 81,559 with the belt alone, 62,268 with the belt and the mother's pulse, 69,971 with the electrode | Results of [Tarvonen et al., 2024](https://doi.org/10.1016/j.ajog.2024.01.011) | abstract |
| Odds ratio 1.48 | Brain dysfunction in newborns (encephalopathy), belt alone against belt with her pulse, 1.08 to 2.02. For severe acidemia it was 2.03, 1.65 to 2.50. The study looked back at records and shows an association | same, Results | abstract |

## The clues, and what staff do

They stand on *Spot it yourself* and under each decided moment of a review. The British guideline is NG229 of NICE, in the version its page calls last updated on 25 March 2026.

| Statement | Where it stands | Checked |
|---|---|---|
| Between two hearts the line mostly has a gap or a jump | [Boudet et al., 2022](https://doi.org/10.3390/bios12090691), Appendix A | full text |
| If the belt has found the mother, its line runs roughly along her pulse. The two can also meet by chance | same, Appendix A and Introduction | full text |
| A mother's heart typically speeds up with a contraction, a baby's more often slows down. Accelerations with contractions suggest that the mother is being recorded | [FIGO guideline, 2015](https://doi.org/10.1016/j.ijgo.2015.06.020), 4.1.3, and Boudet et al., Appendix A | full text |
| In the second stage of labour, accelerations are most likely the mother's pulse. The review says so only where the number rose by 15 beats or more for 15 seconds or more, which is how the guideline defines an acceleration, where it ran within 10 beats of the mother's pulse at least half of the time, and where it had not been under 110 in the minute before. A baby's heart that recovers from a dip rises too | [NICE guideline NG229](https://www.nice.org.uk/guidance/ng229/chapter/Recommendations#use-of-cardiotocography-for-monitoring-during-labour), 1.4.36 | full text |
| In the second stage of labour it is easier to take the mother's heart for the baby's | same, 1.4.7 | full text |
| In doubt: listen with a Pinard stethoscope, look with ultrasound, record her pulse all the time, attach an electrode, or feel her pulse while listening. An electrode always together with her pulse, because it may pick up hers if the baby's heart has stopped | same, 1.4.6 | full text |
| In the second stage of labour: tell the two hearts apart at least every five minutes. If they may be confused, consider an electrode. If that can't be done, speed up the birth | same, 1.4.35 | full text |
| Still in doubt, or no heartbeat of the baby found: an obstetrician or senior midwife reviews it urgently | same, 1.4.8 | full text |
| Many practitioners seem not to know some of these signs | Boudet et al., Introduction | full text |

## Births and monitors

| Figure | What it counts | Where it stands | Checked |
|---|---|---|---|
| Every five minutes | How often staff should at least tell the two hearts apart in the second stage of labour | [NICE guideline NG229](https://www.nice.org.uk/guidance/ng229/chapter/Recommendations), 1.4.35 | full text, in a saved PDF of the guideline |
| 110 to 160 beats a minute | What a baby's heart rate at rest usually is during labour | same, 1.4.16 | full text, same PDF |
| The electrode can pick up the mother | If the baby's heart has stopped | same, 1.4.6 | full text, same PDF |
| The belt comes first, the electrode only after the waters have broken | How the two sensors are used | [Boudet et al., 2022](https://doi.org/10.3390/bios12090691), Introduction | full text |
| The electrode can pass on an infection | A risk, no figure | [FIGO guideline, 2015](https://doi.org/10.1016/j.ijgo.2015.06.020) | full text, in a copy on the site of the Italian society SIGO |
| What the alarms of the makers do: "the same or very similar", 30 or 60 seconds, 3 beats for more than three minutes, about a minute | Rules in the manuals of Philips, Huntleigh and GE | Linked in [the scope of the method page](METHOD.md#scope) | notes |

## The network and the recordings from Lille

All from [Boudet et al., 2022](https://doi.org/10.3390/bios12090691).

| Figure | What it counts | Where it stands | Checked |
|---|---|---|---|
| 53% | False signals of the belt that their network found, with the electrode as the judge: 45 periods of about 20 minutes | Section 4.4 and abstract (53.3%) | full text |
| About 1% false flags | Correct signals their network flagged in the same test. The text names no figure for it. It follows from 53.3% found, 62.4% of its flags right and 96.6% true signals: 1.1% | worked out from Section 4.4 and the abstract | full text and Figure 8, which gives 98.9% of the correct signal left alone |
| 16% and 61% | What two experts, an obstetrician and a midwife, found in the same 45 periods without seeing the electrode | Section 3.2 and abstract (15.7% and 60.7%) | full text |
| 93% | False signals their network found in 30 recordings from daily work, picked at random. Experts were the judges | Abstract (93.1%) | full text |
| 635 recordings, 38 of them from pregnancy | What their networks were trained on | Section 2.2 | full text |
| 5 or 12.5 seconds | How much later the mother's number arrives on Philips monitors: from the belt, or from the finger clip | Section 2.4 | full text |
| About one birth in ten has an electrode | In the hospital in Lille | Introduction: "around 10% of deliveries" | full text |
| The women agreed in writing, and the hospital's review board approved | The use of the recordings: IRB 00013355, 4 August 2016 | Section 2.1 and Institutional Review Board Statement | full text |
| The answers of its test are not public, others can send in results | So only its authors can score with it | Conclusions, and the [wiki of the data](https://github.com/utsb-fmm/FHRMA/wiki/FSDop,-FSMHR,-and-FSScalp) | full text |
| It reads a recording from both ends | Bidirectional layers, the whole signal for every instant | Sections 2.8.1 and 4.6 | full text |
| No example of an electrode that picked up the mother | In their recordings | Introduction | full text |
| Philips Avalon | The monitors of the recordings, FM20 and FM30 | Section 2.1 | full text |

## Other networks

| Statement | Where it stands | Checked |
|---|---|---|
| CleanCTG also looks for the mother's heart rate, among other errors, and learned from errors that were added to clean recordings | [Wong et al., 2025](https://arxiv.org/abs/2508.10928), abstract | abstract |
| A network from Niigata tells the baby's heart from the mother's vessels in the raw ultrasound signal. A midwife had labelled the pieces by ear, and 425 recordings were made. My AI reads only the numbers a monitor stores | [Hirono et al., 2024](https://doi.org/10.3390/bioengineering11070658), Sections 2.1 to 2.3 | full text |

## People and an AI's answer

| Statement | Where it stands | Checked |
|---|---|---|
| Radiologists of every experience level did far worse when a supposed AI suggested the wrong answer. 27 of them read mammograms | [Dratsch et al., 2023](https://doi.org/10.1148/radiol.222176), Results | abstract |
| Those who wrote down their own answer first agreed less often with the AI, 89% against 91% overall. 19 veterinary radiologists read X-rays of animals. The effect was small, and seeing the AI at once gave slightly better readings overall | [Fogliato et al., 2022](https://arxiv.org/abs/2205.09696) | full text |
