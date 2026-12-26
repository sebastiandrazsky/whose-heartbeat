# 7. One test, and numbers only from stored results

50 births were locked away before the network was built. When the recipe was frozen they were scored once, and `results/scoring_log.txt` holds one entry for that. What was looked at afterwards stands in the [protocol](../PROTOCOL.md#log).

- The settings come from the 25 design births. They are not changed because of the locked ones, also not when a different setting would look better there.
- The one exception was written down before: to compare at the same share of false flags, the AI's threshold for that comparison is set on the test births.
- A sentence with a number is filled from `results/`, by the page itself or by `claims.json` and `scripts/verify.mjs`. A number that no stored result or named source supports does not go into a text.

**The exceptions** (added on 24 December). Two other methods, a waiting rule and boosted trees, were later run on the locked births, outside the plan ([what was run](../PROTOCOL.md#after-the-locked-test)). Their figures, 39% and 50%, were noted by hand at first. On 26 December the run was repeated with the same settings and gave the same figures, now stored in `results/opponents_test.json`. They stay in the texts, marked as a later run, because they make the comparison harder for my AI. The same day the parts of the one result were counted on the test births (`results/ordinary_test.json`), with the frozen networks and nothing changed. The stored figures of the first networks and of the network from Lille are records of runs that were not kept. Rules 16 and 17 of the [specification](../../SPEC.md) name these exceptions.

The [engineering log](../CORRECTIONS.md) lists what testing found and what changed.
