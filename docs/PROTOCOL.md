# How the model is tested

Written before any locked birth was scored.

## Question

When the screen shows a heart rate, how often is it not the baby's, and who notices: today's alarm, or the model?

## Truth

The electrode on the baby's head. More than 20 beats a minute apart in three of four samples of a second: the screen was wrong. Less than 8 apart: it was right. Other seconds are not scored. Expert labels are never used for scoring.

## Births

75 births have both a belt and an electrode recording. They were split once, by birth, before the network was designed:

- 25 design births. Used to choose the network, its training and both thresholds.
- 50 locked births. Scored once, after everything below is frozen.

648 more recordings without a matching electrode only help with training. Four design recordings and two training recordings appear twice in the public set under different names. The copies are left out.

An early exploratory test with a different, simpler model looked at all pairs before the split existed. No choice was taken from it.

## Training for the locked test

Five groups of ten births. For each group a new network is trained on everything except those ten births. The recipe, including the number of steps, comes from the design births. Nothing is tuned afterwards.

## Compared methods

1. The alarm in today's monitors: baby's and mother's numbers within 5 beats. Both known sensor delays (5 s and 12 s) are tried, which helps this method.
2. The same alarm plus a reminder whenever the mother's sensor has been silent for a minute. Simple, no AI, and a serious competitor.
3. This model, with both thresholds taken from the design births.

## Numbers reported

Main result: share of wrong seconds each method flags when both flag the same share of correct seconds.

Also: wrong seconds nobody questioned, the same while the baby was under 100, correct seconds wrongly doubted, slow but correct readings wrongly doubted, mix-ups of 15 s or longer, delay, and all of it split by whether the mother's sensor was working. Ranges come from resampling births 1,000 times.

Every scoring run is written to `results/scoring_log.txt`.
