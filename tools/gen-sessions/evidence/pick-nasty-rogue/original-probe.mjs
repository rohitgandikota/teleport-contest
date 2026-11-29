import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const root = new URL('./', import.meta.url);
const bytes = path => readFileSync(new URL(path, root));
const sha = value => createHash('sha256').update(value).digest('hex');
const read = path => JSON.parse(bytes(path));
const save = (path, value) => writeFileSync(new URL(path, root),
    JSON.stringify(value, null, 2) + '\n', {flag: 'wx'});
const lock = read('batch-lock.json');
assert.equal(process.argv.length, 2, 'no selectors or report options');
assert.equal(sha(bytes('runtime.json')), lock.runtimeMapSHA256);
const runtime = read('runtime.json');
assert.equal(Object.keys(runtime).length, 280);
for (const [path, expected] of Object.entries(runtime))
    assert.equal(sha(bytes(path)), expected, path);
for (const [path, expected] of Object.entries(lock.files))
    assert.equal(sha(bytes(path)), expected, path);
const recipe = read('recipe.json'), original = read('source/proposal.json');
const predictions = read('predictions.json');
const fields = ['name', 'seed', 'datetime', 'nethackrc', 'moves'];
const tuples = recipe.segments.map(part => fields.map(field => ({
    field, present: Object.hasOwn(part, field), value: part[field],
})));
assert.equal(sha(JSON.stringify(tuples)), lock.tupleSHA256);
assert.equal(recipe.segments.length, 3);
assert.deepEqual(recipe.segments.map(s => s.moves.length), [153, 133, 141]);
for (const [i, part] of recipe.segments.entries()) {
    assert.deepEqual(Object.keys(part).sort(), [...fields].sort());
    assert.equal(sha(JSON.stringify([...part.moves])), lock.keysSHA256[i]);
    const old = original.segments[i], split = old.moves.indexOf('\x07');
    for (const field of ['seed', 'datetime', 'nethackrc'])
        assert.equal(part[field], old[field], field);
    assert.equal(part.moves, old.moves.slice(0, split) + old.moves.slice(split).repeat(4));
    assert.equal(predictions[i].windows.length, 4);
    for (const w of predictions[i].windows) {
        assert.equal(part.moves[w.commandIndex], '\x07');
        assert.equal(part.moves.indexOf('\r', w.commandIndex), w.nameEnterIndex);
        assert.equal(part.moves.slice(w.commandIndex, w.lastBoundary), old.moves.slice(split));
    }
}
save('review/preflight.json', {pass: true, runtimeMapSHA256: lock.runtimeMapSHA256,
    tupleSHA256: lock.tupleSHA256, tuples: 3, keys: 427, gameImportsStarted: false});

// Tested game imports occur only after the immutable source/input checks.
const {runSegment} = await import('./js/jsmain.js');
const {InMemoryStorage} = await import('./js/storage.js');
const state = await import('./js/gstate.js');
const {Is_rogue_level} = await import('./js/const.js');
const {Protection_from_shape_changers} = await import('./js/youprop.js');
const {PMNAMES} = await import('./js/monst_data.js');
const {def_monsyms} = await import('./js/drawing_data.js');
const {getRngLog, rngLogLength} = await import('./js/rng.js');
const {outputs, hashes, hash, deferred} = await import('./support/observe.mjs');
const table = read('source/review/source-checks.json').rows;
const reports = [];

function stateAt(g, step) {
    return {step, turn: g.moves, topline: g._toplines || '',
        uz: g.u?.uz && {...g.u.uz}, rogueLevel: g.rogue_level && {...g.rogue_level},
        rogue: !!Is_rogue_level(g.u?.uz), wizard: !!g.wizard,
        protection: Protection_from_shape_changers(), control: !!g.flags?.monpolycontrol,
        monsters: (g.level?.monsters || []).map(m => ({id: m.m_id, mnum: m.mnum,
            cham: m.cham, x: m.mx, y: m.my, sleeping: !!m.msleeping,
            peaceful: !!m.mpeaceful})),
        gameover: !!g.program_state?.gameover, rngCount: rngLogLength()};
}

for (const [index, part] of recipe.segments.entries()) {
    const row = {index, name: part.name, checks: [], modes: {}, traces: []};
    const states = [], windows = predictions[index].windows;
    let step = -1, observed, plain, delayed;
    const check = (category, name, fn) => {
        try { fn(); row.checks.push({category, name, pass: true}); }
        catch (error) { row.checks.push({category, name, pass: false, error: error.message}); }
    };
    const prior = Object.fromEntries(['__step_snapshot', '__rng_probe_at'].map(
        key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
    try {
        globalThis.__step_snapshot = {step: '*', cb(g, current) {
            step = current;
            states.push(stateAt(g, current));
        }};
        globalThis.__rng_probe_at = {
            get at() { return rngLogLength() - 1; },
            cb(logIndex) {
                const window = windows.find(w => step >= w.commandIndex && step <= w.nameEnterIndex);
                if (!window) return;
                const entry = getRngLog()[logIndex];
                const match = /^rn2\((7|44)\)=(\d+)$/.exec(entry || '');
                if (!match) return;
                const stack = new Error().stack || '';
                const owner = stack.match(/at pick_nasty \([^\n]*\/wizard\.js:(\d+):\d+\)/);
                const selection = stack.match(/at select_newcham_form \([^\n]*\/mon\.js:(\d+):\d+\)/);
                if (!owner && !selection) return;
                const game = state.game;
                const snapshot = stateAt(game, step);
                const before = states.find(s => s.step === window.commandIndex);
                const ids = new Set(before?.monsters.map(m => m.id));
                const target = snapshot.monsters.find(m => !ids.has(m.id) && m.cham === PMNAMES.PM_SANDESTIN);
                const value = Number(match[2]), selected = owner && table[value];
                row.traces.push({creation: window.creation, step, logIndex, entry,
                    owner: owner ? 'pick_nasty' : 'select_newcham_form',
                    line: Number((owner || selection)[1]),
                    callChain: ['select_newcham_form', 'newcham', 'makemon', 'create_particular_creation']
                        .filter(name => new RegExp('at ' + name + ' \\(').test(stack)),
                    uz: snapshot.uz, rogueLevel: snapshot.rogueLevel, rogue: snapshot.rogue,
                    wizard: snapshot.wizard, protection: snapshot.protection,
                    control: snapshot.control, target,
                    selected: selected && {index: value, name: selected.name,
                        mnum: PMNAMES[selected.name],
                        symbol: def_monsyms[game.mons[PMNAMES[selected.name]].mlet]}});
            },
        };
        observed = outputs(await runSegment({...part, storage: new InMemoryStorage()}));
        row.modes.observed = {hashes: hashes(observed)};
    } catch (error) {
        row.modes.observed = {error: error.stack};
    } finally {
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
        check('completion', `${name} all input boundaries captured`, () => {
            for (const key of ['screens', 'cursors', 'slices', 'frames'])
                assert.equal(output?.[key].length, part.moves.length + 1, key);
        });
        check('completion', `${name} complete RNG slices`, () =>
            assert.deepEqual(output?.slices.flat(), output?.calls));
    }
    check('neutrality', 'observed equals plain in all five streams', () => {
        assert.ok(observed && plain); assert.deepEqual(observed, plain);
    });
    check('neutrality', 'observed equals deferred in all five streams', () => {
        assert.ok(observed && delayed); assert.deepEqual(observed, delayed);
    });
    check('completion', 'deferred consumes all keys then reaches EOF', () =>
        assert.equal(row.modes.deferred.exhaustedAllKeys, true));
    check('completion', 'observer saw every input boundary', () => {
        assert.deepEqual(states.map(s => s.step), Array.from({length: part.moves.length + 1}, (_, i) => i));
    });

    row.creations = [];
    for (const window of windows) {
        const {creation, commandIndex: command, nameEnterIndex: enter, lastBoundary} = window;
        const before = states.find(s => s.step === command);
        const ids = new Set(before?.monsters.map(m => m.id));
        const requested = m => !ids.has(m.id)
            && (index < 2 ? m.cham === PMNAMES.PM_SANDESTIN : m.mnum === PMNAMES.PM_KITTEN);
        const after = states.find(s => s.step > enter && s.step <= lastBoundary
            && s.monsters.some(m => requested(m) && m.sleeping && m.peaceful))
            || states.find(s => s.step === enter + 1);
        const targets = after?.monsters.filter(requested) || [];
        const target = targets[0];
        row.creations.push({creation, inputWindow: window, created: target,
            checkpoints: {beforeCommand: before,
                createPrompt: states.find(s => s.step === command + 1),
                beforeEnter: states.find(s => s.step === enter),
                afterEnter: states.find(s => s.step === enter + 1), afterCreation: after,
                endOfSuffix: states.find(s => s.step === lastBoundary)}});
        check('producer', `creation${creation} actual level predicate`, () => {
            assert.equal(before?.rogue, index !== 1); assert.equal(after?.rogue, index !== 1);
        });
        check('producer', `creation${creation} wizard and no shape protection/control`, () => {
            for (const s of [before, after]) {
                assert.equal(s?.wizard, true); assert.equal(s?.protection, false);
                assert.equal(s?.control, false);
            }
        });
        check('producer', `creation${creation} real create-monster prompt`, () =>
            assert.ok(states.some(s => s.step >= command && s.step <= enter
                && s.topline.startsWith('Create what kind of monster?'))));
        check('producer', `creation${creation} exactly one new requested monster`, () =>
            assert.equal(targets.length, 1));
        check('producer', `creation${creation} sleeping and peaceful`, () => {
            assert.equal(target?.sleeping, true); assert.equal(target?.peaceful, true);
        });
        check('producer', `creation${creation} completed without pending creation/shape prompt`, () => {
            assert.ok(after); assert.ok(!after.topline.startsWith('Create what kind of monster?'));
            assert.ok(!after.topline.startsWith('Change ')); assert.equal(after.gameover, false);
        });
    }
    row.final = states.at(-1);
    row.stateTraceSHA256 = hash(states);
    check('producer', 'all four distinct creations remain sleeping and peaceful at EOF', () => {
        const ids = row.creations.map(c => c.created?.id);
        assert.equal(new Set(ids).size, 4); assert.ok(ids.every(id => Number.isInteger(id)));
        for (const id of ids) {
            const m = row.final?.monsters.find(m => m.id === id);
            assert.ok(m); assert.equal(m.sleeping, true); assert.equal(m.peaceful, true);
            assert.equal(index < 2 ? m.cham : m.mnum,
                index < 2 ? PMNAMES.PM_SANDESTIN : PMNAMES.PM_KITTEN);
        }
        assert.equal(row.final?.gameover, false);
    });
    const owner = row.traces.filter(t => t.owner === 'pick_nasty');
    const groups = [];
    for (const call of owner) {
        if (call.line === lock.firstPickLine) groups.push([call]);
        else if (call.line === lock.retryLine && groups.length) groups.at(-1).push(call);
    }
    row.ownerWindows = groups.map(calls => ({creation: calls[0].creation,
        step: calls[0].step, targetId: calls[0].target?.id,
        start: calls[0].logIndex, end: calls.at(-1).logIndex, first: calls[0].selected,
        uppercaseFirst: /^[A-Z]$/.test(calls[0].selected?.symbol || ''),
        actualRogue: calls[0].rogue, observedOwnerRolls: calls.length,
        cExpectedOwnerRolls: calls[0].rogue
            && !/^[A-Z]$/.test(calls[0].selected?.symbol || '') ? 2 : 1}));
    check('attribution', 'all traced owner/gate calls belong to each new real monster', () => {
        for (const t of row.traces) {
            for (const name of ['newcham', 'makemon', 'create_particular_creation'])
                assert.ok(t.callChain.includes(name));
            assert.equal(t.target?.id, row.creations[t.creation].created?.id);
            assert.equal(t.target?.cham, PMNAMES.PM_SANDESTIN);
            assert.equal(t.rogue, index !== 1); assert.equal(t.wizard, true);
            assert.equal(t.protection, false); assert.equal(t.control, false);
            if (t.rogue) assert.deepEqual(t.uz, t.rogueLevel);
            if (t.owner === 'pick_nasty') {
                assert.ok(t.line === lock.firstPickLine || t.line === lock.retryLine);
                assert.ok(t.callChain.includes('select_newcham_form'));
                assert.equal(t.selected?.mnum, table[t.selected?.index]?.mnum);
                assert.equal(t.selected?.symbol, table[t.selected?.index]?.symbol);
            } else {
                assert.equal(t.line, 4220); assert.match(t.entry, /^rn2\(7\)=[0-6]$/);
            }
        }
        assert.equal(groups.flat().length, owner.length);
        for (const calls of groups)
            assert.ok(calls.every(c => c.creation === calls[0].creation && c.target?.id === calls[0].target?.id));
    });
    check('attribution', index < 2 ? 'cohort actually enters pick_nasty'
        : 'kitten cohort does not enter pick_nasty', () => {
        if (index < 2) assert.ok(groups.length > 0);
        else assert.equal(row.traces.length, 0);
    });
    if (index === 0) check('attribution', 'Rogue initial uppercase selection reached', () =>
        assert.ok(row.ownerWindows.some(w => w.actualRogue && w.uppercaseFirst)));
    check('C-contract', 'observed owner roll counts equal the complete C retry condition', () => {
        for (const window of row.ownerWindows)
            assert.equal(window.observedOwnerRolls, window.cExpectedOwnerRolls,
                `creation${window.creation} owner invocation at RNG index ${window.start}`);
    });
    row.producerQualified = row.checks.filter(c => ['producer', 'attribution'].includes(c.category))
        .every(c => c.pass);
    row.neutral = row.checks.filter(c => ['neutrality', 'completion'].includes(c.category))
        .every(c => c.pass);
    row.boundaries = observed?.screens.length;
    row.calls = observed?.calls.length;
    row.frames = observed?.frames.flat().length;
    reports.push(row);
    save(`review/case-${index}.json`, row);
    console.log(JSON.stringify({index, producerQualified: row.producerQualified, neutral: row.neutral,
        passed: row.checks.filter(c => c.pass).length, total: row.checks.length,
        creations: row.creations.map(c => c.created), ownerWindows: row.ownerWindows}));
}
save('review/negative-hashes.json', Object.fromEntries(reports.slice(1).map(r => [r.name, {
    qualified: r.producerQualified && r.neutral, hashes: r.modes.observed.hashes}])));
const summary = {cases: 3, keys: 427, runtimeMapSHA256: lock.runtimeMapSHA256,
    producerQualified: reports.filter(r => r.producerQualified).length,
    allModesNeutral: reports.every(r => r.neutral),
    passed: reports.flatMap(r => r.checks).filter(c => c.pass).length,
    total: reports.flatMap(r => r.checks).length,
    failures: reports.flatMap(r => r.checks.filter(c => !c.pass).map(c => ({case: r.index, ...c}))),
    casesSummary: reports.map(r => ({index: r.index, boundaries: r.boundaries,
        calls: r.calls, frames: r.frames, ownerWindows: r.ownerWindows})),
    sourceOnly: true, nativeRecording: false, candidate: false};
save('review/summary.json', summary);
if (summary.failures.length) process.exitCode = 1;
