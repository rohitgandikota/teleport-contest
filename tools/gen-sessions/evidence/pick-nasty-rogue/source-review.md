# Verified source gap

On fixed c88, `pick_nasty` retries unconditionally on the Rogue level. C `wizard.c:538-581` retries once only when the first selected monster's default symbol is outside ASCII `A` through `Z`. C tests the original selection before difficulty, genocide, or Gehennom demotion. It does not keep rolling until an uppercase monster is found.

`monsym(ptr)` is `def_monsyms[ptr->mlet].sym`. The numeric `mlet`, current displayed glyph, `rogue_syms`, and user `ROGUESYMBOLS` settings are not substitutes. Fixed JS already has the canonical character table in `drawing_data.js`; no new helper is needed. Its current `sym` variable is unused, and the comment that Rogue entry is unreachable is contradicted by maintained keyboard fixtures.

The data-only comparison in `review/source-checks.json` checks the complete ordered 44-entry nasty table, all 60 default class symbols, all 67 enabled growth pairs, and the three relevant generation/vital flags. Of the 44 first selections, 27 have uppercase default symbols: C consumes one owner roll on Rogue, while current JS consumes two. The other 17 first selections consume two in both. Off Rogue, both consume one. These are source-derived table results, not executed state controls or measured gameplay outcomes.

# Complete owner and caller contracts

The complete C/JS `pick_nasty`, `big_to_little`, `select_newcham_form`, `nasty`, `accept_newcham_form`, and `newcham` were read. `source-pins.json` records exact full-file and read-range hashes, and distinguishes full owners from contract slices.

After the optional retry, C tries one growth-table demotion if the selected type is genocided, at or above a positive difficulty cap, or inappropriate for the current Gehennom status. `big_to_little` takes the first matching adult entry. It does not walk a chain. The alternate must be different, not genocided, and must not start with `baby ` or end in ` hatchling`, ` pup`, or ` cub`. A rejected alternate leaves the original selection in place. Current JS preserves that ordering for the generated canonical data. The existing name fallback and null guards are not evidence that malformed states match C. No demotion rewrite is proposed.

`select_newcham_form` calls this owner for sandestins when `rn2(7)` is nonzero, using Archon difficulty minus one, currently 25. Doppelgangers call it when `rn2(7)` is zero, using jabberwock difficulty minus one, currently 17. Chameleons, vampires, and ordinary armor choices use different paths. The optional monster-control prompt runs after these draws. Therefore a controlled replacement can conceal the selected form but does not undo a wrong draw.

`newcham` is a separate bounded caller. It rejects invalid forms and, on its first five attempts, rejects lowercase default symbols on Rogue. Those retries cannot justify an unconditional retry inside `pick_nasty`. Acceptance, gender, HP, light, equipment, map updates, and later fear handling follow selection. We read the complete owner to account for downstream output changes, without proposing changes there.

The other immediate caller, `nasty`, can filter and retry selections, place monsters, fall back after failed creation, change the cap, and consume later delay rolls. Its entry sometimes delegates to `msummon` in Gehennom. `mcast_summon_mons` and the `intervene` callsite establish both entrances. This packet does not audit or change the full intervention/countdown owner, which belongs to Euclid, or claim that the complete summoning implementation is closed.

# Actual keyboard producers

C/JS `create_particular_parse`, `create_particular_creation`, `create_particular`, and `wiz_genesis` were read completely. Ctrl-G is the real wizard command, not an injected game-state call. The parser supports `sleeping peaceful sandestin`. Sandestin is a nonunique shapeshifter. Specified creation passes its monster record to `makemon`; the relevant creation contract sets `cham` and invokes `newcham(null)` before inventory completion. Only after `makemon` returns does the command apply the requested peaceful and sleeping state. Those modifiers therefore do not suppress initial selection. They reduce later activity but are not a guarantee against all later shape changes. The command temporarily disables automatic monster generation while it runs and restores the previous flag.

Shape protection blocks initial shape changing. The proposed pauper/nudist, pet-free Wizard setup carries no ring; a future passive observation must still assert the actual protection and `monpolycontrol` values. No claimed producer condition is inferred solely from the requested text.

Ctrl-V dispatches `wiz_level_tele` to `level_tele`. The full level-teleport owner and name resolver were read. `lev_by_name` strips `the ` and ` level`, finds the `rogue` special level, and permits the wizard to request an unvisited level in the branch. Dungeon initialization copies that special level into `rogue_level`; the predicate compares both dungeon and level, not depth or role. The maintained Rogue-mimic input gate passively checks this predicate after ordinary entry. The complete dungeon generator, all `makemon` terrain/placement paths, and unrelated teleport helpers are not audited here. Their required producer slices are pinned separately.

# Existing coverage and its limits

The bounded read-only census covers 13 related maintained recipes and 82 recorded cases. No replay was run. It found three tagged C `pick_nasty` calls: `hero-engulf-digestion` cases 3 and 7 each call through doppelganger substitution at step 93; `vamp-stone-reversion` case 1 creates a sandestin and calls at step 100. These are ordinary off-Rogue producer evidence. Their first selections are table indices 18 and 9, respectively. They do not demonstrate the Rogue uppercase branch.

Maintained Rogue-symbol and Rogue-mimic fixtures establish actual named-level entry but contain no tagged `pick_nasty` calls. Demon/were summoning fixtures use other selection paths and do not cover this owner. `rn2(44)` from corridor generation or general monster selection was not counted as `pick_nasty` evidence.

The existing initial-shape input gate observes real creation and control prompts. The shape-selection and polymorph-selector state gates also use constructed state and RNG initialization. In particular, the Rogue five-rejection test directly assigns `game.rogue_level` and controls forms; it tests the outer `newcham` loop, not ordinary reach of this owner. These tests were read, not rerun.

The coverage report records older metadata limitations without repairing them: the vampire-shape-selection raw lacks an explicit `source` field, and three inspected recipe/raw pairs differ in some input field presence or value. They remain historical references, not strict preflight evidence for new inputs. All inspected raw key arrays match their own stored moves. This is not a full960 coverage census.

# Proposed future scope

After ordinary reach and parent C confirmation, the expected implementation scope is the condition inside `pick_nasty` and one import of the existing default-symbol table in `wizard.js`. Preserve the one-retry limit, first-selection timing, demotion behavior, and caller contracts. No change to `intervene`, countdown, `nasty`, shape selection, monster data, generation, or display symbols is proposed.

No candidate exists. No new game, constructed owner execution, RNG injection, C recording, or native comparison was performed. A real uppercase-first Rogue invocation remains the decisive missing evidence. The three-case plan is explicitly unexecuted.
