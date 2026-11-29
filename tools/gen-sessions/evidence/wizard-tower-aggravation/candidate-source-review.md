# Wizard tower boundary caller review

Verified against fixed Wizard d2a94 and the pinned upstream source. Read the
complete C tactics369-470 and aggravate494-513, the corresponding complete JS
functions, and the false local stub. C has_aggravatables473-490 was read to
bound the adjacent scope; its separate mcastu consumer is not changed here.

C tactics passes its saved monster coordinates and &u.uz to In_W_tower before
choosing the tower healing relocation path. JS passes the same coordinates to
an always-false local function. C aggravate first classifies the hero, skips
dead monsters, then skips every monster on the opposite side. Only eligible
monsters lose STRAT_WAITFORU/STRAT_APPEARMSG and sleeping, followed by the
existing frozen-monster1-in5 release. JS has the same sequence but both side
classifications call the false stub. No helper return is guessed.

Read complete C On_W_tower_level and In_W_tower1914-1938, the extern.h903-904
declarations, dungeon.h level checks and inclusive bounded-area macro. Read
complete JS On_W_tower_level/In_W_tower1973-1996, Lassigned/Lcheck/Is_wiz* in
const.js3159-3165 and within_bounded_area in mkmaze.js160-162. The canonical
reader tests the supplied level against wiz1/wiz2/wiz3 and uses game.dndest's
inclusive rectangle. Its missing-rectangle diagnostic remains a separate
existing limit. Actual ordinary observations prove a nonzero rectangle, so
that limit is not exercised. The old wizard comment claiming the region is
absent is stale. Existing builds_up already imports dungeon.js in this owner.

Read complete C peffect_invisibility812-839 and JS1566-1595. The cursed arm
prints the presence message then calls aggravate; uncursed does not. Timeout,
message, permanent-invisibility handling and owner timing remain unchanged.
Read wizard1.lua teleport exclusion and asleep Wizard producer35-59. The
maintained real tower arrival, wish and quaff route is already source-locked.
The current observations prove tower level[1,16], nonzero rectangle, hero
outside, Wizard258/species285 inside at[41,10], the selected cursed/uncursed
invisibility potion and actual effect. The ordinary dungeon control uses a
real sleeping peaceful kitten and cursed potion. No helper or state injection.

Read C dochug's waitmask/sleep/tactics caller693-790 and JS1335-1435, plus
complete C disturb326-359 and JS disturb2519-2551. Waiting is checked before
sleep disturbance and tactics. This does not establish lasting sleep: the
saved uncursed follow-up ends with sleeping=false while its strategy remains
-1610612736, unlike the cursed baseline's strategy0. The exact separate wake
producer is not instrumented or claimed. Both original follow-up sleep
failures stay preserved; they are not new C predicates or acceptance rules.

Original native3/3 is compatible with a latent state defect: those inputs end
before the difference affects output. The separately locked five-key suffix
contains one wait, two spaces and two Escapes. Its original C baseline is2/3,
with positive0 first diverging at step118, C rn2(3)=1 versus JS rn2(5)=3.
Both negative complete native reports are exact. This is source-grounded
ordinary reach of the boundary guard, not a constructed coordinate test.

Candidate scope is one existing import line, three calls with the explicit
current-level third argument and deletion of the orphan false stub/comment.
No tactics logic, monmove, mcastu, sleep producer or canonical helper changes.
The three calls receive the C argument shape even though this family directly
establishes only the aggravation guard. Inside-hero aggravation, frozen targets,
and the tactics healing arm have no new ordinary coverage claim.
