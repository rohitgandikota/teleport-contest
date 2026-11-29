# Source findings on fixed306

The missing nearby scan is a confirmed persistent-state gap. No direct
lifelist UI reader exists in the audited C tree or280-file JS graph. A separate
closeup guard difference can affect visible Tourist experience through a real
camera. That route is source-supported but has not been played or C-recorded.

Paths below name the C tree at nethack-c/upstream and JS under baseline/js,
linked to turn-burden-candidate. Exact file/range hashes are in source-ranges.json.

| Contract | C evidence | Fixed JS evidence | Consequence and test limit |
| --- | --- | --- | --- |
| Adjacent scan after time passes | mon.c6025-6054; allmain.c436 inside context.move, after underwater/buried vision | No see_nearby_monsters symbol anywhere in280 files; allmain.js1024-1054 ends the corresponding time block without it | Seen species and total_seen_upclose remain unset until another caller. No direct message, RNG or XP award in the false-photo path. Case0 proposes persistent state proof; it does not promise a native screen win. |
| Blind entry guard | mon.c5975 uses Blind && !Blind_telepat; youprop.h154-157 defines intrinsic OR extrinsic telepathy | mon.js2722 uses Blind && !sensemon(mtmp) | Not equivalent: blind ESP plus a mindless target passes C but fails JS. Conversely detection/specific warning without telepathy can pass JS while C rejects. Case1 proposes the first direction with actual camera/ESP/blindfold. The inverse direction remains untested. |
| Starting pet closeup | dog.c270-274 sets bhitpos, clears notonhead, and calls closeup with carrying(camera) | dog.js176 leaves a bookkeeping comment | Separate dog owner omission. Seen/photo flags and counters differ. The unchanged starting-pet identity exclusion already suppresses its Tourist XP in mon.js2755-2757, so an XP gain is not inferred from this omission. All proposals use pettype:none. |
| Shape and worm handling | mon.c5978-5982,5995-6002,6038-6050 | mon.js2725-2729,2743-2750; worm.js570-580; m_at at mon.js1057-1063 | Closeup's appearance and tail selection are already present. The missing scan must keep C's appearance-first precheck and grid order, including the head-seen shortcut that can skip a tail. No cleanup of those quirks is justified. No shape/worm proposal here. |
| Persistence and UI | hack.h680-686; context.h138-141,184; save.c280/310-312; restore.c557/674-676 | save.js46-69,83-175,342-370; restore.js157-172 | C saves mvitals and context, including both bits and counters. JS's generic codec preserves those fields when they exist. No lifelist menu/counter rendering was found in either tree. The storage contract is verified by source; a real save/restore round trip remains unexecuted. |
| Photo XP, independent of seen_close | mon.c5990-6020; exper.c85-202,300-304; botl.c150-152 | mon.js2738-2762; exper.js384-474; botl.js1833-1834,2185,2230 | photographed is the one-time photo/XP guard. seen_close is not a photo prerequisite. With showexp, actual Tourist XP has a status consumer. For a qualified level3 blue jelly, experience is16, below the level1 threshold20. Case1 predicts C Xp:1/16 versus current JS Xp:1/0, not a measured result. |

The complete two chosen C owners and JS closeup were read. The allmain C
moveloop_core review is reused from sealed source26 after exact range/file
checks; the current caller boundary was reread. Source-read-reuse.json records
that reuse rather than claiming another full turn-loop audit. Prototypes are
void see_monster_closeup(struct monst *, boolean) NONNULLARG1 and void
see_nearby_monsters(void), extern.h1853-1854. JS closeup is async because its
photo branch awaits newexplevel. A future caller must preserve C ordering.

Adjacent limits are concrete and remain separate. C display.h86-93 compiles
the mon_visible version without buried checks, while JS display.js2856-2862
retains them. No buried route was established. C apply.c75 calls
transient_light_cleanup after flash and closeup; JS apply.js2265-2276 omits it,
and zap.js6100 explicitly leaves FLASHED_LIGHT cleanup to the caller. The
blind positive skips show_transient_light in both bhit paths; sighted controls
must retain any independent feedback failure. This audit does not port that
helper, buried vision, starting pets or other flash/experience omissions.

No runtime patch or native improvement is claimed. A future mon/allmain
candidate requires actual producer qualification first. The separate blind
guard may be a smaller visible fix if case1 reaches as predicted.
