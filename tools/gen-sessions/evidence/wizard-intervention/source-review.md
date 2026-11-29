# Verified omission and owner evidence

## Countdown and call order

Complete C `allmain.c:176-564 moveloop_core` and fixed JS `allmain.js:732-1203 moveloop_core/moveloop_core_turn` were read. C advances the demigod clock inside the real-turn loop, after timeouts, regeneration, searching, sounds, hunger, spells, exercise, vault, Amulet handling and engraving wear. The block precedes water/air/fumarole updates and completion of immobility through `unmul`. A key, a prompt response, or an extra fast-hero action is not necessarily a real turn.

At C 362-368, `udemigod && !uinvulnerable` gates the block. A nonzero unsigned count decrements; zero then calls `intervene`, followed by `rn1(200,50)` to reset to 50..249. An eligible turn starting with zero also intervenes. A protected turn neither decrements nor intervenes nor resets. The fixed JS moves directly from engraving wear to the water/air branch and has no equivalent block. Existing `rn1` is already imported.

## Complete missing owner and direct callees

Complete C `wizard.c:784-811 intervene` draws `rnd(4)` on Astral or `rn2(6)` elsewhere. Cases 0/1 print `You feel vaguely nervous.`; case 2 prints the black/hallucinatory glow only when not blind, then calls `rndcurse`; case 3 aggravates; case 4 calls `nasty(NULL)`; case 5 resurrects. Astral excludes cases 0 and 5. Blindness does not suppress the curse. No return value is used. JS has no function or caller; its old file header mentioning this omission is not the evidence by itself.

Complete paired owners were read: aggravate (C 494-511, JS 443-458), pick_nasty (C 537-581, JS 651-685), nasty (C 590-711, JS 691-797), resurrect (C 714-780, JS 465-525), rndcurse (C sit 568-638, JS 628-699), and hcolor (C do_name 1460-1466, JS 927-931). Source-ranges.json pins the exact bytes. JS message-producing callees are async. An eventual port must await them and the message before the reset draw so pending input and RNG order stay C-owned. No source export or substitute helper is needed for observation.

These existing helpers are not globally closed. `In_W_tower_w` returns false in fixed JS, unlike C's tower footprint test. JS pick_nasty retries on Rogue unconditionally instead of only for a non-uppercase first choice. These are explicit separate limits, not repaired or masked here. Initial ordinary routes stay on an ordinary non-Rogue, non-Tower, non-Astral dungeon level. No claim covers those unexercised branches or every transitive monster-creation owner.

## Real Wizard producer and removal path

Complete `wizdeadorgone` (C wizard 814-822, JS 551-557) decrements the Wizard count and, only on the first removal, sets `udemigod` and `udg_cnt = rn1(250,50)`, initially 50..299. A later removal does not restart this clock. The complete C caller census has one actual call in `mon.c:m_detach`; JS matches. The invocation ritual also writes the demigod fields in spell.c/spell.js; that selected producer branch is catalogued, not part of the proposed family.

The proposed keyboard path is Ctrl-G, `Wizard of Yendor`, confirm the force-unique prompt, then read a previously acquired blessed scroll of genocide and answer `*`. Complete C/JS creation parse/creation/input owners and `wiz_genesis` were read. The latter temporarily clears `debug_mongen`, calls creation and restores the flag. The actual Wizard branch in makemon sets `iswiz` and increments `no_of_wizards`; only that branch is claimed newly read in the large makemon owner, with maintained creation evidence supplying ordinary reach. Ctrl-G returns ECMD_OK.

Complete seffect_genocide and do_class_genocide select the blessed class prompt. In wizard mode, the `*` branch removes every live level monster with mongone, prints the eliminated count and returns without setting species genocide flags. Complete mongone and m_detach were read on both sides. mongone uses `m_detach(..., FALSE)`; m_detach deliberately calls wizdeadorgone even for removal alive. Complete mon_leaving_level was also read. Thus this route is a genuine ordinary removal producer, not a combat-death assertion or a teleport/migration assertion.

Maintained C `wizard-migration` and `monster-covetous` prove forced actual Wizard creation and later migration. The latter's wand hit explicitly reports resistance, not a kill. Maintained C `dofiretrap-underwater` proves the blessed scroll class prompt and `*` elimination route. These are separate proven ingredients. Their new joined Wizard-removal sequence has not run. The passive setup must establish actual iswiz, Wizard count, removal from the level, demigod state and count, rather than treating messages or species labels alone as sufficient.

The initial draw is 50..299 at the assignment. A later input boundary can already include the scroll's elapsed real turn. Do not assert the assignment range indiscriminately at every snapshot. Count predictions must account for eligible elapsed turns and the precise capture boundary.

## Protected-prayer negative

Complete can_pray, dopray and prayer_done owners, and nomul/unmul owners, were read on both sides. The real debug prayer question can force successful non-Hell prayer for a normal hero. `nomul(-3)` establishes three immobile turns; the protected branch then sets `u.uinvulnerable`. The final countdown opportunity precedes unmul/prayer_done clearing that flag. The proposed control compares a matched count across the protected real-turn window and checks the exact prayer producer and elapsed turns.

Timed `HInvulnerable` from the intrinsic menu is a different field and cannot establish the timer-freeze branch. Maintained prayer-confirmation C records show the force-success prompt, shimmering light and prayer finish. The existing passive snapshot callback runs at input boundaries. All three automatic prayer turns may occur between callbacks, and a More prompt can expose an intermediate boundary. If the true flag is not sampled, report the source bridge and before/after count evidence honestly, without adding hooks or claiming an unseen state sample.

## Immediate callers, declarations and observation limits

C extern.h declares intervene/wizdeadorgone; you.h distinguishes the demigod event, prayer flag and unsigned counter. Caller-census.json records all matching implementation and call sites. The fixed JS producer, m_detach caller, invocation producer and secondary readers already exist. Demigod status also changes random monster frequency before any intervention repair, so broad before/after RNG equality cannot substitute for a matched negative.

The existing jsmain capture hook and input boundary owner were read. A later observer will only read live fields and serialize observations. It must not call intervening helpers, advance RNG, select an expected outcome, or set counters. Existing helper results are not guessed. The candidate, native behavior and joined producer remain untested in this packet.
