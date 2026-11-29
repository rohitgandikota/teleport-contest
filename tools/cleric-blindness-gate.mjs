// Validate tracked C/input/source evidence before importing any gameplay module.
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync, existsSync} from 'node:fs';
import {createHash} from 'node:crypto';

assert.ok(process.argv.length <= 3 && (process.argv[2] === undefined
    || (process.argv[2] && !process.argv[2].startsWith('-'))),
    'usage: cleric-blindness-gate.mjs [new-compact-report.json]; no selectors');
const target = process.argv[2];
assert.ok(!target || !existsSync(target), 'report path must be new');
const repo = new URL('../', import.meta.url);
const evidence = new URL('gen-sessions/evidence/cleric-blindness/', import.meta.url);
const sha = data => createHash('sha256').update(data).digest('hex');
const pinnedBytes = readFileSync(new URL('pins.json', evidence));
assert.equal(sha(pinnedBytes), '710f3a95393482572affd14f58f81946302466cf4926a7d399c9c25e7ca97f86');
const pins = JSON.parse(pinnedBytes);
for (const [name, expected] of Object.entries(pins.evidence))
    assert.equal(sha(readFileSync(new URL(name, evidence))), expected, 'tracked evidence ' + name);
for (const [name, expected] of Object.entries(pins.shared))
    assert.equal(sha(readFileSync(new URL(name, repo))), expected, 'maintained data helper ' + name);
const {preflight} = await import('./gen-sessions/evidence/cleric-blindness/preflight.mjs');
const {recipe, input, predictions, menuInput, sites, raw, proof} = preflight(repo);
const readEvidence = name => JSON.parse(readFileSync(new URL(name, evidence)));
const expectedCases = readEvidence('expected-cases.json');
const expectedNative = readEvidence('candidate-native.json');
const baselineNative = readEvidence('baseline-native.json');
const expectedNegatives = readFileSync(new URL('negative-hashes.json', evidence));
const saved = new Map();
const save = (name, value) => saved.set(name, Buffer.from(JSON.stringify(value, null, 2) + '\n'));
const bytes = name => saved.get(name);
const nativeResults = [];

// Live module binding is read by each passive callback, never cached across resets.
const {runSegment} = await import('../js/jsmain.js');
const {InMemoryStorage} = await import('../js/storage.js');
const state = await import('../js/gstate.js');
const {getRngLog, rngLogLength} = await import('../js/rng.js');
const {TIMEOUT, W_ARM, W_RINGL, W_TOOL} = await import('../js/const.js');
const {ONAMES} = await import('../js/objects_data.js');
const {outputs, hashes, hash, deferred} = await import('./gen-sessions/evidence/cleric-blindness/observe.mjs');
const {decodeScreen, renderCell} = await import('../frozen/screen-decode.mjs');
const {compareSegment} = await import('./gen-sessions/evidence/cleric-blindness/compare-native.mjs');
assert.equal(TIMEOUT, 0xffffff);
assert.deepEqual([ONAMES.RIN_REGENERATION, ONAMES.GRAY_DRAGON_SCALE_MAIL,
    ONAMES.BLINDFOLD, ONAMES.POT_BLINDNESS], [179, 101, 233, 300]);

// Preserve raw field absence and present-undefined separately from derived predicates.
function pick(object, keys) {
    const result = {_absent: [], _undefined: []};
    for (const key of keys) {
        if (!object || !Object.hasOwn(object, key)) result._absent.push(key);
        else if (object[key] === undefined) result._undefined.push(key);
        else result[key] = object[key];
    }
    return result;
}
const item = object => object ? pick(object,
    ['o_id', 'otyp', 'invlet', 'quan', 'spe', 'blessed', 'cursed', 'owornmask', 'where']) : null;
function snapshot(g, step, rngIndex = rngLogLength() - 1) {
    const u = g?.u;
    return {step, rngIndex, turn: g?.moves, topline: g?._toplines,
        phase: pick(g, ['multi', 'multi_reason', '_toplin', '_pending_message', '_in_more']),
        occupation: typeof g?.occupation === 'function' ? g.occupation.name : g?.occupation,
        wizard: g?.wizard, debugMongen: g?.iflags?.debug_mongen,
        role: g?.urole?.name?.m, race: g?.urace?.noun,
        hero: pick(u, ['ulevel', 'uhp', 'uhpmax', 'ux', 'uy', 'umonnum', 'umonster',
            'mtimedone', 'ublind', 'usleep', 'uswallow', 'umortality']),
        intrinsic: pick(u?.intrinsic, ['HBlinded', 'HAntimagic', 'HHalf_spell_damage',
            'HRegeneration', 'HConfusion', 'HHallucination']),
        extrinsic: pick(u?.uprops, ['BLINDED', 'ANTIMAGIC', 'HALF_SPDAM', 'REGENERATION']),
        blocked: pick(u?.blocked, ['BLINDED']),
        slots: {armor: item(u?.uarm), left: item(u?.uleft), blindfold: item(u?.ublindf)},
        inventory: (g?.invent || []).map(item), lastinvnr: g?.lastinvnr,
        monsters: (g?.level?.monsters || []).map(m => ({
            ...pick(m, ['m_id', 'mnum', 'm_lev', 'mhp', 'mhpmax', 'mx', 'my', 'mux', 'muy',
                'mpeaceful', 'mtame', 'msleeping', 'mcan', 'mconf', 'mcanmove', 'mfrozen',
                'mspec_used', 'seen_resistance', 'movement']),
            attacks: m.data?.mattk?.map(a => [...a]),
            couldSeeBits: g?.viz_array?.[m.my]?.[m.mx],
        })), gameover: !!g?.program_state?.gameover};
}
const clerics = s => (s?.monsters || []).filter(m => m.mhp > 0
    && m.attacks?.some(a => a[0] === 255 && a[1] === 240));
const timer = s => (s?.intrinsic.HBlinded | 0) & TIMEOUT;
const human30 = s => s?.role === 'Wizard' && s?.race === 'human'
    && s.hero.ulevel === 30 && s.hero.uhp > 0 && s.hero.umonnum === s.hero.umonster;
const equipped = s => s?.slots.armor?.otyp === ONAMES.GRAY_DRAGON_SCALE_MAIL
    && !!(s.slots.armor.owornmask & W_ARM) && s.slots.left?.otyp === ONAMES.RIN_REGENERATION
    && !!(s.slots.left.owornmask & W_RINGL)
    && !!(s.intrinsic.HAntimagic || s.extrinsic.ANTIMAGIC)
    && !(s.intrinsic.HHalf_spell_damage || s.extrinsic.HALF_SPDAM);
function blindnessMode(s, index) {
    if (!s || s.blocked.BLINDED) return false;
    if (index === 0) return !s.intrinsic.HBlinded && !!s.hero.ublind
        && s.slots.blindfold?.otyp === ONAMES.BLINDFOLD
        && !!(s.slots.blindfold.owornmask & W_TOOL);
    if (index === 1) return timer(s) > 0 && !s.slots.blindfold && !!s.hero.ublind;
    return !s.intrinsic.HBlinded && !s.slots.blindfold && !s.hero.ublind;
}
function castConditions(s, chain, value) {
    const live = clerics(s), m = live[0];
    return {
        soleAcolyte: live.length === 1 && m?.mnum === 375
            && m.attacks.filter(a => a[0] === 255 && a[1] === 240).length === 1,
        level7: m?.m_lev === 7,
        hostileAwakeMobile: !!m && !m.mpeaceful && !m.mtame && !m.msleeping
            && !!m.mcanmove && !m.mfrozen,
        ready: !!m && !m.mcan && !m.mconf && m.mspec_used === 0,
        visibility: !!(m?.couldSeeBits & 1),
        foundHero: !!m && m.mux === s.hero.ux && m.muy === s.hero.uy,
        adjacent: !!m && Math.max(Math.abs(m.mx - s.hero.ux), Math.abs(m.my - s.hero.uy)) <= 1,
        attackingCaller: chain.includes('mattacku'),
        roll6: value === 6,
        humanAndEquipment: human30(s) && equipped(s),
        generationSuppressed: s.debugMongen === true,
    };
}
const reports = [];
for (const [index, part] of recipe.segments.entries()) {
    const row = {index, name: part.name, checks: [], modes: {}, draws: [], fumbles: []};
    const states = [], windows = predictions[index].windows;
    const checkpoints = new Set(windows.filter(w => !w.stage.startsWith('wait-'))
        .flatMap(w => [w.fromInput, w.fromInput + 1, w.toInputExclusive]));
    let step = -1, pending = null, observed, plain, delayed;
    const check = (category, name, fn) => {
        try { fn(); row.checks.push({category, name, pass: true}); }
        catch (e) { row.checks.push({category, name, pass: false, error: e.message}); }
    };
    function captureEffect(g, kind, rngIndex) {
        if (!pending?.fumble) return;
        const h = g?.u?.intrinsic?.HBlinded, reason = g?.multi_reason;
        const changedBlind = h !== pending.fumble.state.intrinsic.HBlinded;
        const paralyzed = reason === 'paralyzed by a monster' && g.multi < 0;
        const message = g?._toplines;
        const spellMessage = /Scales cover your|stiffen briefly|frozen in place/.test(message || '')
            && message !== pending.fumble.state.topline;
        if (!changedBlind && !paralyzed && !spellMessage) return;
        const signature = JSON.stringify([h, reason, g?.multi, message]);
        if (pending.effects.some(e => e.signature === signature)) return;
        // Only first evidence for each effect type is needed; no stream or map dump.
        const effectType = changedBlind ? 'blindness-change' : paralyzed ? 'paralysis-state' : 'spell-message';
        if (pending.effects.some(e => e.effectType === effectType)) return;
        pending.effects.push({kind, effectType, signature, state: snapshot(g, step, rngIndex)});
    }
    const prior = Object.fromEntries(['__step_snapshot', '__rng_probe_at'].map(k =>
        [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
    try {
        globalThis.__step_snapshot = {step: '*', cb(g, n) {
            step = n;
            captureEffect(g, 'boundary', rngLogLength() - 1);
            states.push(snapshot(g, n));
        }};
        globalThis.__rng_probe_at = {
            get at() { return rngLogLength() - 1; },
            cb(logIndex) {
                const g = state.game;
                captureEffect(g, 'post-rn2', logIndex);
                const entry = getRngLog()[logIndex];
                const match = /^rn2\((\d+)\)=(\d+)$/.exec(entry || '');
                if (!match) return;
                const stack = new Error().stack || '';
                const site = stack.match(/at (choose_monster_spell|castmu) \([^\n]*\/mcastu\.js:(\d+):\d+\)/);
                if (!site) return;
                const owner = site[1], line = Number(site[2]);
                if (!sites.some(s => s.owner === owner && s.line === line)) return;
                const chain = ['choose_monster_spell', 'castmu', 'mattacku', 'dochug', 'dochugw', 'm_move']
                    .filter(name => new RegExp('at (?:async )?' + name + ' \\(').test(stack));
                const s = snapshot(g, step, logIndex), live = clerics(s);
                const value = Number(match[2]);
                const record = {step, logIndex, entry, owner, line, chain, value,
                    casterId: live.length === 1 ? live[0].m_id : null, state: s};
                if (owner === 'choose_monster_spell') {
                    if (pending) pending.closedByNextSelector = logIndex;
                    pending = {...record, conditions: castConditions(s, chain, value), effects: []};
                    row.draws.push(pending);
                } else {
                    row.fumbles.push(record);
                    if (pending && !pending.fumble && pending.casterId !== null
                        && pending.casterId === record.casterId && pending.state.turn === s.turn
                        && pending.chain.includes('mattacku') === chain.includes('mattacku'))
                        pending.fumble = record;
                }
            },
        };
        observed = outputs(await runSegment({...part, storage: new InMemoryStorage()}));
        row.modes.observed = {hashes: hashes(observed)};
    } catch (error) { row.modes.observed = {error: error.stack}; }
    finally {
        for (const [key, descriptor] of Object.entries(prior)) {
            if (descriptor) Object.defineProperty(globalThis, key, descriptor);
            else delete globalThis[key];
        }
    }
    check('neutrality', 'observer descriptors restored', () => {
        for (const [key, descriptor] of Object.entries(prior))
            assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis, key), descriptor);
    });
    try {
        plain = outputs(await runSegment({...part, storage: new InMemoryStorage()}));
        row.modes.plain = {hashes: hashes(plain)};
    } catch (error) { row.modes.plain = {error: error.stack}; }
    try {
        delayed = await deferred(part);
        row.modes.deferred = {hashes: hashes(delayed), exhaustedAllKeys: true};
    } catch (error) { row.modes.deferred = {error: error.stack}; }
    for (const [name, output] of [['observed', observed], ['plain', plain], ['deferred', delayed]]) {
        check('completion', `${name} output exists`, () => assert.ok(output));
        check('completion', `${name} all boundaries captured`, () => {
            for (const field of ['screens', 'cursors', 'slices', 'frames'])
                assert.equal(output?.[field].length, part.moves.length + 1, field);
        });
        check('completion', `${name} complete RNG slices`, () => {
            assert.ok(output); assert.deepEqual(output.slices.flat(), output.calls);
        });
    }
    check('neutrality', 'observed equals plain in all five streams', () => {
        assert.ok(observed && plain); assert.deepEqual(observed, plain);
    });
    check('neutrality', 'observed equals deferred in all five streams', () => {
        assert.ok(observed && delayed); assert.deepEqual(observed, delayed);
    });
    check('completion', 'deferred exhausted all input', () =>
        assert.equal(row.modes.deferred.exhaustedAllKeys, true));
    check('completion', 'observer captured every boundary', () =>
        assert.deepEqual(states.map(s => s.step), Array.from({length: part.moves.length + 1}, (_, i) => i)));

    const at = n => states.find(s => s.step === n);
    const end = stage => at(windows.find(w => w.stage === stage).afterBoundary);
    const modeStage = predictions[index].mode;
    row.checkpoints = states.filter(s => checkpoints.has(s.step));
    row.inputTransitions = windows.filter(w => !w.stage.startsWith('wait-')).map(w => ({
        stage: w.stage, from: w.fromInput, to: w.toInputExclusive,
        beforeStep: w.fromInput, promptStep: w.fromInput + 1, afterStep: w.toInputExclusive,
    }));
    // BEGIN authorized menu producer checks
    const menuStates = [menuInput.start, menuInput.commandEnterIndex + 1,
        menuInput.searchKeyIndex + 1, menuInput.searchAcceptedBoundary,
        menuInput.commitBoundary, menuInput.end].map(n => at(n));
    const menuTexts = observed ? observed.screens.slice(menuInput.start, menuInput.end + 1)
        .map((screen, n) => ({step: menuInput.start + n,
            lines: decodeScreen(screen).map(r => r.map(renderCell).join('').trimEnd())})) : [];
    row.menuProof = {input: menuInput, states: menuStates,
        snippets: menuTexts.map(s => ({step: s.step, lines: s.lines
            .map((text, y) => ({y, text})).filter(r =>
                /Booleans \(selecting|Search for:|debug_mongen|Set what options/.test(r.text))}))
            .filter(s => s.lines.length)};
    check('producer', 'actual full options menu and named search', () => {
        assert.ok(menuTexts.some(s => s.lines.some(t => t.includes('Booleans (selecting will toggle value):'))));
        assert.ok(menuTexts.some(s => s.lines.some(t => t.includes('Search for:'))));
        assert.ok(menuTexts.some(s => s.lines.some(t => t.includes('debug_mongen'))));
    });
    check('producer', 'menu search selects then commit toggles live debug_mongen on', () => {
        assert.notEqual(at(menuInput.start)?.debugMongen, true);
        assert.notEqual(at(menuInput.searchAcceptedBoundary)?.debugMongen, true);
        assert.equal(at(menuInput.commitBoundary)?.debugMongen, true);
        assert.equal(end('enable-mongen')?.debugMongen, true);
        assert.ok(menuTexts.some(s => s.lines.some(t => t.includes("'debug_mongen' option toggled on."))));
    });
    check('producer', 'full options command consumes no game turn', () => {
        assert.ok(at(menuInput.start)); assert.ok(end('enable-mongen'));
        assert.equal(at(menuInput.start).turn, end('enable-mongen').turn);
    });
    // END authorized menu producer checks
    const created = end('create-acolyte'), equippedState = end('wear-armor');
    check('producer', 'initial pauper inventory empty', () => {
        assert.deepEqual(at(0)?.inventory, []); assert.equal(at(0)?.lastinvnr, 51);
    });
    check('producer', 'actual human Wizard level30 after levelchange', () => assert.ok(human30(end('level30'))));
    check('producer', 'four actual wishes with fixed inventory letters', () => {
        for (const [j, type] of [179, 101, 233, 300].entries()) {
            const s = end(['wish-regen', 'wish-armor', 'wish-blindfold', 'wish-blindness'][j]);
            assert.equal(s?.inventory.length, j + 1);
            const o = s.inventory.find(o => o.invlet === 'abcd'[j]);
            assert.equal(o?.otyp, type); assert.equal(o?.quan, 1);
        }
    });
    check('producer', 'actual armor/ring slots and Antimagic, no Half_spell_damage', () => assert.ok(equipped(equippedState)));
    check('producer', 'actual requested blindness mode before creation', () => assert.ok(blindnessMode(end(modeStage), index)));
    check('producer', 'potion inventory and timed producer', () => {
        const s = end(modeStage);
        assert.ok(s);
        if (index === 1) {
            assert.ok(!s.inventory.some(o => o.otyp === ONAMES.POT_BLINDNESS));
            assert.ok(timer(s) >= 249 && timer(s) <= 449);
        } else assert.equal(s.inventory.filter(o => o.otyp === ONAMES.POT_BLINDNESS).length, 1);
    });
    check('producer', 'real create-monster prompt', () => {
        const w = windows.find(w => w.stage === 'create-acolyte');
        assert.ok(states.some(s => s.step >= w.fromInput && s.step <= w.toInputExclusive
            && /Create what kind of monster\?/.test(s.topline || '')));
    });
    check('producer', 'exactly one new acolyte with one AD_CLRC attack and level7', () => {
        const before = at(windows.find(w => w.stage === 'create-acolyte').fromInput);
        const ids = new Set(before?.monsters.map(m => m.m_id));
        const fresh = created?.monsters.filter(m => !ids.has(m.m_id));
        assert.equal(fresh?.length, 1); const m = fresh[0];
        assert.equal(m.mnum, 375); assert.equal(m.m_lev, 7);
        assert.equal(m.attacks.filter(a => a[0] === 255 && a[1] === 240).length, 1);
        assert.equal(clerics(created).length, 1);
        assert.ok(!m.mpeaceful && !m.mtame && !m.msleeping && m.mcanmove && !m.mfrozen);
    });
    check('producer', 'debug_mongen restored and no unrelated cleric', () => {
        assert.equal(created?.debugMongen, true);
        for (const s of states.filter(s => s.step >= windows.find(w => w.stage === 'create-acolyte').toInputExclusive)) {
            assert.equal(s.debugMongen, true);
            assert.ok(clerics(s).every(m => m.mnum === 375));
            assert.ok(clerics(s).length <= 1);
        }
    });
    check('producer', 'hero survives complete fixed suffix in human form', () => {
        assert.ok(human30(states.at(-1))); assert.equal(states.at(-1)?.gameover, false);
    });

    for (const draw of row.draws) {
        const f = draw.fumble, caster = f && clerics(f.state)[0];
        draw.conditions.fumblePaired = !!f && caster?.mspec_used === 3 && !caster?.mconf && f.value >= 20;
        draw.qualifiedCast = Object.values(draw.conditions).every(Boolean);
        draw.modeAtSelection = blindnessMode(draw.state, index);
        draw.modeThroughFumble = !!f && blindnessMode(f.state, index);
        const messageText = draw.effects.map(e => e.state.topline || '').join('\n');
        const blinded = draw.effects.some(e => timer(e.state) > timer(draw.state)
            && timer(e.state) >= 199 && timer(e.state) <= 200);
        const paralyzed = draw.effects.some(e => e.state.phase.multi_reason === 'paralyzed by a monster'
            && e.state.phase.multi < 0);
        draw.effect = {blindnessTransition: blinded, paralysisState: paralyzed,
            scalesMessage: /Scales cover your/.test(messageText),
            stiffenMessage: /stiffen briefly/.test(messageText)};
        draw.eligible = draw.qualifiedCast && draw.modeAtSelection && draw.modeThroughFumble;
        draw.normativeCMatch = index === 1
            ? paralyzed && draw.effect.stiffenMessage && !blinded && !draw.effect.scalesMessage
            : blinded && draw.effect.scalesMessage;
        draw.baselineFallbackObserved = paralyzed && draw.effect.stiffenMessage && !blinded;
        draw.disqualifiedBy = Object.entries(draw.conditions).filter(([, v]) => !v).map(([k]) => k);
        if (!draw.modeAtSelection) draw.disqualifiedBy.push('blindness-mode-at-selection');
        if (!draw.modeThroughFumble) draw.disqualifiedBy.push('blindness-mode-through-fumble');
    }
    const eligible = row.draws.filter(d => d.eligible);
    check('attribution', 'at least one actual ready directed nonfumbled cleric6 in requested mode', () => assert.ok(eligible.length > 0));
    check('attribution', 'all fumble events paired unambiguously', () =>
        assert.equal(row.draws.filter(d => d.fumble).length, row.fumbles.length));
    check('attribution', 'actual effect evidence exists for each eligible cast', () => {
        assert.ok(eligible.length > 0);
        assert.ok(eligible.every(d => d.normativeCMatch || d.baselineFallbackObserved));
    });
    check('C-contract', 'qualified effect agrees with complete C blindness eligibility', () => {
        assert.ok(eligible.length > 0);
        for (const d of eligible) assert.equal(d.normativeCMatch, true, `RNG ${d.logIndex}`);
    });
    if (index === 1) check('producer', 'timed blindness remains active through every eligible cast', () => {
        assert.ok(eligible.length > 0);
        for (const d of eligible) {
            assert.ok(timer(d.state) > 0 && timer(d.fumble.state) > 0);
            assert.ok(d.effects.every(e => timer(e.state) > 0));
        }
    });
    if (index === 2) check('attribution', 'first successful sighted6 produces blindness', () => {
        assert.ok(eligible[0]); assert.equal(eligible[0].normativeCMatch, true);
    });
    row.final = states.at(-1);
    row.stateTraceSHA256 = hash(states);
    row.boundaries = observed?.screens.length; row.calls = observed?.calls.length;
    row.frames = observed?.frames.flat().length;
    row.producerQualified = row.checks.filter(c => c.category === 'producer').every(c => c.pass);
    row.castQualified = eligible.length > 0;
    row.neutral = row.checks.filter(c => ['neutrality', 'completion'].includes(c.category)).every(c => c.pass);
    row.eligibleWindows = eligible.map(d => ({selector: d.logIndex, fumble: d.fumble.logIndex,
        step: d.step, turn: d.state.turn, casterId: d.casterId,
        intrinsicBefore: d.state.intrinsic.HBlinded, intrinsicAtFumble: d.fumble.state.intrinsic.HBlinded,
        effect: d.effect, normativeCMatch: d.normativeCMatch}));
    // Compact screen snippets, not raw serialized streams. Preserve physical feedback separately.
    if (observed) row.effectScreens = [...new Set(eligible.flatMap(d => d.effects
        .flatMap(e => [e.state.step, e.state.step + 1, e.state.step + 2])))]
        .filter(n => n >= 0 && n < observed.screens.length).map(n => ({step: n,
            text: decodeScreen(observed.screens[n]).slice(0, 3)
                .map(r => r.map(renderCell).join('').trimEnd()).join('\n')}));
    // Paired fumble state is already retained verbatim inside its selector group.
    row.fumbles = row.fumbles.map(f => {
        const parent = row.draws.find(d => d.fumble === f);
        return parent ? {logIndex: f.logIndex, step: f.step, entry: f.entry,
            pairedSelector: parent.logIndex} : f;
    });
    // Reuse the fresh observed run for complete native comparison; no extra replay.
    if (observed) nativeResults.push(compareSegment(index, raw.segments[index], observed));
    reports.push(row); save(`review/case-${index}.json`, row);
    console.log(JSON.stringify({index, producerQualified: row.producerQualified, castQualified: row.castQualified,
        neutral: row.neutral, passed: row.checks.filter(c => c.pass).length, total: row.checks.length,
        selectorDraws: row.draws.length, eligible: eligible.length,
        normativeMatches: eligible.filter(d => d.normativeCMatch).length}));
}
const negatives = Object.fromEntries(reports.slice(1).map(r => [r.name, {
    producerQualified: r.producerQualified, castQualified: r.castQualified, neutral: r.neutral,
    hashes: r.modes.observed.hashes ?? null, completeCaseSHA256: sha(bytes(`review/case-${r.index}.json`))}]));
save('review/negative-hashes.json', negatives);
assert.ok(bytes('review/negative-hashes.json').equals(expectedNegatives), 'all ten negative hashes and both whole rows');
const failures = reports.flatMap(r => r.checks.filter(c => !c.pass).map(c => ({case: r.index, ...c})));
assert.deepEqual(failures, [], 'all original95 assertions');
assert.equal(reports.flatMap(r => r.checks).length, 95);
for (const [i, row] of reports.entries()) {
    const expected = expectedCases[i];
    assert.deepEqual(row.checks, expected.checks, `case${i} every original assertion`);
    assert.deepEqual(row.modes, expected.modes, `case${i} all five stream hashes in all three modes`);
    assert.equal(sha(bytes(`review/case-${i}.json`)), expected.wholeCaseSHA256,
        `case${i} complete fresh physical state, observations and output row`);
    assert.deepEqual(nativeResults[i], expectedNative.results[i], `case${i} entire native comparison`);
    if (i !== 0) assert.deepEqual(nativeResults[i], baselineNative.results[i], `case${i} whole native control`);
    for (const mode of ['observed', 'plain', 'deferred'])
        assert.deepEqual(nativeResults[i].rawHashes.js, row.modes[mode].hashes);
}
const nativeExact = nativeResults.map(r => r.fullStyleExact && r.frozenScreenCursorExact
    && r.fullRngExact && r.animationExact);
assert.deepEqual(nativeExact, [true, true, true]);
const report = {pass: true, checks: [95, 95], cases: 3, keys: 2876,
    producerQualified: reports.filter(r => r.producerQualified).length,
    castQualified: reports.filter(r => r.castQualified).length,
    allModesNeutral: reports.every(r => r.neutral), nativeExact, negativeHashes: 10,
    wholeNegativeOrdinaryAndNativeRowsExact: true,
    currentMcastuSHA256: proof.currentMcastuSHA256, preflight: proof,
    ordinary: reports.map(r => ({index: r.index, name: r.name, checks: r.checks,
        modes: r.modes, completeCaseSHA256: sha(bytes(`review/case-${r.index}.json`)),
        stateTraceSHA256: r.stateTraceSHA256, boundaries: r.boundaries, calls: r.calls,
        frames: r.frames, eligibleWindows: r.eligibleWindows})),
    nativeResults, nativeComparisonUsesObservedOutput: true,
    newCRecording: false, inheritedNativeProof: 'candidate325 and composed323; fresh observed output also compared here'};
const reportText = JSON.stringify(report, null, 2) + '\n';
if (target) writeFileSync(target, reportText, {flag: 'wx'});
console.log(JSON.stringify({pass: true, checks: [95, 95], nativeExact, negativeHashes: 10,
    reportSHA256: sha(reportText), wroteReport: !!target}));
