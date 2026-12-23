# 3. A small network with a long memory

Three ways to answer "is this the baby?" were compared on the 25 design births, all at the alarm's own 3.5% false flags.

| | Wrong seconds noticed | Needs |
|---|---|---|
| Simplest: compare the two numbers, like the simulated alarm | 15% | the mother's sensor |
| A network whose layers see 22 seconds | 31% | training |
| The same network, layers see 11 minutes | 48% | training |

The two networks are the same size and were trained the same way. Only the distance between the seconds each layer looks at differs. Both also get averages of the last 20 seconds, one minute and five minutes as inputs. A mix-up is often invisible in the seconds after it. What can give it away happened minutes before, for example a jump of the curve. Why the network doubts one single second cannot be read off it.

The long memory wins, at a price: at 5% false flags it takes 15% of the slow but correct seconds for the mother, the short one 11%. That is why the words on the screen do not depend on the network when the number is slow (see note 2).

Other options that were left out:

- A large language model. The input is a few numbers a second, and hospital data should not leave the building.
- Reading the recording from both ends, like the published network. A review could use that, and it may notice more. But then its test would say nothing about how quickly a mix-up can be noticed. This one looks only 18 seconds ahead. A second network for finished recordings is a next step.
- Averaging three networks. Tried, no gain (47%).

Numbers: `results/dev.json` and `results/dev_short_memory.json`.
