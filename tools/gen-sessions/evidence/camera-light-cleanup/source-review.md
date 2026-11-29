# Camera transient-light cleanup contracts

Verified source gap: C apply.c60-76 calls transient_light_cleanup after bhit,
flash_hits_mon and camera-only photo credit, whether the ray hits or misses.
JS apply.js2265-2276 omits that final call. C zap.c3827-4140 deliberately leaves
FLASHED_LIGHT cleanup to the caller; its own cleanup is only for thrown/kicked
objects. Fixed JS zap.js5713-6108 has the same explicit caller contract.

| Contract | Complete source reading | Fixed JS behavior |
| --- | --- | --- |
| Create flash source | light.c62-94 and257-323 | light.js101-115/307-365 creates a zero-radius LS_OBJECT source with null owner only on an unlit cell. |
| Display transient light | light.c169-250/257-323 | do_light_sources marks TEMP_LIT; show_transient_light recalculates vision and flushes before marking visible monsters mtemplit. No RNG in these owners. |
| Delete sources | light.c99-163/362-371 | JS discard_flashes iterates a copy and deletes matching null IDs one at a time. Each successful deletion requests vision recalculation. |
| Complete cleanup | light.c330-357 | JS existing helper discards flashes, recalculates vision, clears live-monster mtemplit and maps unseen monsters. Its final flush guard is narrower, separately described below. |
| Camera branch | apply.c79-109 | JS use_camera matches charge consumption and underwater/cursed/swallowed/vertical/self/horizontal order. The family uses an uncursed camera and dry human form. |
| Darkness producer | read.c1740-1787/2471-2636 | Cursed, unconfused scroll calls litroom(false). The ordinary level uses radius5 through couldsee geometry, clears lit fields and schedules vision. It is not a wand of darkness. |
| Hit behavior | uhitm.c6341-6426 | Eyeless blue jelly resists blindness, stays asleep/peaceful and takes no flash damage. When visible on unlit terrain, verbose illumination feedback waits for acknowledgement. |
| Vision consumer | vision.c512-857/2095-2150 | Temporary sources directly affect TEMP_LIT and IN_SIGHT. Blind geometry returns before mobile-light stamping. Human night range1 remains separate from source light. |

The call order matters. A horizontal ray creates a light even on the final
blocked cell because show_transient_light precedes the terrain-stop test.
An ordinary visible monster ends the ray before that cell's animation delay.
After bhit, flash_hits_mon needs the light still present for its feedback.
Cleanup belongs after that feedback and camera photo credit, not inside the
ray loop. Both hit and miss outcomes need cleanup.

The JS helper's separate final flush condition is narrower than C. C increments
mtempcount whenever it clears mtemplit and flushes if that count is nonzero.
JS sets changed only when map_invisible executes. An adjacent blue jelly may
remain visible through night vision after cleanup, so the source distinction
could matter. This audit does not change that helper or claim an observed
pending-buffer consequence. A later caller candidate must not silently fold
that diagnostic into its patch.

The complete input paths use actual wizard wishes, blessed genocide '*',
create_particular parsing/creation, Blindf_on and getdir. Wish charge/beatitude
branches were checked directly; the generic readobjnam grammar and complete
makemon subsystem are not newly claimed closed. Real inventory observations
must confirm every wish. Genocide '*' uses mongone on existing monsters, not
species genocide. Creation requests sleeping peaceful blue jelly, then the
cursed scroll is read while sighted. Only the blind control wears its real
blindfold afterwards. This avoids trying to read while blind or inventing a
darkness wand. No terrain or object state is inserted by the observer.

The source census also finds Sunsword's artifact caller, thrown/kicked light,
minion flash creation and save-time flash disposal. Those are outside this
ordinary family. Euclid owns the separate non-camera photo-credit discrepancy.
There are no runtime changes here and no overlap with that candidate.

The existing input-boundary callback reads the live game. animationFrame only
stores terminal frames and has no passive game-state callback. No replacement
animation or requestAnimationFrame hook is added. Pending illumination messages
may expose in-flight light/mtemplit snapshots through the existing input hook;
otherwise that timing is not observed. Full terminal-frame hashes remain part
of plain/observed/deferred equality. Cleanup flush behavior is not inferred
from animation counts alone.

C predicts zero null-ID object sources, zero live mtemplit and no TEMP_LIT after
each completed ray. Under qualified ordinary human vision, unlit floor cells
beyond night range must become unseen. A source state mismatch is not yet a
native-visible defect or native parity result. Original C is parent-owned.
