# Where the outside figures come from

Every figure here was measured or written by other people. It stands in the [README](../README.md), on the [method page](METHOD.md), in the [film](TRANSCRIPT.md) or in the Devpost entry. Figures about my own AI come from [`results`](../results), and [`claims.json`](../claims.json) lists which sentence takes which.

How each row was checked, on 24 and 26 December 2026:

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

## A newer network

| Statement | Where it stands | Checked |
|---|---|---|
| CleanCTG also looks for the mother's heart rate, among other errors, and learned from errors that were added to clean recordings | [Wong et al., 2025](https://arxiv.org/abs/2508.10928), abstract | abstract |

## People and an AI's answer

| Statement | Where it stands | Checked |
|---|---|---|
| Radiologists of every experience level did far worse when a supposed AI suggested the wrong answer. 27 of them read mammograms | [Dratsch et al., 2023](https://doi.org/10.1148/radiol.222176), Results | abstract |
| Those who wrote down their own answer first agreed less often with the AI, 89% against 91% overall. 19 veterinary radiologists read X-rays of animals. The effect was small, and seeing the AI at once gave slightly better readings overall | [Fogliato et al., 2022](https://arxiv.org/abs/2205.09696) | full text |
