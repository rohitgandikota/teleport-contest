# Weapon skill slots and level changes

Verified source omission, with ordinary reach and native output still untested.
The fixed graph is camera-light-cleanup-candidate, runtime280 c3a2e7b3729c50c023a2cb9f22dd76a71fc433ac34117047ee870e45b99824b5.
The parent's3635-owner census is a heuristic lead only. This review independently
read the complete owners below and searched all fixed JS callers.

| Contract | C | Fixed JS | Finding |
| --- | --- | --- | --- |
| Adjust abilities, then slots | attrib.c1006-1075 | attrib.js523-568 | The entire final oldlevel>0 block is absent. Gains add the positive delta; losses, including a zero delta, call lose_weapon_skill. |
| Add slots | weapon.c1437-1450 | weapon.js1314-1325 | Existing JS helper counts normally advanceable skills before and after adding slots, then awaits the confidence message if that count increases. Only crowning calls it. |
| Lose slots | weapon.c1453-1474 | No JS definition or caller | Consume unused slots first. Otherwise decrement skills_advanced, read the last skill_record entry, drop its skill one level, then refund slots_required at that lower level minus one. No RNG, practice loss, message or array compaction. |
| Gain one level | exper.c307-376 | exper.js314-372 | HP and Pw increases precede ulevel increment and welcome feedback. Both callers await/reach adjabil after that feedback and before rank bookkeeping. |
| Lose one level | exper.c207-292 | exper.js193-272 | The #levelchange drainer bypasses drain resistance. Decrement level, call adjabil, then adjust HP/Pw/XP. |
| Human-form polymorph | polyself.c336-466 | polyself.js642-752 | newman calls adjabil once with the full level delta before random XP, attribute and HP/Pw reconstruction. This includes the equal-level case. Not in the ordinary proposal. |
| Wizard level command | wizcmds.c446-491 | wizcmds.js340-390 | Loops through pluslvl/losexp; same-level request does not call adjabil. Returns ECMD_OK, not ECMD_TIME. |
| Initialization | u_init.c946-1000,1400-1416 | allmain.js444-447, u_init.js717-738 | adjabil(0,1) must not award a slot. Two slots are specifically the pauper compensation in pauper_reinit, not a universal new-game grant. |
| Advancement and cost | weapon.c1132-1212 | weapon.js633-656,1349-1364 | Ordinary weapon and two-weapon cost is the current skill level; other skills use (level+1)/2 with integer division. Debit before incrementing the skill and appending history. |
| Enhancement menu | weapon.c1229-1407 | weapon.js1375-1502 | Wizard speedy mode bypasses both practice and available-slot checks, but skill_advance still charges slots. The slot count is displayed only with wizard&&!speedy. |

The loss helper is not drain_weapon_skill. The latter chooses random history
entries, shifts them, refunds the entire cost, can reduce practice randomly and
announces lost training. It is already implemented and must not substitute for
the missing deterministic level-loss owner.

The persistent storage contract is u.weapon_slots, u.skills_advanced,
u.skill_record and u.weapon_skills (include/you.h499-502, skills.h). Only the
first skills_advanced history entries are active. C loss leaves the old trailing
entry intact; a port must not pop or splice it. Existing JS skill_advance and
drain_weapon_skill already use this representation. Missing initial JS fields
are handled by existing readers as zero; raw field presence must be recorded,
not silently repaired. save.c287 writes u; JS gamestate_encode walks u and
restore.js195 restores it. This is a direct storage boundary review, not a
complete save subsystem audit or an ordinary save/restore result.

All existing direct adjabil callers are accounted for: initialization, pluslvl,
losexp and newman. C add_weapon_skill also has the independent crowning caller;
JS crowning already awaits its existing helper. The complete direct slot/history
mutation census is retained in caller-census.json. Practice producers were
located, but combat, riding, kicking, web-cutting and spell training are not
claimed newly audited or reached. The optional refund proposal uses the real
wizard enhancement command, explicitly without natural practice.

The minimal future runtime scope is attrib.js plus weapon.js: call the existing
awaitable add helper after the ability loops, add the complete deterministic
lose owner beside it, and call it for non-gains when oldlevel>0. The existing
weapon module imports ACURR from attrib; the new reverse dependency would use
ESM live bindings at call time. No top-level helper invocation is needed. This
is a scope description, not an approved or written runtime patch. In particular,
do not clamp negative wizard balances or clear the history tail to make a test
pass. C's nonzero-slot condition is literal.

Separate adjabil differences remain open: C grants FROMOUTSIDE with level-one
abilities; JS does not. C gain feedback checks INTRINSIC bits excluding the new
source, while JS tests any previous value. C loss feedback requires no remaining
INTRINSIC source; JS can announce loss even when another source remains. JS also
has oldlevel/newlevel message gates absent in C. postadjabil's warning and
see-invisible redraw is present. The chosen human Tourist stays below its first
level10 ability, so these differences must not be folded into the slot scope.

Other explicit limits: natural practice and confidence-message suspension,
natural experience gain, monster drain resistance/death, multi-level newman,
level30 gain, no-unused/no-history exhaustion, mixed-skill LIFO order, spell
advancement/book discovery, amnesia, crowning and save/restore are not ordinary
coverage. No native impact has been measured for these proposed inputs.

Two existing immediate-helper omissions are explicit: C give_may_advance_msg
also calls handle_tip(TIP_ENHANCE), while JS only emits the confidence message;
C enhance_weapon_skill marks the enhancement tip known, while JS does not.
C skill_advance calls skill_based_spellbook_id for spell schools, and JS leaves
that call absent. The proposal disables tips, has zero practice throughout and
advances dagger only. It does not certify those helper branches as complete.

Pre-seal producer review confirmed two proposal corrections. optlist.h278 marks
debug_mongen set_wiznofuz; options.c5211 and fixed options.js336 reject it at
startup regardless of negation. Removing !debug_mongen does not assert that
random generation is disabled. The no-turn and unchanged-monster predicates
must establish the actual absence of interference. C tty more/update_topl
(topl.c205-303) and JS counterparts suppress later painted messages after ESC.
The first level-up pair fits the line; later welcomes are not reliable terminal
predicates. Final actual levels remain mandatory. Original and revised data
are preserved in proposal-correction.json and the *-initial files. No source
or gameplay result is claimed for either version.
