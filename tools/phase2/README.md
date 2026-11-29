# Phase Two reference checks

Run the maintained color cases with:

```sh
node tools/phase2-reference-check.mjs tools/phase2/terminal-colors.session.json.gz
node tools/phase2-reference-check.mjs tools/phase2/version.session.json.gz
node tools/phase2-reference-check.mjs tools/phase2/meat-rooms.session.json.gz
node tools/phase2-reference-check.mjs tools/phase2/quest-cache.session.json.gz
node tools/phase2-reference-check.mjs tools/phase2/history-witnesses.session.json.gz
node tools/phase2-reference-check.mjs tools/phase2/adjabil-source-feedback.session.json.gz
node tools/phase2-reference-check.mjs tools/phase2/tutorial-state.session.json.gz
node tools/phase2-gameplay-state-test.mjs
node tools/phase2-hero-state-test.mjs
node tools/phase2-tutorial-state-test.mjs
node tools/phase2-livesnap-worn-test.mjs
node tools/phase2-presentation-test.mjs
node tools/phase2-export-test.mjs
node tools/phase2-import-test.mjs
node tools/phase2-undo-test.mjs
node tools/phase2-undo-parser-test.mjs
node tools/phase2-command-count-contract-test.mjs
node tools/phase2-undo-integration-test.mjs
node tools/phase2-undo-pending-transfer-test.mjs
node tools/phase2-undo-worldtour-test.mjs
node tools/phase2-import-worldtour-test.mjs
node tools/phase2-retained-capture-test.mjs
node tools/phase2-save-codec-test.mjs
node tools/phase2-symbol-definition-test.mjs
node tools/phase2-vision-derivation-test.mjs
node tools/phase2-host-bootstrap-test.mjs
node tools/phase2-extension-attacks-test.mjs
node tools/phase2-extension-monster-actions-test.mjs
node tools/phase2-landmark-paint-test.mjs
node tools/phase2-reflection-color-test.mjs
node tools/phase2-inventory-options-test.mjs
node tools/phase2-reference-check.mjs tools/phase2/inventory-options.session.json.gz tools/phase2/inventory-options-interactive.session.json.gz
node tools/phase2-menu-count-test.mjs
node tools/phase2-query-menu-test.mjs
node tools/phase2-reference-check.mjs tools/phase2/native-menus.session.json.gz tools/phase2/native-tipping.session.json.gz tools/phase2/query-menu.session.json.gz
node tools/phase2-reference-check.mjs tools/phase2/bones-movement.session.json.gz tools/phase2/vault-guard.session.json.gz
node tools/phase2-reference-check.mjs tools/phase2/medusa-placement.session.json.gz
node tools/phase2-wizard-intrinsic-test.mjs
node tools/phase2-world-test.mjs
node tools/phase2-level-owners-test.mjs
node tools/phase2-level-restore-test.mjs
node tools/phase2-retained-test.mjs
node tools/phase2-properties-test.mjs
node tools/phase2-themes-test.mjs
node tools/phase2-dungeon-test.mjs
node tools/phase2-progress-test.mjs
node tools/phase2-identity-test.mjs
node tools/phase2-knowledge-test.mjs
node tools/phase2-script-test.mjs
node tools/phase2-context-test.mjs
node tools/phase2-extension-travel-test.mjs
node tools/phase2-engraving-test.mjs
node tools/phase2-quest-test.mjs
node tools/phase2-meat-fill-test.mjs
node tools/phase2-adapter-test.mjs
node tools/phase2-session-test.mjs
node tools/phase2-calendar-test.mjs
node tools/phase2-config-path-test.mjs
```

The reference checker compares every cell, cursor, core RNG call and complete
animation frame. It distinguishes ANSI bright black (8) from the terminal
default, which the legacy screen decoder represents with the same number.
It does not normalize version banners or skip differing cells.

Undo checks use actual command readers and native games. They cover counted
and disabled history, free commands, canceled extended prompts, number-pad
layouts, branch conduct, redo and exact retention. The integration and pending
transfer inputs are fixed beside these tests. The world-tour test uses the
original 200-key prefix across seven levels and compares complete public parts,
object/timer ownership and both 18-key continuations after undo and redo. It
permits only the specified branch-conduct change from uninterrupted play.

The import world tour plays the original 832 keys, exports at key 693, and
compares every remaining observation after fresh import. This exercises the
resolved DEC message glyph and later blinding attack. The full test has two
sessions; allow 120 seconds for the test process. Each export, import and close
is still checked against its own 10-second contract. These tests do not claim
the separate undo-performance benchmark's full credit.

The Medusa fixture retains the full original archeologist tour: 366 boundaries,
69,270 RNG calls and three animation frames. Its complete comparison catches
the scripted jellyfish occupying the wrong square before random placement.
`medusa-placement-provenance.json` pins the unchanged reference and C source.

The bones and vault fixtures cover five C cases, 532 boundaries and 35,111
RNG calls. Bones controls use shared storage to create, load and decline a
bones level, plus a fresh-level control. The complete vault recipe covers
guard entry, escort and disappearance. Every cell, cursor, RNG slice and
animation frame matches. `gameplay-fixes-provenance.json` records the unchanged
reference hashes and NFS origins. The broader original ten-death recipe still
has six styled-blank screen mismatches, although its RNG slices all match;
that diagnostic remains a failure rather than a filtered regression fixture.

The native-menu fixtures add 20 C cases, 1,100 boundaries and 68,235 RNG calls.
They cover the five added context-menu actions, menu-form yes/no prompts,
container target selection and cancellation, and patch 008's ordinary and
hallucinated apple feedback. Tipping skips the destination menu when only the
floor is eligible. The 134 query controls also check queued/repeated answers,
all five native response sets and the two disclosure callers whose copied or
literal responses stay inline. Fixture hashes are in
`native-menus-provenance.json`; raw records remain on NFS.
All 20 selected suites, all 4,981 maintained C boundaries and the existing
timeout gate pass on restricted Node 25. Receipts are under
`p2ref/native-menus-checks/native-menus-{current,hang-current}-result.json`.

The inventory-option fixtures contain 18 independently recorded C cases,
223 boundaries and 42,660 RNG calls. They cover the tty capabilities added by
recorder patch 007, inventory-mode names, aliases and numeric values, disabled
mode labels, real menu toggles and all seven version-display combinations.
The inventory preference and its mode also survive six fresh public imports.
The port uses the native `iflags` owner, and the version option calls the same
formatter as the status line. No persistent inventory window is drawn by this
C build. Binary, recorder and fixture hashes are in
`inventory-options-provenance.json`; raw records remain on NFS.

A separate duplicate-compound configuration diagnostic still fails: C reports
`perminv_mode` specified twice, while the general JS configuration parser does
not. Its unchanged evidence remains in `p2ref/inventory-options-reference/`.
The valid single-negation control is separately recorded in
`p2ref/inventory-options-reference-v2/`; no failing expected screen was edited.

The public import suite starts with both unchanged external records before any
new game exists. It checks exact re-export, zero import RNG, complete subsequent
observations, actual tutorial exit and hallucination, live Quendor state,
disabled code and large host sequence counters. Forty fresh imports preserve
134 observations. The supplied base continuation matches its four reference
screens and 62 calls. The supplied Quendor continuation matches all 1,163
reference calls and the native port's 31 observations and 54 animation frames.
Remembered-landmark cleanup and native reflected-glyph colors now make all
85 continuation screens exact, including its 54 animation frames. Run
`node tools/phase2-landmark-paint-test.mjs --reference` for the strict comparison;
no cells or colors are excluded. The default landmark suite checks 15 focused
native image and memory cases. The reflection-color suite adds 18 checks for
native/custom colors, destination overrides and unchanged memory/RNG. Two old
constructed expectations incorrectly used the displaced floor's color; they now
use the native Wizard glyph's white, as the pinned glyph owner requires. The vision suite covers
21 cache derivation groups without drawing or changing remembered state.

The monster-actions suite checks module-owned `take`, `anger` and `flee`
against their native owners, including nested container weights, merging,
wear restrictions, actor ownership and flight timers. All 21 focused cases
and three ordinary controls pass. Two native effects consume RNG despite the
API's zero-RNG summary: releasing a held hero and restarting a cursed figurine
timer. Tests keep those native calls visible rather than suppressing them.

The public export suite validates complete records through `exportLivesnap()`.
It checks the ordinary base reference, neutral continuation, detached returned
data, omitted disabled modules and host limits, actual tutorial suspension and
exit, live Quendor declarations/state, retained levels, family/sequence metadata
and the configured undo preference. The base semantic comparison retains the
two explicitly asserted unused-glyph discrepancies documented below. All other
compared gameplay fields equal the supplied reference.
Six groups and all 14 selected suites pass on restricted Node 25, including
all 3,658 maintained C boundaries and the unchanged official extension prefix.
The seven-fixture timeout gate and actual ability worker pass. Receipts:
`p2ref/js-checks/export-options-current-result.json` and
`export-hang-current-result.json`. The generated option table reproduces the
current C header plus recorder patch 007 exactly. Fresh import and undo remain
separate. Pending extension transfers remain explicitly unsupported until their
wire representation is specified; no held-out state score is inferred here.

The presentation suite checks detached symbol staging, both external records,
native option parsers, retained named customizations, warning aliases, message
visibility versus logical history, saved status time, swallow glyph identity,
and monochrome/inverse/pet attributes. Two fixed inputs retain their complete
pre-change observation hashes. The 23 reinstalls preserve all 52 observations,
including eight hallucinated boundaries, without advancing any RNG context.
Inputs are pinned in `presentation-inputs.json`. All ten groups, twelve selected
component suites, all 3,658 C boundaries and the seven-fixture timeout gate pass
on Node 25.6.0. Receipts: `p2ref/js-checks/presentation-current-result.json` and
`presentation-hang-current-result.json`. Missing drawn lists request a parent
rebuild; zero-valued symbol overrides are explicitly unsupported. This does
not yet establish fresh-session import or complete undo.

The worn-authority suite checks every hero slot, independent artifact effects,
embedded skin, carried/free/floor punishment, suspended inventory and monster
armor aggregates. Competing slots, missing bits, orphan claims and unknown bits
reject without changing the input document. Both external records retain exact
canonical exports. All 31 constructed checks and eight related restoration
suites pass under restricted Node 25. Receipt:
`p2ref/js-checks/worn-current-result.json` and `worn-suspension-current-result.json`.
These are document consistency
controls, not new C recordings or complete session import.

The gameplay and hero suites check detached projection, canonical capture,
native owner composition, room-slot identity and five live reinstalls preserving
eight following observations. Both external records round trip exactly. The
ordinary-base assertion explicitly records its two unused punishment glyphs:
the example stores unexplored, but C's zero-initialized fields denote a giant
ant. Production capture retains the native value. No other field is excluded.

The tutorial suite checks native suspension, inventory order and worn masks,
entry/exit, callback registration, continuous versus disk-load policy and four
hunger reinstalls. The new C fixture contains two independent cases, 2,362
boundaries and 19,664 RNG calls. Every screen, cursor, RNG slice and animation
batch matches. Original input tuples are in `tutorial-state-inputs.json`.
The raw recording stays at `p2ref/tutorial-state/tutorial-state.session.json`
on NFS, SHA-256 `9e2b0881d5e066eab9a04614e24a46d502669c3a0a73675f544aa5315a68e399`.
It uses the original pinned f08 C binary and nine recorder patches, before
the upstream patch 010 integration. The compact gzip retains those exact bytes.

All five gameplay, six hero, eight tutorial and nineteen codec groups pass.
All 12 selected component suites, all 3,658 C boundaries across 40 cases and
the seven-fixture timeout gate pass on Node 25.6.0. Component and C comparison
checks use its filesystem and code-generation restrictions. The actual legacy
worker also matches all 843 ability-fixture boundaries and 15,175 RNG calls.
Receipts: `p2ref/js-checks/gameplay-tutorial-fixed-current-result.json` and
`gameplay-tutorial-hang-current-result.json`. Full import and undo remain separate.

The wizard-intrinsic suite checks native timeout ownership independently of
equipment and racial source bits, the four restored expiry slots, prayer
freezing, cancellation and specialized setters. All 23 groups pass, together
with nine selected suites and the six-fixture timeout gate under restricted
Node 25. All 1,296 C boundaries remain exact, including the unchanged 843-boundary
ability fixture. Receipts: `p2ref/js-checks/wizard-intrinsic-current-result.json`
and `wizard-intrinsic-hang-current-result.json`. Private-word and expiry controls
are source-backed constructed checks; warning-species initialization, extreme
source bits and old JS shadow-map saves remain outside this checkpoint.

The retained-level suite checks detached inactive records, shared timer targets,
pet and remnant time fields, dormant regions and bubbles, recoverable engraving
prefixes, and active versus inactive bill ownership. Three ordinary route pairs
preserve all 15 pinned stream hashes and 36 observations per variant. Inputs,
hashes and the source-backed safe-wait correction are retained in
`retained-level-controls.json`. All nine groups, ten selected suites and the
six-fixture timeout gate pass under restricted Node 25, including all 1,296 C
boundaries. Receipts: `p2ref/js-checks/retained-current-result.json` and
`retained-hang-current-result.json`. Full state assembly remains separate.

The context suite checks both complete external records, 40 lock combinations,
all five run modes, actual box/door and engraving continuation, meal warnings,
repeat-queue producers, shared references and historical C-load resets. Five
ordinary reinstalls preserve 18 following observations and all RNG contexts.
All ten groups and nine selected suites pass under restricted Node 25, including
all 1,296 C boundaries. Receipt: `p2ref/js-checks/context-current-result.json`.
See [native owner coverage and limits](context-owners.md). Pending extension
transfer export remains explicitly unsupported; this is not a complete importer.

The travel suite covers exact/random teleport, buried punishment equipment,
trap and terrain effects, exclusions, fallback placement, deferred transfers,
callback order, revisits and pets. It distinguishes pending transfers after
timed and free commands. All 25 focused groups and nine selected suites pass
under restricted Node 25, including all 1,296 C boundaries and the unchanged
official extension prefix. The six-fixture timeout gate and actual 843-boundary
worker pass. Receipts: `p2ref/js-checks/travel-current-result.json` and
`travel-hang-current-result.json`. These are constructed native-owner checks,
not new independent C recordings or complete State/undo verification. The
native failed-placement enum remains 5 despite the API's literal type 4.

The level-restore suite covers native saved chain order, stasis and idle time,
pet hunger before catch-up, shop residency before floor placement and terrain
bits. Light/damage reversal and tied-timer insertion remain explicit controls.
The three fixed ordinary cases retain all 15 pre-change stream hashes across
25 observations; inputs and hashes are in `level-restore-controls.json`.
All ten groups, eight selected regression suites and the six-fixture timeout
gate pass under restricted Node 25, including all 1,296 C boundaries. Receipts:
`p2ref/js-checks/level-restore-current-result.json` and `level-restore-hang-current-result.json`.
Constructed values are source checks, not new independent C recordings.

The theme suite checks the actual dungeon alignment order against the official
base record, independent core/theme/level script tables in native temple
generation, and omission of interpreter caches from traditional saves. All
three groups and six regression suites pass under restricted Node 25, including
all 453 C boundaries. Receipt: `p2ref/js-checks/themes-current-result.json`.

The dungeon suite covers complete topology and level overview from both
external records, shared branch identity, canonical dungeon keys, distinct
retention/visit/overview facts, sparse room slots, cemetery chains, alignment
masks and consistency failures. Ordinary base play matches the full external
state. Five topology reinstalls preserve 41 following observations. All eight
groups and six selected regressions pass under restricted Node 25, including
all 453 C boundaries. Receipt: `p2ref/js-checks/dungeon-current-result.json`.

The script suite covers both external records, all 64 callback/readiness
combinations, real command admission, consumed tutorial gates and exact quest
initialization draws. It distinguishes continuous restoration from C-load
reset and exercises actual disk save/reload. Three reinstalls preserve 16
following observations without RNG or screen effects. All eight groups, seven
selected regression suites and the six-fixture timeout gate pass under restricted
Node 25, including all 1,296 C boundaries. Receipts:
`p2ref/js-checks/script-current-result.json` and `script-hang-current-result.json`.
This component preserves callback state; it does not complete the missing
tutorial hunger handler or suspended hero projection.

The knowledge suite covers all named object and appearance-only slots in both
external records, shared descriptions, class-specific direction meanings,
class-ordered discoveries, probability totals, price bounds and fruit identities.
Actual discovery, price and fruit producers update the installed owners.
Five reinstalls preserve 20 following ordinary observations without RNG or
display effects. All eight groups and seven selected regression suites pass
under restricted Node 25, including all 1,296 C boundaries. Receipt:
`p2ref/js-checks/knowledge-current-result.json`.

The identity suite covers counters, pinned time, player setup and all 92 gameplay
option fields from both external records. It exercises six key layouts, native
bindings/autocompletion, ordered compiled rules, RNG-free Priest derivation,
explicit unsupported-state rejection and exact branch-counter composition.
Three reinstalls retain 20 total ordinary observations. All eleven groups,
seven selected regression suites and the six-fixture timeout gate pass under
restricted Node 25, including all 1,296 C boundaries. Receipts:
`p2ref/js-checks/identity-current-result.json` and `identity-hang-current-result.json`.

The progress suite covers both external records, all quest fields and artifact
flags, species counters, egg recognition, static corpse flags, all 21 oracle
identities and ordered native killer updates. Ordinary base play matches the
external state. Three reinstalls preserve 16 following observations without
capture or install effects. All six groups and six selected regression suites
pass under restricted Node 25, including all 1,296 C boundaries. Receipt:
`p2ref/js-checks/progress-current-result.json`.

The engraving suite covers arbitrary UTF-8 backing prefixes, independent byte
offsets, actual read/append/wipe/sanitize operations, historical save/reload
order, and continuous reinstalls. Its ordinary 18-observation trace retains
the pinned pre-change hash across four reinstalls. All eight groups and six
selected regression suites pass under restricted Node 25, including all 453 C
boundaries. Receipt: `p2ref/js-checks/engraving-current-result.json`.

The checker and driver suite load the public `phase2-adapter.mjs` entry point.
Under Node 25.6.0 it preserves all 1,296 maintained C boundaries and six animation
frames, plus 285 bulk-driver observations and nine frames. The adapter check
also exercises traditional save-and-exit, restoration from the supplied store,
closed-session rejection and a fresh launch in the same module graph. The 362
resume observations and 31 disk-save path checks remain unchanged.
Portable checkpoint methods still reject explicitly; native Livesnap, undo and
enabled-module gameplay remain incomplete.

The six fixed ability cases add 843 boundaries and 15,175 RNG calls. They
exposed a missing polymorphed maximum-HP increment and discarded menu-search
counts. Both source fixes preserve every unchanged C observation. Nine native
menu controls cover current/later pages, multiple matches, existing selections,
single picks, direct letters and cancellation. All seven selected suites and
the six-fixture timeout gate pass on Node 25. Receipts:
`p2ref/js-checks/ability-current-result.json` and `ability-hang-current-result.json`.
The external-food setup failed to eat its intended corpse; it is retained as
a regression, not evidence of external-source suppression. The other five
cases qualify for their intended ability conditions.

The 64,719-byte ability fixture has SHA-256
`80dcadb972a8f6892a6b8b549153f7fa3f716e177c6bbeb34e3c6d55dd26c137`.
Its unchanged raw SHA-256 is
`661eba28d01af2b1123c480bf9ae93b06d38bcb7073d27015d827468dac2e3bb`.
The raw recording remains at
`p2ref/recordings/adjabil-source-feedback-20261129-sartre/adjabil-source-feedback.session.json`.

The extension host now installs selected code before native tables and dungeon
setup. Its native table, object API and builder tests pass 18, 23 and 19 groups.
The unchanged supplied builders create all five levels. Run their checks with:

```sh
node tools/phase2-extension-native-tables-test.mjs
node tools/phase2-extension-objects-test.mjs
node tools/phase2-extension-builders-test.mjs
node tools/phase2-extension-entry-test.mjs
node tools/phase2-extension-actions-test.mjs
node tools/phase2-extension-reflections-test.mjs
node tools/phase2-extension-permutation-test.mjs
node tools/phase2-extension-movement-test.mjs
```

The movement suite covers stack identity and floor chains, containers, punishment
refusals, lights/timers, native relocation, perception RNG, forced-flight frames,
collisions and live module floating support. Unchanged Guardian callbacks pass
from constructed positions, including a 19-frame hero throw. All 24 groups,
eight selected regression suites and the six-fixture timeout gate pass under
restricted Node 25, including all 1,296 C boundaries. Receipts:
`p2ref/js-checks/movement-current-result.json` and `movement-hang-current-result.json`.
Native crysknife placement and eel admission RNG are preserved; these source
paths conflict with the API's general zero-RNG wording. Full module traversal,
teleport, transfer and undo are not established by these constructed cases.

The public entry test follows the first 59 keys of the official Quendor game,
including the selector, version pages, wizard dungeon menu, branch arrival,
level adjustment, teleport and the first lever's complete animation.
All 2,557 RNG calls match the supplied stream. Two enabled games separated by a
disabled game verify fresh type tables and module state. Across the enabled
games, all 130 cursors and 120 complete screens match, including ten complete
animation frames. Ten observations exclude
only their one custom Reference-banner row; every other cell is compared.
The separate pinned-C version recordings compare their full banners exactly.
This test does not claim later puzzle hooks, module save/restore or undo.
All 12 selected suites pass under restricted Node 25.6.0, including the 349
maintained C boundaries. Receipt: `p2ref/js-checks/extensions-host-current-result.json`.

The expanded public prefix is verified separately in
`p2ref/js-checks/actions-entry-expanded-result.json`. The five-fixture timeout
gate passes with a successful native worker probe; temporary expanded fixtures
are removed after the run. Receipt: `p2ref/js-checks/actions-hang-current-result.json`.

Rectangle permutation adds 26 controls for atomic refusals, whole native owner
movement, pile and monster identity, worm/room/arrival bounds, traps, stairs,
descriptions, exclusions, timers, message handling and weighted animation.
The 59-key animated prefix and all nine selected suites pass under restricted
Node 25, including all 1,296 C boundaries. The six-fixture timeout gate and
actual 843-boundary worker probe also pass. Receipts:
`p2ref/js-checks/permutation-current-result.json` and
`permutation-hang-current-result.json`. Rare-owner controls are constructed;
the official first lever is the independent gameplay witness.

The level-owner suite passes eight groups under restricted Node 25. It stages
both external records, all 23 trap variants, engraving text/time, regions,
stairs, arrival/track data, cemetery/repair records, worm occupancy and exact
timer/light owner batches. Five reinstalls preserve 78 observations of actual
lamp, room and fire-trap play without capture/install RNG. The codec, structure,
world, hero, property and 453-boundary C checks also pass. Full import still
needs retained-level paging and global/context installation. Arbitrary engraving
prefixes are now supported and verified separately above. Original receipt:
`p2ref/js-checks/level-owners-current-result.json`.

The action and reflection suites now cover native command admission, movement,
completed turns, map queries/structures, monster stepping, overlays and level
travel. All 31 and 18 groups pass under restricted Node 25. Quendor's unchanged
callbacks operate a real lever and reflect an outside hero. The public entry
witness and all 453 C boundaries remain exact. Throws,
other APIs and full save/undo remain unfinished. Eel goodpos still draws RNG,
contrary to the step API's zero-RNG wording; this is an explicit failing contract,
retained as a diagnostic. Receipt: `p2ref/js-checks/actions-current-result.json`.

The history suite also verifies configured capacity through ten actual starts,
including unsigned negative input and tty clamping to 20 through 128 entries.
It checks overflow and the real level-change insurance copy with `checkpoint`
enabled and disabled. All 13 groups and the existing C, driver, resume,
disk-save and extension startup/menu checks pass under restricted Node 25.6.0.
Receipt: `p2ref/js-checks/history-capacity-current-result.json`. The later
history-witnesses fixture verifies the insurance producer against actual C.

The new history fixture contains seven unchanged C cases, 104 boundaries and
22,583 calls. Checkpoint-enabled recall shows two copies of the arrival message;
disabled recall shows one. Capacity cases retain 24 or 20 stored lines plus the
pending message. A debug wish produces the actual recall menu. Two autodescribe
controls do not reach the proposed empty-NOHISTORY append guard and are retained
only as regressions. All seven cases match exactly. Compressed size is 81,212
bytes, SHA-256 `a1870c6ad4e64d8c12086b415c81070f4ea0a9f4b0478972292fde3e08c1f197`.
Raw data remains under `p2ref/recordings/history-witnesses-20261129-sartre/`.

The native-world suite stages both external examples into shared native entity
and map fragments. It covers all 23 object-state kinds, monster extras and
migration, 1,038 representable terrain words and 66 remembered-glyph forms.
Four map reinstalls preserve the next four complete observations and all RNG
contexts. The 16 groups pass under restricted Node 25.6.0, as do the codec,
structure, hero, history, bubble and public extension-entry controls. Remaining
level owners, global/context state and final installation
are required before complete import. Cross-type terrain alias transitions and
extended-type glyph identities remain explicit limitations.
Receipt: `p2ref/js-checks/world-current-result.json`.

The unchanged official worked example loads the adapter in its declared source
sandbox, then stops at the first export with `Native Livesnap export is not
implemented`. It does not pass. The NFS receipt is
`p2ref/js-checks/adapter-current-result.json`.

The compressed fixture holds ten C cases, 42 boundaries and six animation
frames. It covers black inventory coloring, HP highlighting, a dropped camera,
a thrown camera, redraw/clearing, and the default and disabled `use_darkgray`
settings. The two original drop cases also retain the pet picking up the
camera. The later no-pet cases verify its actual map glyph; their inventory
screen confirms the changed item letter before the drop.

Reference: C `f08b2abe387955a52602b0e2e9495f402bd9b703`, kit
`8b4efc1a38d411aae39e16c29313c9e4a0f45d87`, official patches 001 through 009.
The fixture's `reference` member pins the binary and original recording hashes.
Raw inputs and outputs remain on NFS under
`/share/NFS/u/rohit/research/contest/p2ref/recordings/`. Packaging concatenates
the original segment records without changing their steps.

Before the color fix, the original eight cases matched 23/28 screens and
failed the six thrown-camera frames. The fix matches all 42 screens, cursors,
RNG slices and six frames, including the two later static-map cases. Local
and Node 25.6.0 checks pass. These cases establish the covered color behavior,
not complete Phase Two gameplay, save, undo or extension correctness.

The version fixture covers six C cases and 62 boundaries: name entry, short
version wrapping, first and repeated extended-version windows, both complete
pages, status version and an inventory control. All cells, cursors and 14,220
RNG calls match on Node 25.6.0. The prior code matched one of the six complete
cases; its first extended-version query still initialized Lua and consumed two
obsolete alignment-shuffle draws.

The startup, short and status versions now come from the new reference's
development macros, pinned date and port name. `gen-version.mjs` reads the
actual compiled `dat/options` and Lua/regex definitions. Both generators
reproduce the checked-in output from the patched NFS build. Verification
caught and fixed a parser that mistook a comment mentioning `#ifndef PORT_ID`
for the directive. The 54,151-byte compressed fixture retains its original
recording hashes; raw recordings remain on NFS.

The Meat fixture covers three ordinary C games and 129 boundaries through
multiple dungeon depths. Seed 6501 produces the new Meat fill on its initial
level; seeds 1 and 6502 provide controls. All screens, cursors and 92,181 RNG
calls match on Node 25.6.0. Before the fill and metadata update, the version-fixed
code matched only 26/129 screens and 108/129 RNG slices. The source controls
add 78 checks for dice order, one-based meat selection, budget exhaustion,
the difficulty guard and waiting flesh golems. Ice room and Statuary control
hashes remain unchanged.

The table generator now reads patched recorder source and its Lua interpreter.
A separately built Lua 5.5.1 CLI on NFS reproduces the generated table exactly;
the reference recorder build is unchanged. The maintained fixture is 291,144
bytes compressed. Raw recordings are under
`p2ref/recordings/base-owners-20261129-sartre/`; generator and verification
receipts are under `p2ref/generator-checks/` and `p2ref/js-checks/`.

The quest fixture adds six C cases, 116 boundaries and 47,255 RNG calls:
legacy-warmed and cold home/locate/goal routes, no-query controls and a real
disk-save/restore pair. The quest interpreter now initializes once per process.
Failed and raw lookups share the same readiness marker; traditional saves omit
it. Three focused owner groups cover those branches and sequential new games.

All 116 boundaries match every cell, cursor and RNG slice under Node 25.6.0.
The initial candidate had 11 screen failures from the old partial DEC mapping;
the engine now uses the full frozen terminal table for map, mixed-text and
farlook characters, as Phase Two requires. Expected recordings are unchanged.
The reference checker shares disk storage across a document's segments, matching
the recorder's process sequence. All 349 maintained C boundaries and six frames,
driver/resume, history and disk-save suites pass. Receipt:
`p2ref/js-checks/quest-cache-current-result.json`.

The gzip fixture is 151,018 bytes, SHA-256
`cb6fe8ac894e115e40aa1df115896556562099666e79e5b22a0c27162f815495`.
Its original raw hash is
`343616ce8e169a1340faffd38b7b64b9c38e8f883fb9ef05de343cc1168fb5ae`;
raw data remains in `p2ref/recordings/quest-cache-owner-20261129-sartre/`.
Nemesis-death gameplay, WIZKIT suppression, long-line window promotion and
synthesized quest synopses remain outside this checkpoint.

## Extension components

```sh
node tools/phase2-extension-metadata-test.mjs
node tools/phase2-extension-hooks-test.mjs
node tools/phase2-extension-loader-test.mjs
```

These checks cover static listings and selection, exact JSON state and restore,
all 19 hook dispatch rules, and loading supplied source files in memory. The
loader uses native ES modules for live bindings, dependency identity and
top-level await. Imports resolve only within each configured source tree.
The supplied Quendor and Frobozz modules are also imported and installed with
real state and listener APIs. No native gameplay operation is exercised here.

All 117 checks pass on Node 25.6.0 with a 512 MiB heap, restricted filesystem
reads and string code generation disabled. Static import cycles and source/defer
import phases remain unsupported; browser execution has not been checked.
The selector and additional host components are checked separately below.
Native table installation, level construction, most API operations and gameplay
hook call sites remain unfinished.

The loader vendors the pure JavaScript minimal build of es-module-lexer 3.0.5,
under its MIT license. `es-module-lexer-source.json` records its upstream source,
archive integrity and extracted file hashes. The lexer runs without WebAssembly.

```sh
node tools/phase2-extension-menu-test.mjs
node tools/phase2-extension-startup-test.mjs
```

The selector uses native menu readers at both startup prompts. It restores the
entire previous page and cursor after Enter or Escape. Listings are validated
before RC parsing, and the `mods` option sets the same selection before any
random draw. Neither browsing nor RC selection evaluates extension code.
The option stays out of both in-game option menus.

Node 25.6.0 passes 44 native menu checks and 109 startup/RC checks. The latter
compare the complete Quendor selector page against the supplied worked example,
exercise eleven consecutive name-prompt visits without submitting a name,
check accepted and canceled choices, and preserve both RNG and prompt state.
The existing 285-observation driver, 31 file-path checks and 42 new-C color
boundaries also pass. Enabled-module gameplay and saved-module loading still
need the remaining host integration.

```sh
node tools/phase2-extension-registration-test.mjs
node tools/phase2-extension-core-test.mjs
```

Registration follows module order: content, branch definition, native level
builders, install callback, then notices. Type construction copies native
templates, applies only declared overrides and allocates separate module
identities. It returns additions for the native reset owners to install;
shared generated tables remain intact. The core operations call the existing
message, input, passage-window and RNG owners.

Node 25.6.0 passes 204 registration/type checks and 28 native-core checks with
restricted reads, a 512 MiB heap and string code generation disabled. Supplied
module registration builds six object, five monster and one artifact records
without RNG; computed monster difficulties match the API's stated values.
The core checks exercise awaited input, message paging, passage wrapping and
pagination, and canned/repeat queue neutrality. The prior 117 metadata, state,
hook and loader checks also pass. These tests do not establish module gameplay.
Installing additions into native reset owners and connecting builders and
gameplay hooks remain required before enabling Quendor.

## Complete history state

```sh
node tools/phase2-history-state-test.mjs
```

The complete history projection covers every HistoryState field, including
the tty ring, suppression text, message classifications, hint counters,
cooldowns, journal flags and wish history. Seven groups pass on Node 25.6.0:
the official base example's entire history, both external records, non-neutral
fields, rejection before mutation, wish-ring rules, real journal filtering
and actual wish-menu continuation through seven history reinstalls. Capture
and installation do not paint, read input or draw RNG. Native integer owners
reject int64 values they cannot represent exactly; tty ring limitations still
apply. This is a complete history owner, not a complete game importer.

The source audit also restored missing event flags, the debug wish-history
producer/menu and the RNG-free version-discovery flag. Journal display now
honors the native spoiler filter. The new wish-menu path has not yet been
compared with a dedicated C recording. Existing C and driver/restore checks
pass; receipts are in `p2ref/js-checks/history-state-current-result.json`.

## Command resumption

```sh
node tools/phase2-resume-test.mjs
```

The session unwinds its old suspended command before installing state, then
resumes at the first command key. It uses the normal command and post-command
owners without repeating the turn preamble, command-queue pop or screen flush.
This is the resume mechanism for state restoration, not a state serializer.

The check compares uninterrupted play with a restart at every command boundary
across 15 cases: 362 observations and 17 animation frames remain identical.
All 159 restarts preserve both ISAAC contexts, including eight while the hero
is hallucinating. Five prompt types refuse restoration without consuming input.
The inputs in `resume-cases.json` add a maintained hallucination recipe without
copying its old reference outputs.

Node 25.6.0 passes these checks and the existing driver and new-C color checks.
Command re-entry alone took a median 0.088 ms and maximum 0.182 ms in the run
with the new Meat fill. That upstream generation change leaves one fewer
command boundary in the same inputs; all subsequent observations still agree.
These timings exclude state capture and installation; full import and undo
remain unfinished.

## Portable save documents

```sh
node tools/phase2-history-test.mjs
```

The message owner retains each ordinary line's starting move, keeps that move
when messages join, and records null for prompt and quest-summary lines. It
captures chronological history without flushing the pending message. Pure
installation preserves ring rotation, recall distance and a checkpoint copy
at the next-write slot without painting or consuming RNG.

The actual official base game now matches its supplied history at the first
save boundary, as well as all seven preceding screens. This check exposed
discarded quest summaries, a missing history commit before yes/no prompts and
the absent deity-gender initialization. The fixes also follow the updated C
guard against appending to an empty logical line after a no-history prompt.

All 11 groups pass on Node 25.6.0, including three additional role startups,
both external history components, full-ring overwrite and failed-install
neutrality. Reinstalling at 38 real command boundaries preserves 92 observations
in all four recall modes. The 233 maintained C boundaries, 285 driver
observations, 362 command-resume observations, adapter and disk-save checks,
and 28 extension-core checks also pass. NFS receipt:
`p2ref/js-checks/history-current-result.json`.

This is a history component, not complete import. Installation explicitly
rejects empty committed entries and a recall cursor aliasing the next-write
slot, which the native ring cannot represent. The insurance-copy branch is
checked directly; automatic level-change checkpoint wiring remains separate.

```sh
node tools/phase2-bubbles-test.mjs
```

`capture_bubble_state` and `install_bubble_state` preserve the live Water/Air
list, bitmap, velocity, steering identity, bounds and global traversal bit.
Installation stages links before changing the owner and never moves a bubble,
paints, changes terrain or draws RNG. The document decoder supplies validated
scalar fields; this owner checks list and steering relationships.

On Node 25.6.0, reinstalling at 54 command boundaries preserves all 122
observations of an ordinary plane tour. Eleven Water and twelve Air boundaries
qualify the actual producers; all eleven Water boundaries retain steering.
Constructed overlapping bubbles check both steering outcomes and input
independence. Five malformed relationships reject without changing old state.
Owner installation plus command re-entry takes 0.093 ms median and 0.294 ms
maximum in this run. These are partial-owner timings, not full import or undo.
`bubble-case.json` contains only launch fields and input from the earlier
plane-tour recipe; it carries no old C outputs or native parity claim.

```sh
node tools/phase2-cooldown-test.mjs
```

Returning-weapon and elemental-siege message cooldowns now belong to each game.
They can be captured for continuous restoration and start at zero for a new
game. Traditional C disk saves still omit them. On the prior Node 25 runtime,
two identical constructed siege setups in successive games produced different
messages because a private cooldown survived the first game. Both now agree.
All 19 focused checks pass, including actual tethered-weapon return, the exact
500/200-move suppression boundaries, restored gate values and the siege chance
draw. The 233 maintained C boundaries, 362 resume observations and 31 disk-save
path checks also pass on Node 25.6.0. These are owner checks, not complete
Livesnap or undo integration.

```sh
node --max-old-space-size=512 tools/phase2-livesnap-test.mjs
```

`js/livesnap.js` decodes the portable record into detached owner records and
shared entity identities. It preserves inventory, containment and pile order,
all three ISAAC states with exact 64-bit words, declared defaults, original
module sources and launch settings. Export reads the current records, so
changes through an entity reference or RNG cursor appear in the output.
The caller supplies the pinned schema and ruleset registry; the codec does no
filesystem access and does not start or install a game.

All 18 test groups pass on Node 25.6.0 with a 512 MiB heap, restricted reads
and string code generation disabled. They include both unchanged official
example records, values beyond Number precision, shared identities, malformed
ownership, config agreement and module-state validation boundaries. The latter
reuse the module host's validator rather than accepting forbidden JSON keys.

This checkpoint does not provide the native state projector or all authority
cross-checks. It is not wired as a functioning adapter import/export. Native
owner installation, pure presentation restoration and imported gameplay
continuations remain required.

```sh
node tools/phase2-hero-test.mjs
node tools/phase2-hero-live-test.mjs
```

`livesnap_hero.js` projects and captures native hero scalars and identity links.
It preserves active and parked polymorph attributes, all 30 gain slots, signed
rank history, skills, spells, historical room slots and equipment aliases.
Birthday belongs to `game.ubirthday`; live chameleon state belongs to
`game.youmonst.cham`. Sparse or absent fields that C zero-initializes are
expanded on capture without writing them into the live game.

All 13 groups pass on Node 25.6.0. Nine use the two official external records
and focused field controls. Four cover three real games and a separate owner
check: 46 fixed keys, 14 command boundaries and 22 capture calls preserve
gameplay state, screens and RNG. Actual producers include equipment transfers,
Tourist starting money, level gains, rank history and vampire polymorph.
The first reviewed capture failed all 22 live calls; that correction is why
the maintained suite includes live owners as well as external records.

This is a partial hero component. Properties, appearance, punishment glyphs,
hero extension state, full entity/level allocation and presentation still need
integration. Native int64 values beyond exact Number precision reject explicitly.

```sh
node tools/phase2-structure-test.mjs
```

`livesnap_structure.js` allocates one native object or monster instance per
semantic ID, then links inventory, containment, processing chains, independent
floor piles and occupancy. Room and door projection preserves subroom and
resident identities, native room slots and their separately cached numbers.
It never calls gameplay creation, placement or level-arrival functions.

All seven groups pass on Node 25.6.0 with restricted reads and no string code
generation. They cover both external examples, distinct floor/pile order,
shared room links, a referenced steed excluded from occupancy, and malformed
identity/pile controls. Three captures during actual weapon drop/pickup leave
native fields, prototype identity, screens and RNG unchanged. NFS receipt:
`p2ref/js-checks/structure-current-result.json`.

These are detached allocation and structure passes. Full object/monster
bodies, terrain and memory, remaining level entities and root installation
are still required. Worm-bearing levels reject until their segment owner is
projected; ID-only entities are never installed as a playable game.
