# Command context ownership

Contract: `phase2/state/FIELDS.md` 12.1. Reference:
`f08b2abe387955a52602b0e2e9495f402bd9b703`.
Implementation: `js/livesnap_context.js`. Checks:
`node tools/phase2-context-test.mjs`.

The component stages detached native fields after dungeon and entity allocation.
Installation merges `context` and `iflags`; replacing either wholesale would
discard fields owned by identity, options or other components. The tests use
actual object, monster, map-cell and command-table identities.

| Portable facts | Native owner and source | Verification |
| --- | --- | --- |
| Wizard count, run mode, pet history, current fruit, force counter, escape introducer, warning threshold, scheduled checks, stethoscope sequence, flags, tips and jingle | `context_info`, `include/context.h` | Both complete external records, all five run modes, nonneutral values and native mutations |
| Digging | `context.digging`, `dig.c` | Absolute move, independent flags and effort; invalid-level sentinels become null |
| Picking and forcing | `xlock`, `lock.c` | 40 method/target/elapsed combinations; legacy target input; actual resumed picking changes the original box and door |
| Tin, book and meal | `context.tin`, `spbook`, `victual`, `eat.c`, `spell.c` | Shared live references, signed delays and nutrition code; stored IDs do not override pointers |
| Takeoff and engraving | `context.takeoff`, `engraving`, `do_wear.c`, `engrave.c` | Raw masks; UTF-8 byte text; interrupted finger engraving continues, completed engraving keeps its stylus cleared |
| Warning selection and polearm target | `context.warntype`, `polearm`, `polyself.c`, `apply.c` | Registered trait masks, native species-table pointer and authoritative monster reference |
| Split history, tribute, novel and prizes | `context.objsplit`, `tribute`, `novel`, `achieveo` | Historical IDs survive entity absence; ordered passage prefix; null prize has null type; C's `castle_prize_old` spelling retained |
| Life lists | `context.lifelist` | Exact integer conversion and independent aggregate counts |
| Repeat input | `command_queue[CQ_REPEAT]`, `cmd.c` | All five node kinds; real queue producers; actual repeat-command play across reinstalls |
| Boulder, combat, health, shop and unsafe-command warning memory | `bldrpush_oid`, `bldrpushtime`, `far_noise`, `noisetime`, `wailmsg`, `followmsg`, `pickmovetime`, `did_nothing_flag`, `already_found_flag`; `hack.c`, `mhitm.c`, `shk.c`, `do.c` | Independent historical identities, counters and absolute moves |
| Impact, corpse path and deferred meal hunger | `bhitpos`, `disintegested`, `saved_hs/save_hs`; `mhitm.c`, `mon.c`, `eat.c` | Native meal warning after restoration; explicit continuous versus C-load behavior |
| Travel cursor, decor, burden and inventory cursor | `iflags.travelcc`, `iflags.defer_decor`, `oldcap`, `lastinvnr` | Null travel sentinel, independent cursor and nonneutral values |
| Random-monster alignment cache | `_align_shift_cache`, `makemon.c:align_shift` | Shares the actual departed special-level object during the same move; stale caches emit the neutral pair |
| Free objects held by interrupted operations | Box, tin, book, meal and stylus pointers | Included in global entity indexing, deduplicated; hands sentinel excluded |

`context.ident` belongs exclusively to `IdentityState.nextEntity`. The capture
map is rebuilt from native ownership and does not retain the input document.
Capture and projection draw no RNG, print nothing and run no occupation.

The caller must establish a top-level command boundary. Active occupations,
repeat execution and nonempty canned queues reject. Prompt owners, command
callbacks and pending transition call stacks are outside this record. A native
pending extension transfer also rejects explicitly: the API allows it at input
after a free command, but the supplied closed context schema has no registered
field for its optional landing or deferred message. No private wire key is
invented. Full state installation must resolve this contract gap.

Continuous restore retains repeat input, impact, corpse-path and saved hunger
memory. C-load clears exactly those specified facts. `heroMovesThisCycle` emits
the required true value. Native integers must be exactly representable; native
text must be valid UTF-8; command keys must fit one byte and jingles five bytes.

Ten groups pass locally and under restricted Node 25. Both complete supplied
contexts match. Five ordinary reinstalls preserve all 18 following observations
and all three RNG contexts. The constructed operation checks are source checks,
not newly recorded C witnesses. Receipt:
`p2ref/js-checks/context-current-result.json`.
