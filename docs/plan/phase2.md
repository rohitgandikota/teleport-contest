# Phase Two implementation

Phase One is closed. The official anchor is
`e036e6c0350a61c5ee04d01756c0f50356e9f2e9`; keep it in Git ancestry.
The integrated kit is `65d54696c5998f9355fcf9c9fe319d6fb3d17c97`, and the
C reference is `f08b2abe387955a52602b0e2e9495f402bd9b703` with ten recorder
patches. The existing NFS binary and maintained recordings retain the earlier
nine-patch build; patch 010 changes pointer diagnostics. The normative contracts
are in `phase2/`.

## Implementation order and checks

1. Integrate the official kit and declare `js` as the shipping source directory.
   Check supplied files against upstream, JavaScript and shell syntax, JSON,
   the source manifest and preserved anchor ancestry. This changes the reference
   and tooling, not gameplay. The required root adapter now exposes base play.
2. Drive one running game through the root `phase2-adapter.mjs`. Mark actual
   command boundaries in the command reader. Return structured terminal cells,
   cursor, core RNG calls and every animation frame. Test prefixes, counts,
   prompts, terminal transitions and sequential sessions in one module graph.
   The public adapter and its driver in `js/phase2_session.js` pass 285 observations
   and nine complete animation frames against the existing bulk driver, both
   locally and under Node 25.6.0 on NFS, published as `c8494c9f`. Its command/count/prefix markers are
   explicit in the input reader. The root adapter also preserves all 1,296
   maintained new-C boundaries, including six animation frames, and supports
   traditional save-and-exit followed by restore in the same module graph.
   Public export assembles validated native records. Public fresh import now
   installs the complete native state, module closures, vision and saved glyph
   buffer without replay or RNG. Ordinary missing glyph buffers now reconstruct
   from native owners; hallucinated imports still require a saved list.
   Undo/redo now use the same
   detached state owners, as described in step 5.
   A separate host bootstrap now creates windows and module definitions without
   gameplay, input reads, storage access or RNG. Eleven groups pass on Node 25;
   four ordinary startup controls preserve their complete observations.
3. Port updated C behavior in its existing owners, including generated data.
   Record new C cases on NFS and compare complete observations. Preserve old
   recordings as historical evidence; intentional upstream changes are not
   regressions against Phase Two. Version data and the new Meat room now
   match 62 and 129 native boundaries respectively. The banner, version and
   theme-table generators reproduce the actual patched reference build.
   Six fixed ability cases add 843 exact boundaries after correcting menu
   search counts and polymorphed maximum HP on level gain. The combined
   1,296-boundary set passes under restricted Node 25 and the timeout gate.
   Wizard intrinsic grants now use native intrinsic words, preserving equipment
   effects independently. Four missing native timeout slots now expire in the
   canonical loop. All 23 focused groups, nine selected suites and the timeout
   gate pass, including all 1,296 C boundaries. These new private-state checks
   follow C source; they do not add independent C recordings or improve the
   already-matching screen fixture.
   Patch 007's tty inventory capabilities now appear in the options menu.
   The preference, mode setter, disabled-mode label and version formatter
   use their native owners. Eighteen independent C cases add 223 boundaries;
   six fresh public imports preserve the saved preferences. The combined
   3,881-boundary corpus and all 17 selected suites pass on restricted Node 25.
   Native context actions, menu-style yes/no queries and container destination
   selection now match the current C owners. Patch 008's apple feedback also
   uses the native UNIX branch. Twenty more independently recorded cases add
   1,100 exact boundaries and 68,235 RNG calls; all 4,981 maintained boundaries
   and 20 selected suites pass under restricted Node 25. The 134 query controls
   preserve queued answers and C's response-array identity distinction.
   Bones monsters now restart with C's zero movement budget, and a vault
   guard moved off-map no longer triggers an invalid repaint. Regenerated
   data files follow the pinned C text. Five maintained cases add 532 exact
   boundaries; all 21 selected suites and 5,513 maintained boundaries pass
   on restricted Node 25. The unchanged 44 public recipes recover 158 screens
   without losing matching screens, cursors, RNG slices or animation batches.
   Medusa variant one's first jellyfish now uses C's (3,2) coordinate. Its
   unchanged 366-boundary tour becomes exact, including 69,270 RNG calls.
   All 5,879 maintained C boundaries pass. The 44-recipe study reaches 40
   exact cases and matches every RNG slice, cursor and animation frame.
   Embedded C data now uses a small generated update module over the original
   unchanged assets. All 893,502 bytes across 18 files and the rumor-offset
   table match the current C files and the previous published exports.
   A separate explicit-path wizard help recording passes all 230 boundaries;
   it changes only configfile_path and does not replace the original failing
   recording. The maintained C corpus now contains 6,109 exact boundaries.
   Configuration diagnostics now retain native line context and wait for
   Return before gameplay. Duplicate options use native alias wording, and
   duplicate playmode values preserve the first occurrence. Fourteen C cases
   add 308 exact boundaries, including continued and long lines. The maintained
   corpus now has 6,417 boundaries; startup, import, undo and all 44 public
   recipes preserve their previous passing observations.
   Monk locate and three Tourist levels now follow the updated Lua scripts.
   The real reference Lua interpreter regenerates exactly 26 changed Tourist
   quest messages. Ten native cases add 362 matching boundaries; all 6,779
   maintained boundaries pass in their established fixture groups. Five fresh
   quest imports preserve the complete state and subsequent observations.
   A broader single-process fixture order exposed a picker callback surviving
   an interrupted game. Fresh hosts now reset the four picker globals; the
   same 6,417-boundary order passes. New-game and fresh-import continuations
   after an interrupted targeting prompt match independently started play.
   The tutorial's drop hint follows the current command binding. Ludios adds
   five monster-generation exclusions, kept in C's prepend order through saves.
   Six independent C cases pass all 1,372 boundaries; the maintained corpus
   reaches 8,151. The composed update passes 26 restricted Node 25 checks,
   including native playback, binding/exclusion controls, fresh imports and undo.
   A fixed Monk continuation adds 157 matching boundaries, including three pool
   conversions and a repeated 64-boundary prefix. The corpus now contains 8,308
   recorded boundaries, and all six quest import continuations pass.
4. Implement complete portable Livesnap export and import using `FIELDS.md`,
   its schema, authority rules and RNG-free derivation order. Check external
   reference imports as well as round trips. Input replay is not a save format.
   `js/livesnap.js` now provides the detached document, entity-identity and
   exact ISAAC codec. Eighteen focused groups pass on Node 25.6.0, including
   the two official external records. Native projection now covers hero
   scalars/links, history, bubbles, entity bodies, ownership, terrain and map
   memory. All 68 raw property triples now round trip independently, including
   overlapping timer slots. Seven property groups pass under Node 25, with 29
   reinstalls preserving 89 observations and all RNG contexts. The world
   component passes 16 groups, including four exact map restarts.
   Remaining level entity/queue projection now passes eight groups, including
   five reinstalls through actual lamp and fire-trap play. Retained-level paging,
   global/context state,
   authority checks and complete installation remain unfinished.
   Per-dungeon theme scripts now retain the alignment order actually used by
   temple generation, independently of core and special-level scripts. Three
   focused checks and all 453 C boundaries pass under restricted Node 25.
   Dungeon topology and level overview now pass eight groups on Node 25,
   including both external records and ordinary base state. Five topology
   reinstalls preserve 41 following observations. Progress and egg knowledge
   now use native quest, artifact, vitality, oracle and killer owners. Six groups
   pass on restricted Node 25, including three reinstalls preserving 16 following
   observations and all 1,296 C boundaries. Identity, time, player setup and
   all 92 gameplay option fields pass eleven groups on restricted Node 25,
   including all six key layouts, exact branch-counter composition, three
   reinstalls and all 1,296 C boundaries. Object knowledge and both appearance
   tables now pass eight groups under restricted Node 25, including native
   discovery/price/fruit producers and five reinstalls preserving 20 following
   observations. Script callbacks and process readiness now pass eight groups
   under restricted Node 25, including actual native consumers and disk reload.
   Fresh core initialization resets tutorial gates; continuous restoration
   retains them. Command context now passes ten groups under restricted Node 25,
   with actual lock, engraving, meal and repeat consumers. Five reinstalls
   preserve 18 following observations and all RNG contexts. Pending extension
   transfer representation, tutorial state and retained-level paging still need
   completion before full installation.
   Ordinary level restoration now preserves native chain order, timestamps,
   pet hunger and shop residency. Ten groups pass on restricted Node 25,
   including three real cases with all 15 pre-change stream hashes retained,
   all 1,296 C boundaries and traditional save paths. The retained-level bridge
   now passes nine groups under restricted Node 25. It keeps inactive owners
   dormant until actual getlev, with two inactive timer levels and three
   ordinary route pairs preserving 36 observations and 15 pinned stream hashes.
   Full state assembly still owns hero, context, scripts, tutorial, presentation
   and active bubble installation.
   Gameplay assembly now composes the hero and other native owners, with five
   aggregate and six hero groups passing. Tutorial suspension and hunger now
   pass eight groups and two new independent C cases. All 12 selected component
   suites, all 3,658 maintained C boundaries and the seven-fixture timeout gate
   pass on Node 25. The supplied records round trip exactly; the ordinary-base
   comparison documents its two unused zero-glyph differences in the test.
   Full session import still needs presentation, module closures and installation.
   Presentation now passes ten groups on Node 25, including both external
   records, 23 reinstalls, eight hallucinated boundaries and 52 unchanged
   observations. All 3,658 C boundaries remain exact. The component rebuilds
   saved drawn glyphs without RNG; absent drawn lists still require the full
   importer's derivation path, along with fresh host and vision initialization.
   Public export now passes six end-to-end groups on Node 25, including actual
   tutorial suspension/exit and live Quendor closure maps and retained levels.
   All 14 selected suites, all 3,658 C boundaries and the seven-fixture timeout
   gate pass. The base reference differs only in the two documented unused
   punishment glyphs. Export does not mutate gameplay, display or RNG. Pending
   extension transfers still lack a registered landing/message wire owner.
   Engravings retain arbitrary recoverable prefixes and independent byte
   offsets, with eight groups and four live reinstalls passing on Node 25.
   Ordinary imports without a drawn map now share pure display decisions with
   gameplay. Missing presentation uses neutral schema defaults. Supplied lists,
   including empty and hallucinated lists, remain authoritative. Reconstruction
   changes no gameplay knowledge and consumes no RNG. Eleven composed suites,
   including 129 checks across eight ordinary views, and four final restricted
   checks pass. All 44 public recipes retain their prior exact comparisons.
   Hallucination without historical glyphs remains unsupported; an ordinary
   reconstructed import exports its actual list rather than preserving null.
5. Capture command-boundary state for undo and redo. Share state ownership with
   Livesnap, retain exactly the configured window and test counts, canceled
   extended commands, disabled undo, branches and conduct. Restores must use no
   gameplay or RNG. Measure capture cost, restore cost and retained memory.
   History now captures detached semantic owners and shares unchanged values
   across adjacent points. Restore unwinds the active reader, installs those
   owners and restores the exact settled display without replay or RNG. It
   retains exactly the configured move window, including free commands and
   moves made with undo disabled. Raw controls and extended commands preserve
   canceled prompts, redo tails and the specified branch conduct.
   Nine undo groups, 218 integration checks and 25 deferred-transfer checks
   pass on restricted Node 25. A real seven-level route passes 85 checks for
   ownership, timers, retained memory and exact continuation after undo/redo.
   The original 832-key world tour preserves all 833 C boundaries. Export and
   fresh import at key 693 preserve the remaining 139 complete observations.
   Native save encoding now keeps undefined map memory distinct from null;
   imported blindness reads canonical properties. Pending transfer state has
   an internal history owner, but its public wire representation is unresolved.
   Public export still validates the full document; internal capture avoids
   JSON conversion. All 5,879 maintained C boundaries pass. This establishes
   tested correctness and session completion, not full performance credit.
6. Load configured extension sources dynamically in memory. Implement the
   generic API and lifecycle, then validate Quendor through that API. Test
   module identity, saved state and undo; do not hardcode its puzzles.
   `js/extensions.js` and `js/extension-loader.js` implement metadata,
   selection rules, JSON state, listener dispatch and source loading. Their
   117 component checks pass on Node 25.6.0 in the restricted runtime. The
   selector now uses native menus at both startup prompts, with 44 menu and
   109 startup/RC checks passing, including the complete official Quendor
   selector page. Selected modules now install into actual startup, and all
   five Quendor level builders run through native generation. Public branch
   entry and the first lever match the supplied 2,557-call RNG prefix and all
   five animation frames in each enabled game.
   Exact/random teleport and deferred transfer now reuse native placement,
   ball/trap effects, level reload, pet migration and arrival listeners.
   Twenty-five focused groups, nine selected suites and the timeout gate pass
   on Node 25, including all 1,296 C boundaries. The official prefix remains
   unchanged. A transfer scheduled after a free command remains pending at
   input, so its State representation is still an explicit integration gap.
   Native command, movement
   and completed-turn hooks now run; map/actor operations and reflections pass
   49 groups, including actual Quendor callbacks and native level travel.
   Owned monster `take`, `anger` and `flee` now reuse native inventory and
   attitude/flight owners. Twenty-one focused cases and three ordinary controls
   pass. Remembered landmark cleanup repairs 11 Quendor combat screens; the
   full continuation reaches 85/85 exact screens and 1,163/1,163 RNG calls
   after resolving reflected glyph colors at the destination. Eighteen focused
   color controls and the unchanged strict C continuation pass.
   Rectangle permutation now passes 26 controls, including all six refusal
   reasons and coordinate-owner identity checks. Floor-object movement, monster
   shoves, hero hurtling and floating landings pass 24 controls under restricted
   Node 25, including constructed unchanged Guardian callbacks. All 1,296 C
   boundaries and the original 59-key prefix remain exact. Further hooks,
   teleport, cross-level transfer and module saves
   remain unfinished; static import
   cycles are an explicit loader limitation.

Run the worked example and additional source-derived cases under the declared
runtime filesystem sandbox. Use Node 25.6.0 for judge-equivalent verification.
The example is unscored and cannot establish complete correctness. Track the
four scoring components separately and report observed limitations.

## Reference build and storage

The new C recorder is built on tokyo under
`/share/NFS/u/rohit/research/contest/p2ref`. Its executable is
`kit/nethack-c/recorder/install/games/lib/nethackdir/nethack`, SHA-256
`7ac7f0046f0c76450a3d0dc91f4bf405ea05c132b2abe7bb9d03cd78f9d3f919`.
The private toolchain uses extracted packages, no system installation, and
the build uses two CPUs. The first three native smoke cases cover 20 input
boundaries. Command/count cases match all 12 screens, cursors and RNG slices;
name entry has seven old-banner differences, with its cursor and RNG exact.
Compact receipts are in `.cache/restart-20261122/phase2-reference-nfs/`.
The pinned Node runtime is `p2ref/node-v25.6.0-linux-x64/bin/node`, verified
against the official archive checksum. Focused source checks use the reusable
`p2ref/js-checks/` directory, with only one maintained recording recipe.
Keep reference builds and large recording jobs on NFS. Copy only compact
results and maintained fixtures needed for an active check.

## Publication

Commit each verified checkpoint and push it immediately to `origin/main`.
Check the committed delta with `phase2/score-diff.mjs` against the official
anchor. Readability and a small, direct implementation are scoring criteria.
Do not claim a leaderboard change until the official result scores that commit.
The live Phase Two feed is `/leaderboard/phase2/data.json`. Its Nov 29
21:14 UTC snapshot scores c5291390: 43.08 correctness and 29.71 total,
third among three eligible scored teams. Component points are Base 21.72,
Livesnap 8.34, Undo 0.58 and Extensions 12.44, each out of 25. Maintainability
is 68.98%, including the provisional 25/50 readability assumption. Subsequent
checkpoints, including 9a45cc01's undo implementation, await an official result.

The latest official-site check confirms that Phase Two is open and the release
branch still points to the integrated kit. The judge checks new default-branch
revisions every eight hours. The final push deadline is 7pm Eastern on
December 31, 2026. The ordinary leaderboard page now presents Phase Two;
the old `/leaderboard/data.json` still serves Phase One and must not be used
to describe the current table. Follow the current kit and homepage over the
original May announcement's older schedule.
