// Complete C level-change skill-slot regression, all four current-runtime cases.
// Default writes nothing. Optional report path must be new.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual as equal } from 'node:util';
import { branchAssertionErrors, recordingIntegrityErrors } from './gen-sessions/assertions.mjs';
import { decodeScreen as preflightDecode } from './gen-sessions/screen-decode.mjs';
import { decodeScreen, renderCell, diffCell } from '../frozen/screen-decode.mjs';

assert.ok(process.argv.length <= 3 && !process.argv[2]?.startsWith('--'),
    'usage: node tools/weapon-skill-level-change-gate.mjs [new-report.json]');
const reportPath = process.argv[2];
assert.ok(!reportPath || !fs.existsSync(reportPath), 'report path must be new');
const shaBytes = value => createHash('sha256').update(value).digest('hex');
const serialized = value => JSON.stringify(value, null, 2) + '\n';
const evidence = new URL('gen-sessions/evidence/weapon-skill-level-change/', import.meta.url);
const bytes = name => fs.readFileSync(new URL(name, evidence));
const read = name => JSON.parse(bytes(name));
assert.equal(shaBytes(bytes('pins.json')), '7ab60c1a8f27393881691c639c5091bb94f3c86790dea1ae008b641de80bfd68');
const pins = read('pins.json');
for (const [name, digest] of Object.entries(pins)) assert.equal(shaBytes(bytes(name)), digest, name);
const supportPins = {
    "tools/half-damage-reader-observe.mjs": "201cdafe4409d5d58414c1d0ebc0449c32b29834cdf35c72c151a555d9031d07",
    "tools/gen-sessions/assertions.mjs": "aed2dfe01e18cb2e8b0d62e389ab9d8a9c02b0e3e98d4e427fcead4c228e3adc",
    "tools/gen-sessions/screen-decode.mjs": "0831fd4db121dab1d3c8f80efac29c68ce50f67fedbb49f2bd7c21371244dae0",
    "frozen/screen-decode.mjs": "cb4a0fbfed3dda28c14736e6ae9c8b9eb8c87d75916c50d6df80f40eb0368cbe"
};
for (const [name, digest] of Object.entries(supportPins))
    assert.equal(shaBytes(fs.readFileSync(new URL('../' + name, import.meta.url))), digest, name);
const recipeBytes = fs.readFileSync(new URL('gen-sessions/recipes/weapon-skill-level-change.json', import.meta.url));
const recipeSHA256 = shaBytes(recipeBytes);
assert.equal(recipeSHA256, '6a954beed384f1a8033180fa61de59d120f6e208e79a4e2b79ce6c9e53cccf93');
const recipe = JSON.parse(recipeBytes), primary = recipe;
const input = read('input-lock.json'), predictions = read('predictions.json');
const windows = read('window-predicates.json'), lock = read('metadata-derivation.json');
const original = read('original-recipe.json'), stripped = structuredClone(primary);
assert.deepEqual(lock.onlyRootAdditions,
    ['version', 'source', 'coverage', 'branches', 'requireBranchAssertions', 'branchAssertions']);
for (const field of lock.onlyRootAdditions) {
    assert.equal(Object.hasOwn(original, field), false);
    delete stripped[field];
}
assert.equal(serialized(stripped), bytes('original-recipe.json').toString());
assert.equal(lock.primaryRecipeSHA256, recipeSHA256);
assert.equal(lock.originalRecipeSHA256, pins['original-recipe.json']);
assert.equal(lock.originalInputLockSHA256, pins['input-lock.json']);
assert.equal(lock.originalAssertionsSHA256, pins['assertions.mjs']);
assert.equal(lock.windowPredicatesSHA256, pins['window-predicates.json']);
assert.equal(lock.negativeHashesSHA256, pins['original-negative-hashes.json']);
assert.deepEqual(input.fields, ['name', 'seed', 'datetime', 'nethackrc', 'moves']);
assert.deepEqual(input.negativeIndexes, [2]);
assert.deepEqual(primary.segments.map(s => input.fields.map(field => ({ field,
    present: Object.hasOwn(s, field), ...(Object.hasOwn(s, field) ? { value: s[field] } : {}) }))), input.tuples);
assert.deepEqual(primary.segments.map(s => Array.from(s.moves, c => c.charCodeAt(0))), input.keys);
assert.deepEqual(input.keys.map(k => k.length), [54, 91, 54, 157]);
assert.deepEqual(lock.boundaryCounts, [55, 92, 55, 158]);
assert.deepEqual(primary.coverage, ['mode.debug']);
assert.equal(primary.requireBranchAssertions, true);
assert.equal(primary.branches.length, 4);
assert.deepEqual(primary.branchAssertions.map(a => [a.branch, a.segment]),
    primary.branches.map((branch, i) => [branch, i]));
assert.ok(windows.beforeOriginalC && !windows.nativeObserved);
assert.deepEqual(windows.statusRows, [22, 23]);
assert.deepEqual(branchAssertionErrors(primary), []);

const rawBytes = fs.readFileSync(new URL('gen-sessions/generated/weapon-skill-level-change.session.json', import.meta.url));
const rawSHA256 = shaBytes(rawBytes);
assert.equal(rawSHA256, 'ae8505c6844bc5e96a80df816b0e04b305709ced6389f77edacc5eef6cec8694');
assert.equal(rawBytes.length, 610449);
const native = JSON.parse(rawBytes);
let nativeWindowReport;
{
const decodeScreen = preflightDecode;
// BEGIN NATIVE PREFLIGHT
function nativeInput(raw) {
    assert.equal(raw.source, 'c');
    assert.equal(raw.version, 5);
    for (const [field, value] of Object.entries(primary))
        if (field !== 'segments') assert.deepEqual(raw[field], value, 'root ' + field);
    assert.equal(raw.segments?.length, 4);
    for (const [i, segment] of raw.segments.entries()) {
        for (const field of input.fields) {
            assert.equal(Object.hasOwn(segment, field), Object.hasOwn(primary.segments[i], field), `${i} presence ${field}`);
            assert.deepEqual(segment[field], primary.segments[i][field], `${i} value ${field}`);
        }
        assert.equal(segment.steps?.length, lock.boundaryCounts[i], `${i} boundaries`);
        for (const [k, step] of segment.steps.entries())
            assert.equal(step.key, k === 0 ? null : segment.moves[k - 1], `${i} key ${k}`);
    }
    assert.deepEqual(recordingIntegrityErrors(raw), []);
    assert.deepEqual(branchAssertionErrors(primary, raw), []);
}

function nativeWindows(raw) {
    return windows.cases.map(w => {
        const screens = raw.segments[w.segment].steps.map(s => decodeScreen(s.screen));
        const status = w.statusChecks.map(q => {
            const text = windows.statusRows.map(y => screens[q.step][y]).join('\n');
            const xp = /\bXp:(\d+)\/(\d+)\b/.exec(text), hp = /\bHP:(\d+)\((\d+)\)/.exec(text);
            assert.ok(xp && hp, `${w.name} step${q.step}: physical status required`);
            assert.equal(Number(xp[1]), q.level, `${w.name} step${q.step} level`);
            assert.ok(Number(hp[1]) > 0 && Number(hp[2]) > 0, `${w.name} step${q.step} HP`);
            return { step: q.step, level: Number(xp[1]), hp: Number(hp[1]) };
        });
        const menus = w.menuWindows.map(m => {
            const lines = screens[m.step].slice(0, 22);
            assert.ok(lines.join('\n').includes(m.title), `${w.name} step${m.step}: ${m.title}`);
            const rows = lines.filter(line => /\bdagger\s+/.test(line));
            assert.equal(rows.length, 1, `${w.name} step${m.step}: one physical dagger row`);
            const row = /\bdagger\s+(Unskilled|Basic|Skilled|Expert)\s+(\d+)\(\s*\d+\)/.exec(rows[0]);
            assert.ok(row, `${w.name} step${m.step}: actual dagger rank and practice`);
            assert.equal(row[1], m.daggerRank, `${w.name} step${m.step} dagger rank`);
            assert.equal(Number(row[2]), m.practice, `${w.name} step${m.step} dagger practice`);
            if (m.kind === 'advance') assert.match(rows[0], /^\s*d -\s+dagger\s+/);
            return { step: m.step, title: m.title, daggerRank: row[1], practice: Number(row[2]) };
        });
        for (const m of w.messageWindows) {
            const text = screens.slice(m.from, m.through + 1).flatMap(rows => rows.slice(0, 22)).join('\n');
            for (const phrase of m.includes) assert.ok(text.includes(phrase),
                `${w.name} ${m.from}..${m.through}: ${phrase}`);
        }
        return { segment: w.segment, status, menus, messageWindows: w.messageWindows.length,
            privateCStorageObserved: false };
    });
}
// END NATIVE PREFLIGHT

nativeInput(native);
nativeWindowReport = nativeWindows(native);
}
assert.equal(nativeWindowReport.reduce((n, w) => n + w.status.length, 0), 24);
assert.equal(nativeWindowReport.reduce((n, w) => n + w.menus.length, 0), 14);
assert.equal(nativeWindowReport.reduce((n, w) => n + w.messageWindows, 0), 8);
const baselineChecks = read('baseline-checks.json');
assert.deepEqual([baselineChecks.passed, baselineChecks.total, baselineChecks.failures.length], [126, 151, 25]);
assert.deepEqual(baselineChecks.producer, { passed: 68, total: 68 });
assert.deepEqual(baselineChecks.neutrality, { passed: 8, total: 8 });
assert.ok(baselineChecks.failures.every(f => f.group === 'source'));
const exact = r => r.fullStyleExact && r.frozenScreenCursorExact && r.fullRngExact && r.animationExact;
const baselineNative = read('baseline-native.json'), compositionNative = read('composition-native.json');
assert.deepEqual(baselineNative.exact, [false, false, true, false]);
assert.deepEqual(compositionNative.results.map(exact), [true, true, true, true]);
assert.deepEqual(compositionNative.results[2], baselineNative.results[2]);
const expected = read('expected-report.json'), contracts = read('case-contracts.json');
assert.deepEqual(expected.nativeResults, compositionNative.results);
assert.equal(read('expected-report-derivation.json').executedPortableGate, false);
assert.equal(read('expected-report-derivation.json').expectedReportSHA256, pins['expected-report.json']);
const originalNegatives = read('original-negative-rows.json');
assert.deepEqual(originalNegatives.map(c => c.index), [2]);
assert.equal(shaBytes(serialized(originalNegatives[0])), contracts[2].caseSHA256);
assert.deepEqual(read('original-negative-hashes.json'), [{ index: 2, name: contracts[2].name, hashes: contracts[2].hashes }]);
const recording = read('parent-recording.json'), parentPreflight = read('parent-native-preflight.json');
assert.equal(recording.exit, 0);
assert.equal(recording.cExecutedOnce, true);
assert.equal(recording.rawSha256, rawSHA256);
assert.equal(recording.primaryRecipeSHA256, recipeSHA256);
assert.equal(recording.logSHA256, pins['parent-recording.log']);
assert.deepEqual([recording.segments, recording.keys, recording.boundaries, recording.calls, recording.frames], [4, 356, 360, 10081, 0]);
assert.equal(parentPreflight.rawSHA256, rawSHA256);
assert.deepEqual(parentPreflight.nativeWindows, nativeWindowReport);
for (const [name, origin] of Object.entries(read('evidence-origins.json'))) {
    assert.equal(pins[name], origin.sha256);
    assert.equal(bytes(name).length, origin.bytes);
}
const preservation = read('body-preservation.json');
assert.equal(preservation.originalAssertionsSHA256, pins['assertions.mjs']);
const currentSource = fs.readFileSync(new URL(import.meta.url), 'utf8');
for (const [name, block] of Object.entries(preservation.blocks)) {
    const body = currentSource.split('// BEGIN ' + name + '\n')[1].split('\n// END ' + name)[0];
    assert.equal(shaBytes(body), block.sha256, name);
    assert.equal(Buffer.byteLength(body), block.bytes, name);
}
// Exact raw/input/window/history preflight completes before game imports.

const compareSegment = (() => {
// BEGIN NATIVE COMPARATOR
const calls=a=>(a||[]).map(s=>{
    const call=String(s).replace(/\s*@\s.*$/,'').replace(/^\d+\s+/,'').trim();
    assert.match(call,/^(?:rn2|rnd|rn1|rnl|rne|rnz|d)\(/,'every raw entry is a retained core RNG call');
    return call;
});
const hash=a=>createHash('sha256').update(JSON.stringify(a)).digest('hex');
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const styled=c=>({ch:renderCell(c),color:c.color,attr:c.attr});
function gridDiff(c,j) {
    const cg=decodeScreen(c),jg=decodeScreen(j);
    const out={frozenEqual:true,fullStyleEqual:true,totalCells:0,matchingStyleCells:0,
        blankStyleMismatches:0,nonblankStyleMismatches:0,glyphMismatches:0};
    for(let y=0;y<24;y++)for(let x=0;x<80;x++){
        const cv=styled(cg[y][x]),jv=styled(jg[y][x]);out.totalCells++;
        if(same(cv,jv))out.matchingStyleCells++;
        else {
            out.fullStyleEqual=false;
            const difference={x,y,c:cv,js:jv};
            out.firstFullStyleDifference??=difference;
            if(cv.ch!==jv.ch)out.glyphMismatches++;
            else if(cv.ch===' ')out.blankStyleMismatches++;
            else out.nonblankStyleMismatches++;
        }
        const frozen=diffCell(cg[y][x],jg[y][x]);
        if(frozen){out.frozenEqual=false;out.firstFrozenDifference??={x,y,kind:frozen,c:cv,js:jv};}
    }
    return out;
}
function firstArrayDiff(c,j) {
    for(let i=0;i<Math.max(c.length,j.length);i++)if(!same(c[i],j[i]))return {index:i,c:c[i]??null,js:j[i]??null};
    return null;
}
function compareSegment(segment, part, j) {
    const c={screens:part.steps.map(s=>s.screen),cursors:part.steps.map(s=>s.cursor),
        calls:part.steps.flatMap(s=>s.rng||[]),slices:part.steps.map(s=>s.rng||[]),
        frames:part.steps.map(s=>s.animation_frames||[])};
    const expectedCalls=calls(c.calls),actualCalls=calls(j.calls);
    const expectedSlices=c.slices.map(calls),actualSlices=j.slices.map(calls);
    const result={segment,name:part.name,boundaries:{expected:c.screens.length,actual:j.screens.length},
        frozenScreens:0,fullStyleScreens:0,matchingStyleCells:0,totalCells:0,blankStyleMismatches:0,
        nonblankStyleMismatches:0,glyphMismatches:0,screenDifferences:[],
        cursors:{expected:c.cursors.length,actual:j.cursors.length,matched:0,firstDifference:firstArrayDiff(c.cursors,j.cursors)},
        calls:{rawExpected:c.calls.length,rawActual:j.calls.length,discardedEntries:0,expected:expectedCalls.length,actual:actualCalls.length,firstDifference:firstArrayDiff(expectedCalls,actualCalls)},
        slices:{expected:expectedSlices.length,actual:actualSlices.length,matched:0,differences:[]},
        frames:{expected:c.frames.flat().length,actual:j.frames.flat().length,expectedSlices:c.frames.length,actualSlices:j.frames.length,countMismatches:[],fullStyleMatches:0,cursorMatches:0},
        rawHashes:{c:Object.fromEntries(Object.entries(c).map(([k,v])=>[k,hash(v)])),js:Object.fromEntries(Object.entries(j).map(([k,v])=>[k,hash(v)]))},
        normalizedHashes:{c:{calls:hash(expectedCalls),slices:hash(expectedSlices)},js:{calls:hash(actualCalls),slices:hash(actualSlices)}}};
    for(let step=0;step<c.screens.length;step++){
        if(j.screens[step]!==undefined){const d=gridDiff(c.screens[step],j.screens[step]);
            result.frozenScreens+=+d.frozenEqual;result.fullStyleScreens+=+d.fullStyleEqual;
            for(const k of ['matchingStyleCells','totalCells','blankStyleMismatches','nonblankStyleMismatches','glyphMismatches'])result[k]+=d[k];
            if(!d.fullStyleEqual)result.screenDifferences.push({step,...d});
        }
        result.cursors.matched+=+same(c.cursors[step],j.cursors[step]);
        if(same(expectedSlices[step],actualSlices[step]))result.slices.matched++;
        else result.slices.differences.push({step,expected:expectedSlices[step].length,actual:actualSlices[step]?.length??null,
            first:firstArrayDiff(expectedSlices[step],actualSlices[step]||[])});
        const cf=c.frames[step],jf=j.frames[step]||[];
        if(cf.length!==jf.length)result.frames.countMismatches.push({step,expected:cf.length,actual:jf.length});
        for(let frame=0;frame<cf.length;frame++)if(jf[frame]){
            const d=gridDiff(cf[frame].screen,jf[frame].screen);result.frames.fullStyleMatches+=+d.fullStyleEqual;
            result.frames.cursorMatches+=+same(cf[frame].cursor,jf[frame].cursor);
            if(!d.fullStyleEqual)(result.frames.styleDifferences??=[]).push({step,frame,...d});
        }
    }
    result.frozenScreenCursorExact=result.boundaries.expected===result.boundaries.actual&&result.frozenScreens===c.screens.length&&result.cursors.matched===c.cursors.length;
    result.fullRngExact=expectedCalls.length===actualCalls.length&&!result.calls.firstDifference
        &&expectedSlices.length===actualSlices.length&&result.slices.matched===expectedSlices.length;
    result.fullStyleExact=result.boundaries.expected===result.boundaries.actual&&result.fullStyleScreens===c.screens.length;
    result.animationExact=result.frames.expected===result.frames.actual&&!result.frames.countMismatches.length
        &&result.frames.expectedSlices===result.frames.actualSlices&&result.frames.fullStyleMatches===result.frames.expected&&result.frames.cursorMatches===result.frames.expected;
    return result;
}
// END NATIVE COMPARATOR

return compareSegment;
})();
const { runSegment } = await import('../js/jsmain.js');
const { InMemoryStorage } = await import('../js/storage.js');
const { snapshot, analyze } = await import('./gen-sessions/evidence/weapon-skill-level-change/assertions.mjs');
const { outputs, hashes, hash, deferred } = await import('./half-damage-reader-observe.mjs');
// BEGIN OBSERVATION HELPERS
const errorRow = error => ({ name: error.name, message: error.message, stack: error.stack });

async function ordinary(part, observed) {
    const states = [], previous = Object.getOwnPropertyDescriptor(globalThis, '__step_snapshot');
    let output = null, error = null;
    try {
        if (observed) globalThis.__step_snapshot = { step: '*', cb(g, step) {
            if (g.u && g.level) states.push(snapshot(g, step));
        } };
        output = structuredClone(outputs(await runSegment({ ...part, storage: new InMemoryStorage() })));
    } catch (e) { error = errorRow(e); }
    finally {
        if (previous) Object.defineProperty(globalThis, '__step_snapshot', previous);
        else delete globalThis.__step_snapshot;
    }
    assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis, '__step_snapshot'), previous);
    const texts = (output?.screens || []).map(screen => decodeScreen(screen)
        .map(row => row.map(renderCell).join('').trimEnd()).join('\n'));
    return { states, output, texts, error };
}

function compressStates(states) {
    const runs = [];
    for (const { step, ...value } of states) {
        const last = runs.at(-1);
        if (last && last.last + 1 === step && equal(last.value, value)) last.last = step;
        else runs.push({ first: step, last: step, value });
    }
    return runs;
}
// END OBSERVATION HELPERS

const cases = [], nativeResults = [];
// BEGIN CASE EXECUTION
for (const [index, part] of recipe.segments.entries()) {
    const observed = await ordinary(part, true);
    const plain = await ordinary(part, false);
    let delayed;
    try { delayed = { output: await deferred(part), error: null }; }
    catch (e) { delayed = { output: null, error: errorRow(e) }; }
    const analysis = analyze(predictions[index], observed, plain, delayed);
    const row = { ...analysis, negative: predictions[index].negative,
        statesSHA256: hash(observed.states), observedStates: observed.states.length,
        stateRuns: compressStates(observed.states),
        hashes: observed.output ? hashes(observed.output) : null,
        plainHashes: plain.output ? hashes(plain.output) : null,
        deferredHashes: delayed.output ? hashes(delayed.output) : null,
        errors: { observed: observed.error, plain: plain.error, deferred: delayed.error },
        boundaries: observed.output?.screens.length ?? 0,
        calls: observed.output?.calls.length ?? 0,
        frames: observed.output?.frames.reduce((n, frames) => n + frames.length, 0) ?? 0,
        phaseStates: predictions[index].phases.map(p => ({ name: p.name, step: p.after,
            state: observed.states.find(s => s.step === p.after) ?? null })),
        feedback: [...new Set(observed.texts.map(t => t.split('\n')[0]).filter(Boolean))],
        slotTitles: [...new Set(observed.texts.flatMap(t =>
            t.match(/Current skills:\s+\(-?\d+ slots? available\)/g) || []))],
        nativeExecutions: 0 };
// END CASE EXECUTION

    assert.equal(row.passed, row.total, `${part.name}: every original predicate must pass`);
    assert.equal(shaBytes(serialized(row)), contracts[index].caseSHA256, `${part.name}: whole case`);
    assert.equal(row.statesSHA256, contracts[index].statesSHA256);
    const result = compareSegment(index, native.segments[index], plain.output);
    assert.ok(exact(result), `${part.name}: complete original C comparison`);
    assert.deepEqual(result, compositionNative.results[index]);
    cases.push(row);
    nativeResults.push(result);
}
const allChecks = cases.flatMap(c => c.checks);
const group = name => {
    const rows = allChecks.filter(c => c.group === name);
    return { passed: rows.filter(c => c.passed).length, total: rows.length };
};
const checks = { passed: allChecks.filter(c => c.passed).length, total: allChecks.length,
    qualifiedCases: cases.filter(c => c.producerQualified).length, cases: 4,
    producer: group('producer'), source: group('source'), neutrality: group('neutrality'),
    failures: [], nativeExecutions: 0 };
assert.deepEqual(checks, read('candidate-checks.json'));
assert.equal(serialized([cases[2]]), bytes('original-negative-rows.json').toString());
assert.deepEqual(nativeResults[2], baselineNative.results[2]);
const report = { passed: true, checks,
    native: { passed: nativeResults.filter(exact).length, total: 4,
        boundaries: nativeResults.reduce((n, r) => n + r.boundaries.actual, 0),
        calls: nativeResults.reduce((n, r) => n + r.calls.actual, 0),
        frames: nativeResults.reduce((n, r) => n + r.frames.actual, 0) },
    cases: cases.map(c => ({ index: c.index, name: c.name,
        caseSHA256: shaBytes(serialized(c)), statesSHA256: c.statesSHA256, hashes: c.hashes, checks: c.total })),
    nativeResults, negativeControl: { index: 2, wholeCaseByteEqual: true, wholeNativeRowEqual: true, hashes: 5 },
    rawSHA256, recipeSHA256 };
assert.deepEqual(report, expected);
if (reportPath) fs.writeFileSync(reportPath, serialized(report), { flag: 'wx' });
console.log(JSON.stringify({ passed: true, checks: [151, 151], neutrality: [8, 8], native: [4, 4],
    negativeHashes: 5, reportSHA256: shaBytes(serialized(report)) }));
