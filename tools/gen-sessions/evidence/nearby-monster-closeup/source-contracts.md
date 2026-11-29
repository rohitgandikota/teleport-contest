# Exact guard and caller ordering

see_monster_closeup first rejects hallucination or blindness without either
kind of telepathy. It starts with the real data index, substitutes a monster
disguise only when sensemon is false, then substitutes LONG_WORM_TAIL when
notonhead is set. It marks seen_close and increments the counter only once.
Photo handling is a separate block: require photo, no invisibility, no hiding,
and appearance NOTHING or MONSTER. A monster disguise always selects its
appearance for the photo, even if sensing selected the true species above.
Tourist XP requires a first photograph, excludes the unchanged starting pet,
and requires the photo index to equal the real data index. This also excludes
worm-tail and disguised-Wizard awards. Neither counter emits a message.

see_nearby_monsters has the same early hallucination/blind-telepathy guard.
Its outer loop is x from ux-1 through ux+1, inner loop y from uy-1 through uy+1,
including the hero cell. It rejects invalid coordinates, reads m_at from the
occupancy grid, and prechecks seen_close using real data or monster appearance.
It does not convert that precheck to a tail index or consult sensemon there.
Only canseemon OR (mundetected AND sensemon) admits the closeup call. A blind
telepath does not automatically qualify every ordinary exposed monster. This
unusual distinction must remain literal. Each accepted cell writes bhitpos,
then notonhead from the head-coordinate comparison, then calls closeup(FALSE).
Do not replace the grid with the monster list or add a generic canspotmon test.

canseemon uses worm_known for worms, otherwise cansee or infravision, followed
by mon_visible. Disguised furniture/object mimics can pass that test and be
counted as their real species; do not add a disguise rejection. worm_known
checks every worm segment for IN_SIGHT. sensemon
also enforces swallowed/underwater constraints, then allows detection,
telepathy or matching specific warning. tp_sensemon rejects mindless targets
before its blind/extrinsic range checks. Blind_telepat itself has no such
target test. isok permits x1..79 and y0..20. No shape-protection check belongs
in either closeup owner: the real producer is rescham/normal_shape, which
updates forms and disguises regardless of hero visibility. Photo flash may
reveal furniture mimics before closeup; object mimics are skipped by bhit.

Camera order is getdir, positive charge check, consume charge, cursed-self/
swallow/vertical/self branches, then do_blinding_ray. The horizontal ray
returns the first non-invisible monster; invisible monsters receive flash
effects inline and the ray continues. do_blinding_ray calls flash_hits_mon,
then closeup(TRUE), regardless of whether the flash had a noticeable effect.
Thus an eyeless, immobile blue jelly can still be photographed. Blindness
does not prohibit applying the camera. Positive case1 uses this public path.

C allmain436 calls the scan inside the actual-time gate after post-move lava,
pool and underwater/buried vision work and before once-per-input work. It is
per time-taking hero action, not an unconditional input callback. The nearby
false-photo path has no XP or RNG call. Game-time and camera helpers can still
draw normally; no stream filtering or RNG mocks are proposed.

C savegamestate writes whole context and every mvitals entry. The struct-save
macros and no-op pointer normalizers leave lifelist and both bits intact.
JS savegamestate clones the game through its generic codec; SAVE_SKIP_KEYS
excludes neither mvitals nor context. restgamestate restores both, and later
equipment/role work does not reset them. Missing fields read as false at
current call sites. Adding zero-valued field shapes alone is not a behavior
repair. The only direct seen_close reader is the nearby/closeup skip logic;
photographed gates first-photo XP. Census records the actual consumers.
JS resetGame replaces the whole game object and reset_mvitals creates a new
array per game; no counter initializer was proved missing beyond the absent
producer calls. The C startup array/context begin zeroed. Do not infer a new
save format or a need for lifetime storage outside those existing owners.

For the proposed blue jelly, require actual m_lev3, AC8 and no inventory.
experience starts at1+3*3 and adds2*3 for its cold damage type, totaling16.
Its AT_NONE attack, speed0 and ordinary flags add no further bonus. This is
below newuexp(1)=20. The expected XP is conditional on those observed producer
values; it must not be changed to fit a later result.
