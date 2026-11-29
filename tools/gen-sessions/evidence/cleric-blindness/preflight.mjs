// Data-only preflight. Historical C/build/cache paths are provenance, never dependencies.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {branchAssertionErrors, recordingIntegrityErrors} from '../../assertions.mjs';
import {decodeScreen} from '../../screen-decode.mjs';

export function preflight(repo) {
    const evidence = new URL('tools/gen-sessions/evidence/cleric-blindness/', repo);
    const bytes = name => readFileSync(new URL(name, evidence));
    const read = name => JSON.parse(bytes(name));
    const sha = value => createHash('sha256').update(value).digest('hex');
    const recipeBytes = readFileSync(new URL('tools/gen-sessions/recipes/cleric-blindness.json', repo));
    assert.equal(sha(recipeBytes), 'f7b81af1d05da2ef8053c41999c0ecafd9e4c1e55f2c219242a54422cc43e304');
    const recipe = JSON.parse(recipeBytes), correction = read('correction.json');
    const derivation = read('canonical-derivation.json');
    const canonicalBytes = readFileSync(new URL('tools/gen-sessions/generated/cleric-blindness.session.json', repo));
    assert.equal(sha(canonicalBytes), '7c1cd04f7cf0b124add0a302178cda09f1d202bb6b49a8e2424d0bc865777ca2',
        'exact canonical once-recorded C fixture');
    assert.equal(canonicalBytes.length, derivation.canonicalBytes);
    const inverse = Buffer.concat([canonicalBytes.subarray(0, derivation.startByte),
        Buffer.from(derivation.originalEntryText), canonicalBytes.subarray(derivation.canonicalEndByte)]);
    assert.equal(sha(inverse), '93ae6ca7a5c933e8a0dccdcc2944db723321d4b6334e7fe0d44937311f331ea2',
        'exact inverse recovers original raw including failed predicate');
    assert.equal(inverse.length, derivation.originalBytes);
    assert.equal(canonicalBytes.subarray(derivation.startByte, derivation.canonicalEndByte).toString(),
        derivation.canonicalEntryText);
    assert.equal(sha(canonicalBytes.subarray(0, derivation.startByte)), derivation.prefixSHA256);
    assert.equal(sha(canonicalBytes.subarray(derivation.canonicalEndByte)), derivation.suffixSHA256);
    const originalRaw = JSON.parse(inverse), raw = JSON.parse(canonicalBytes);
    const originalRecipe = read('original-primary.json'), minimal = read('minimal.session.json');
    const expected = structuredClone(originalRaw);
    expected.branchAssertions[2] = recipe.branchAssertions[2];
    assert.deepEqual(raw, expected, 'only root sighted branch predicate changed');
    const reversePrimary = structuredClone(recipe);
    reversePrimary.branchAssertions[2] = correction.primaryChange.old;
    assert.deepEqual(reversePrimary, originalRecipe);
    assert.deepEqual(recipe.branchAssertions[2], correction.primaryChange.new);
    assert.deepEqual(Object.keys(raw).sort(), Object.keys(minimal).sort());
    for (const key of Object.keys(minimal).filter(k => k !== 'segments')) {
        assert.deepEqual(originalRaw[key], minimal[key], 'original root ' + key);
        assert.deepEqual(raw[key], key === 'branchAssertions' ? recipe.branchAssertions : minimal[key],
            'canonical root ' + key);
    }
    assert.equal(raw.version, 5); assert.equal(raw.source, 'c');
    assert.equal(recipe.version, 5); assert.equal(recipe.source, 'c');
    for (const key of ['coverage', 'branches', 'branchAssertions', 'requireBranchAssertions'])
        assert.deepEqual(raw[key], recipe[key]);
    assert.equal(recipe.requireBranchAssertions, true);
    assert.equal(recipe.branches.length, 3); assert.equal(recipe.branchAssertions.length, 3);
    const original = read('source-proposal.json'), input = read('input-lock.json');
    const fields = ['name', 'seed', 'datetime', 'nethackrc', 'moves'];
    const tuples = parts => parts.map(s => Object.fromEntries(fields.map(k =>
        [k, {present: Object.hasOwn(s, k), value: s[k]}])));
    assert.deepEqual(recipe.segments, original.segments);
    assert.deepEqual(tuples(raw.segments), input.tuples);
    assert.deepEqual(tuples(recipe.segments), input.tuples);
    assert.deepEqual(tuples(minimal.segments), input.tuples);
    assert.equal(sha(JSON.stringify(input.tuples)), input.tupleSHA256);
    assert.equal(sha(bytes('source-proposal.json')), input.proposalSHA256);
    assert.deepEqual(recipe.segments.map(s => s.moves.length), [959, 959, 958]);
    assert.equal(raw.segments.length, 3);
    let boundaries = 0, calls = 0, frames = 0;
    for (const [i, part] of recipe.segments.entries()) {
        assert.deepEqual(Object.keys(part), fields);
        assert.equal(sha(JSON.stringify([...part.moves])), input.cases[i].allKeysSHA256);
        assert.equal(sha(part.moves), input.cases[i].movesUTF8SHA256);
        const segment = raw.segments[i];
        assert.deepEqual(Object.keys(segment).sort(), Object.keys(minimal.segments[i]).sort());
        assert.deepEqual(segment.steps.map(s => s.key), [null, ...part.moves]);
        assert.equal(JSON.stringify(segment), JSON.stringify(originalRaw.segments[i]));
        assert.equal(sha(JSON.stringify(segment)), derivation.serializedSegmentsSHA256[i]);
        for (const step of segment.steps) {
            assert.equal(typeof step.screen, 'string');
            assert.ok(Array.isArray(step.rng) && step.rng.every(r => typeof r === 'string'));
            assert.ok(step.animation_frames === undefined || Array.isArray(step.animation_frames));
            for (const frame of step.animation_frames || []) {
                assert.equal(typeof frame.screen, 'string');
                assert.deepEqual(recordingIntegrityErrors({segments: [{steps: [frame]}]}), []);
            }
            boundaries++; calls += step.rng.length; frames += step.animation_frames?.length || 0;
        }
    }
    assert.deepEqual([boundaries, calls, frames], [2879, 18452, 300]);
    assert.deepEqual(recordingIntegrityErrors(raw), []);
    assert.deepEqual(branchAssertionErrors(recipe, raw), []);
    const originalFailures = branchAssertionErrors(originalRecipe, originalRaw);
    assert.deepEqual(originalFailures, correction.originalPrimaryFailures);

    // Preserve initial32, initial96, failed startup and menu correction history.
    const initial32 = read('initial32-proposal.json'), initial96 = read('initial96-proposal.json');
    const wait = read('wait-budget-derivation.json'), menu = read('input-derivation.json');
    const menuInput = read('menu-input.json');
    const cycle = '.' + '\x1b'.repeat(6);
    for (const [i, part] of original.segments.entries()) {
        const before = initial96.segments[i], first = initial32.segments[i], prefix = wait.cases[i].commonPrefixKeys;
        for (const field of fields.filter(k => k !== 'moves')) assert.deepEqual(before[field], first[field]);
        assert.equal(before.moves, first.moves.slice(0, prefix) + cycle.repeat(64) + first.moves.slice(prefix));
        for (const field of ['name', 'seed', 'datetime']) assert.equal(part[field], before[field]);
        assert.equal(before.nethackrc.split(menu.rcOnlyRemoval).length, 2);
        assert.equal(part.nethackrc, before.nethackrc.replace(menu.rcOnlyRemoval, ''));
        assert.equal(part.moves, before.moves.slice(0, menu.insertionIndex)
            + menuInput.insertion + before.moves.slice(menu.insertionIndex));
    }
    assert.equal(menuInput.insertion, '#optionsfull\r:debug_mongen\r\r' + '\x1b'.repeat(6));
    const metadata = read('metadata-derivation.json');
    const changedRoot = Object.fromEntries(Object.entries(originalRecipe)
        .filter(([k, v]) => !Object.hasOwn(original, k) || JSON.stringify(v) !== JSON.stringify(original[k]))
        .map(([k, v]) => [k, {oldPresent: Object.hasOwn(original, k), oldValue: original[k] ?? null, newValue: v}]));
    assert.deepEqual(changedRoot, metadata.changedRootFields);
    const predictions = read('predictions.json');
    assert.equal(sha(bytes('predictions.json')), input.predictionsSHA256);
    assert.equal(sha(bytes('menu-input.json')), input.menuInputSHA256);
    const sites = read('observer-plan.json').sites;
    const ownerBytes = readFileSync(new URL('js/mcastu.js', repo));
    const ownerLines = ownerBytes.toString().split('\n');
    for (const site of sites) {
        const positions = ownerLines.flatMap((s, i) => s.includes(site.uniqueNeedle) ? [i + 1] : []);
        assert.deepEqual(positions, [site.line], 'review observer source-site metadata if owner lines move');
        assert.equal(ownerLines.slice(site.line - 3, site.line + 2).join('\n') + '\n', site.context);
    }
    const predicates = read('native-windows.json');
    const cases = [];
    for (const item of predicates.cases) {
        const segment = raw.segments[item.case];
        const screens = ([from, to]) => segment.steps.slice(from, to + 1)
            .map(s => decodeScreen(s.screen));
        const text = range => screens(range).map(lines => lines.join('\n')).join('\n');
        const tagged = [];
        for (const [step, boundary] of segment.steps.entries())
            for (const entry of boundary.rng) tagged.push({ step, index: tagged.length, entry });
        const rng = ([from, to]) => tagged.filter(t => t.step >= from && t.step <= to);
        const label = `case${item.case}`;
        const menu = text(predicates.menuWindow);
        assert.ok(menu.includes('Set what options?') && menu.includes('Search for:'), label + ' menu/search');
        assert.ok(text([predicates.toggleBoundary, predicates.toggleBoundary])
            .includes(predicates.toggleText), label + ' actual toggle message');
        const inventory = screens(item.inventoryWindow).flat();
        for (const [letter, parts] of Object.entries(predicates.inventoryRequirements))
            assert.ok(inventory.some(line => line.includes(letter + ' - ')
                && parts.every(part => line.includes(part))), label + ' inventory ' + letter);
        const blindfoldWorn = inventory.some(line => line.includes('c - ')
            && line.includes('blindfold') && line.includes('(being worn)'));
        assert.equal(blindfoldWorn, item.case === 0, label + ' worn blindfold');
        if (item.modeMessage) assert.ok(text(item.modeWindow).includes(item.modeMessage), label + ' mode producer');
        assert.ok(text(item.creationPromptWindow).includes(predicates.creationPromptText), label + ' typed acolyte');
        const created = rng(item.creationOutputWindow).filter(t =>
            /^d\(7,8\)=\d+ @ newmonhp\(makemon\.c:1042\)$/.test(t.entry));
        assert.equal(created.length, 1, label + ' actual new level7 monster HP');
        const [from, to] = item.firstCastWindow;
        const preStatus = decodeScreen(segment.steps[from].screen).slice(22).join('\n');
        assert.equal(/\bBlind\b/.test(preStatus), item.requireStatusBlindBefore, label + ' blindness before cast');
        const witness = rng(item.firstCastWindow);
        const selectors = witness.filter(t => t.entry.endsWith(predicates.selectorTag));
        const fumbles = witness.filter(t => t.entry.endsWith(predicates.fumbleTag));
        assert.equal(selectors.length, 1, label + ' one selection in locked wait');
        assert.equal(selectors[0].entry, predicates.selectorRoll + predicates.selectorTag);
        assert.equal(fumbles.length, 1, label + ' one fumble check in locked wait');
        const match = /^rn2\(70\)=(\d+) @ castmu\(mcastu\.c:208\)$/.exec(fumbles[0].entry);
        assert.ok(match && Number(match[1]) >= predicates.successfulFumbleMinimum
            && Number(match[1]) < predicates.fumbleSize, label + ' nonfumbled cast');
        assert.equal(fumbles[0].index, selectors[0].index + 1, label + ' adjacent selection/fumble');
        const effect = text(item.firstCastWindow);
        if (item.case === 2) {
            const sighted = correction.sighted;
            assert.deepEqual(item.firstCastWindow, sighted.window);
            for (const step of sighted.notBlindSteps)
                assert.ok(!/\bBlind\b/.test(decodeScreen(segment.steps[step].screen)
                    .slice(22).join('\n')), label + ' not Blind at ' + step);
            for (const step of sighted.persistentBlindSteps)
                assert.ok(/\bBlind\b/.test(decodeScreen(segment.steps[step].screen)
                    .slice(22).join('\n')), label + ' Blind at ' + step);
            assert.ok(text([sighted.moreStep, sighted.moreStep]).includes('--More--'));
            assert.equal(segment.steps[sighted.escapeStep].key, '\x1b');
            assert.ok(text([sighted.escapeStep, sighted.escapeStep]).includes(sighted.castingText));
            assert.ok(!effect.includes(sighted.suppressedLogicalText),
                'retain the physical scales-text absence explained by WIN_STOP');
        } else {
            assert.ok(effect.includes(item.effectMessage), label + ' expected C effect');
        }
        assert.ok(!effect.includes(item.excludeEffectMessage), label + ' opposite effect excluded');
        assert.ok(screens(item.firstCastWindow).some(lines => /\bBlind\b/.test(lines.slice(22).join('\n'))),
            label + ' Blind status after effect');
        cases.push({ case: item.case, window: [from, to], selector: selectors[0],
            fumble: fumbles[0], creation: created[0], effect: item.case === 2
                ? 'sighted685/686 to Blind687..692 after ESC, scales text suppressed' : item.effectMessage,
            privateCStateObserved: false });
    }
    return {recipe, input, predictions, menuInput, sites, raw, proof: {
        pass: true, canonicalRawSHA256: sha(canonicalBytes), originalRawSHA256: sha(inverse),
        inverseOriginalBytesExact: true, allSegmentsUnchanged: true,
        currentMcastuSHA256: sha(ownerBytes), rootMetadata: true,
        fiveFieldsPresenceAndValues: true, everyKey: true, recordingIntegrity: true,
        cases: 3, keys: 2876, boundaries, calls, frames, primaryBranches: 3,
        windows: cases, originalFailures, sourceSiteLines: sites.map(s => s.line),
        gameImportsStarted: false, newCRecording: false}};
}
