# Positive0: mind_blast target selection

Verified recorded boundary: C and JS match through step1847. In step1848,
the first five calls agree, ending with C's rn2(10)=4 at monmove.c:601. The
next C call is rn2(5)=0 in distfleeck. JS instead draws rn2(10)=5, then more
rn2(10) calls and rnd(15) damage. Screen/cursor first differ at1854. This is
after the newly restored nasty intervention and its first reset, not at the
countdown call. The full family remains failed.

Complete C/JS mind_blast and dochug were read. dochug's reachable mind-flayer
branch draws rn2(20), calls mind_blast, then updates apparent position and
calls distfleeck. In mind_blast, distance beyond BOLT_LIM squared returns
before attacks. The peaceful/conflict check controls the soothing hero text;
uinvulnerable gates the hero attack. Its sense/telepathy/rn2(10) short circuit
precedes the monster loop. The recorded shared rn2(10)=4 misses the hero.

The monster loop skips dead, equally peaceful, mindless, and self targets,
then tests telepathy/rn2(10), wakes the target, draws rnd(15), and may kill it.
The C mpeaceful member is a one-bit field (monst.h:151), so zero and false are
the same stored value. JS mind_blast uses `mon.mpeaceful === mtmp.mpeaceful`.
Actual writers differ: makemon's normal assignment uses boolean peace_minded
or false, while nasty and resurrect write numeric0. Complete peace_minded
returns and the exact makemon assignment were checked; complete nasty and
resurrect are pinned by the original owner review. Strict equality can admit
two hostile monsters to the damage loop when C skips them. This is a verified
source defect, independently of this recording.

Inference: the extra random calls at1848 come from this wrongly entered
target loop. The exact flayer/target peaceful values are not in the saved
observer schema, which records monster ids/species/HP/state/coordinates only.
No injected state or guessed target is used to turn that inference into a
pass. A later authorized passive observation would need the existing raw
mpeaceful values and types, together with live monster ids/species and HP.

# Positive1: ohitmon blindness eligibility

Verified recorded boundary: all streams agree through1812. Its last C call
is rnd(20)=1 in ohitmon at mthrowu.c:350, following spitmm's temporary venom
creation and flight. At1813 C first calls obj_resists rn2(100)=45. JS first
draws rnd(25)=21, then rn2(100)=4. Screen/frame first differ1813 and cursor1819.
The displayed C top line is `It is hit.` and does not name the actual target.

Complete C/JS ohitmon, can_blnd, spitmm, m_throw, drop_throw, delobj/delobj_core
and obj_resists were read for this boundary. spitmm creates BLINDING_VENOM for
AD_BLND/AD_DRST and ACID_VENOM for AD_ACID. m_throw stores the real projectile
in thrownobj, advances bhitpos, obtains the monster at that position, and
calls ohitmon. ohitmon's hit message can suspend before subsequent damage and
blindness checks. It later calls drop_throw; venom breaks and delobj_core
calls obj_resists, which draws rn2(100) for this ordinary object.

C ohitmon requires a live defender and `can_blnd(NULL, mtmp,
BLINDING_VENOM ? AT_SPIT : AT_WEAP, otmp)` before the rnd(25)+20 duration.
The complete helper first rejects eyeless or permanently blind monsters.
Venom then checks a worn visored helmet; cream pies do not have that visor
check. With a null aggressor and a nonhero target, the raven, swallowed hero,
hero blindfold, and cream-covered hero branches do not apply. No light-based
resistance branch is used for AT_SPIT/AT_WEAP.

JS ohitmon calls private can_blnd_mt(obj), which accepts venom or cream pie
based solely on object type. It therefore omits all three relevant target
guards. The canonical JS can_blnd already implements those guards and is
already imported in mthrowu.js for the hero path. can_blnd_mt has one caller.
This is a verified source defect. The added rnd(25) before object deletion
matches the recorded difference, but the saved data cannot distinguish
eyelessness, permanent blindness, or visor rejection for the actual target.

# Evidence and scope limits

No original assertion, recipe, key, negative hash or expectation was edited.
The false shield premise, prayer-text failure, late source-counter failures,
and candidate mortality changes remain visible. There is no claim that either
proposed reader fix alone closes all later combat. Independent C5 integrity,
all3 comparison and the unchanged full negative remain necessary afterward.
No change to allmain, wizard, summon selection, RNG, display, or any writer is
proposed here. Parent-current runtime composition remains separate.
