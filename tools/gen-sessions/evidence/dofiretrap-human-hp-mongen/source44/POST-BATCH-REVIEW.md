# Interpretation of the preserved failed family

No human HP-floor crossing was established. The original summary remains38/189, with1/5 valid producers. Its field named reached counts a mixed assertion: positive cases require a parsed crossing; negative/noncrossing cases require zero parsed crossings. It is not a fire-dispatch counter. Cases2,3,4 pass this assertion, but cases2 and3 fail their prerequisites. The immutable report is not changed; review/interpretation.json states the distinction separately.

| Case | Passed checks | Initial human HP/max, level | Failed or valid producer | Verified human crossings |
|---|---:|---|---|---:|
|0 human-floor-attempt|6/69|41/41,5|Shield absent; healing absent; floor object precedes trap|0|
|1 drain-shield-floor-attempt|5/69|41/41,5|Same, plus Drain_resistance=false|0|
|2 human-highmax-one-fire|8/12|41/41,5|Shield absent; floor object precedes trap|0|
|3 human-level-one-control|7/27|12/12,1|Shield absent; healing absent; floor object precedes trap|0|
|4 healthy-minotaur-trigger|12/12|Human12/12,1; monster79/79|Valid retained monster-form fire|Not a human-arm test|

All four human first-event snapshots have a fire trap and room square at58,6, worn Fumbling gloves, a null shield slot and one floor object. Cases0,1,2 successfully consumed four gain-level potions before acquiring the gloves. Those gains do not validate the later fire producer. Planned healing checks fail because the expected inventory potions are absent. The long sequences subsequently drift into unintended commands and positions. Their later maxima39 and incidental HP changes are preserved without attribution to the intended fire windows.

The full C and JS acquisition helper was missed in the initial producer review. Post-batch reading of C invent.c1208-1306 and fixed JS invent.js2728-2817 establishes the cause: makewish passes ordinary objects to hold_another_object, and its Fumbling arm drops them. The source agrees in both languages. The recipe equips gloves before wishing the shield and later potions. The observer records missing worn slots, property values and floor counts; it does not record floor-object identities. Their identity is a source-and-input-order inference, not a saved direct observation.

C sit.c400-565 and JS sit.js459-625 check floor objects before traps. Each first intended sit consequently takes the object branch. Across all47 planned human windows, the damage check fails before finding even its first d(2,4), so no second human d(2,4), shrink bound/value or crossing was parsed. All47 prerequisite fire checks fail. This does not establish that no incidental fire happened outside the planned windows. The minotaur's empty-floor fire check succeeds, monster HP/max changes from79/79 to69/75, and human HP/max/level remain unchanged. The human damage parser intentionally does not run for that form.

All five fresh observed outputs equal plain and deferred outputs on screens, cursors, random calls, call slices and frames. The ten equality assertions pass. The20 negative hashes describe the executed inputs, not20 valid negative proofs. Cases1,2,3 failed their producers; case4's five hashes match the retained minotaur exactly. The observed batch has4,202 boundaries,14,732 random calls and2 frames. These are JS counts, not original-C evidence.

## Required crossing evidence

A witness must establish human form, positive current HP, levelL>1, maximumH>=L, actual resistance and a valid floor-fire dispatch. Retain the attributable original2d4, second human2d4=D and following rn2(min(H,D+1))=r at the correct call indices. H-r<L is the crossing test. H-r is a source-grounded calculation from observed pre-state and draws, not an observed transient assignment. The pre-state must satisfy H>L and L+1<=H<=L+7. A final restored maximum alone cannot prove crossing. Post-state attribution must account for losexp, subsequent fire damage, possible death refusal and savelife. Ambiguous call windows or missing producer conditions invalidate the witness.

None of those human draw sequences exists in this batch. All sampled level5 maxima are39 or41, outside6..12. Level1 is source-excluded from crossing when its maximum is valid. No C recording or implementation should be based on the failed human cases.

## Source coverage and limits

The pre-batch97-range review and51 file pins remain fixed. Eight range endpoints were too short in their metadata despite broader reads including the tails; review/range-clarifications.json pins corrected endpoints separately. review/post-batch-source-pins.json labels newly completed acquisition-helper reads and trap macros as post-batch. Neither addendum changes inputs or assertions.

The human owner still has source-confirmed missing old-maximum preservation, setuhpmax/min, conditional losexp(NULL) and final-clamp botl assignment. minuhpmax itself matches. Ordinary causality is unproved. Initial maximum already below the floor, fatal recovery, artifact defenses and independent botl visibility remain open. Underwater and chest-floor belong to other audits. Complete reading does not imply whole-owner parity.
