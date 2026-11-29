// Exact tracked C, source and input evidence precedes all gameplay imports.
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync, existsSync, statSync} from 'node:fs';
import {dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {branchAssertionErrors, recordingIntegrityErrors} from './gen-sessions/assertions.mjs';
import {decodeScreen} from './gen-sessions/screen-decode.mjs';
import * as frozenScreen from '../frozen/screen-decode.mjs';

assert.ok(process.argv.length <= 3 && (process.argv[2] === undefined
    || (process.argv[2] && !process.argv[2].startsWith('-'))),
    'usage: pick-nasty-rogue-gate.mjs [new-compact-report.json]; no selectors');
const reportPath = process.argv[2] || null;
assert.ok(!reportPath || (!existsSync(reportPath) && statSync(dirname(reportPath)).isDirectory()),
    'report must be an exclusive new path in an existing directory');
const root = new URL('../', import.meta.url);
const bytes = path => readFileSync(new URL(path, root));
const sha = value => createHash('sha256').update(value).digest('hex');
const evidence = 'tools/gen-sessions/evidence/pick-nasty-rogue/';
const evidencePins = {
  "README.md": "976ca8600c189502312db391e231cd2b27efdd6a0d2fbb871afe78725a7c8786",
  "baseline-native.json": "d14fb47d089f332f2a42df9e42be30017529c331b36497b8e29ad711989368fb",
  "body-preservation-initial.json": "821be9087d0d0690f372108759a218e20f1e21ec8bf6589c00a67a6c50e575ca",
  "body-preservation.json": "9e618985d5de4d853a71833a0f1cbbcc2b8026e97550dfcee6754976d901c3c7",
  "candidate-adaptation.json": "71286955e72e94ce22747c24d3052c2ea5147d77f2972d1fa0dd3200545bb3fe",
  "candidate-case-0.json": "c2fbda13f41d29eb53b9efa1b593f7c3f6b8b86ad14547dd012af68189f0c5f2",
  "candidate-native.json": "ce70977a6957828b1a8037a6f724297c50fd955ee59cfd3febb98c4b79f35138",
  "candidate-validation.json": "45038830dc60ba71955c487ddca346fcda7b1e1a11861d50fb17973ec7f05aac",
  "history/candidate322-validation.json": "45038830dc60ba71955c487ddca346fcda7b1e1a11861d50fb17973ec7f05aac",
  "history/composed337-comparison.json": "cf61f819db151279c1bd6aa2bf8463f6ebf2042bb51de5704f7de84a29fdf86e",
  "history/composed337-setup-failure.json": "ba54562908330af3625866f5d1625ea441117c767d1e7338f32d948e8ba923b1",
  "history/corrected33-comparison.json": "d2d38d23d289ffd4da0bcfbd4a99202ba8ad58306c2e59fe5ef47678d6a2279d",
  "history/corrected33-summary.json": "5a239e225bc3cbe178bc12759f84982b1383d93e4f4002c8f8e507b8562be0d3",
  "history/failed29-case-0.json": "afe865da4bea90757819cb3bae2415ef98db7e1a14b7d160e82c84d19521a7cb",
  "history/failed29-case-1.json": "7da73e485c5f82d158174278f6d9d89491a4f27eb229ed8abe0e1dd73a677fa3",
  "history/failed29-diagnosis.json": "565ab0aaf58ea2d5f322507ac7f0861b96bca98916b76e1ff9017c654690055e",
  "history/failed29-summary.json": "372fcbefa1893634c298b523e395b207b13ba97566a511127720c670f15da35c",
  "history/source40-summary.json": "401a97a9c988d1b495ff9dba3ab676dc7b4fd52ee531782dbb022720eb5058f0",
  "input-derivation.json": "da9295a1f832b2dda34ae29de19bf46cc5424c59e2a95c2a0d5dc6a7282bad18",
  "input-lock.json": "f794c6fc52abc2bcc73b6802445afa6ab98c5cff12035b6e6602016159bc4302",
  "metadata-derivation.json": "465d2e517c4959eb278ca285134826f00a51bd590c8be7e5b67b8facaf5526d9",
  "minimal.session.json": "55bea1cab7881be53c80832641d0067d3f74daaadfa51b9551b5d7fe3f899a1c",
  "native-recording.json": "8188847600d40219cc30fe55ba727196cc0ae1fb14c0b313a82dd80c729a3faf",
  "native-windows.json": "6da8f321fef9522c2bd4dab43c8a8e7c55235cc66323fd2a90cafee1f5680d66",
  "negative-hashes.json": "fca5d46580068c7142e1b16fac55b00bfadd90ab2e4f257dbdea4ecc61c55f01",
  "original-compare-native.mjs": "c2663cfbb2c30e5b114d8e64a0519ec70e2a86580ab9add67d7646e89f87b876",
  "original-native-preflight.mjs": "13d70b3133a25e4ccfdaad509141a5ee5df3c594a88c833c17ddab455729adce",
  "original-probe.mjs": "499d8dc4b6e7db61f301dc9189099349ba9b6a8b06d8b653bca7e20754f620d3",
  "original-recipe.json": "74f6c7b1129d3982d43826245fa5683c87ef619e400503991b9b448cfd94e652",
  "original-single-proposal.json": "ecd60719de54e21695c2aebc8a3bb8a635027933d332e2e519a80bbae83e1865",
  "predictions.json": "6c7a813f24a8d24e9bb0d4ad03c13f890b59d7393cda607ed01e21f5208c1163",
  "provenance.json": "8fd63a4e2379841d8f26bc1b2e509f122e05f258c5e6dee7c11350af083a5423",
  "source-case-0.json": "aa04891d0dcda8bb3f21e2dd90490369b772aa93477a358f9482588e96704436",
  "source-case-1.json": "4658d91b623ccd0423896d0a538c27a9003cdbd7617f5faa47125062c92a82c1",
  "source-case-2.json": "0838c6025db6bbe59bf6282d6b10058e026c04d3255f358e9d094946c462fa1b",
  "source-checks.json": "cc0d736e473f04150887b7afa8996e79c9d1baaab9c6d222059ff1ecef6f56f8",
  "source-pins.json": "dbd99c2a411e577315e0051a34b7d843baaa25c84582b0bb36793593d8d7d33b",
  "source-review.md": "84ec3846091df4f0097305a8c5b07519f53b22bce8a7ce3c8497873667bed7a1"
};
function pinned(path, digest) {
    const value = bytes(path);
    assert.equal(sha(value), digest, 'tracked evidence: ' + path);
    return value;
}
for (const [name, digest] of Object.entries(evidencePins)) pinned(evidence + name, digest);
const read = name => JSON.parse(pinned(evidence + name, evidencePins[name]));
const provenance = read('provenance.json');
const inputLock = read('input-lock.json');
const receipt = read('metadata-derivation.json');
const original = read('original-recipe.json');
const primaryBytes = pinned('tools/gen-sessions/recipes/pick-nasty-rogue.json',
    '20a9fb95d17fe36404606507bcd6b39902394a303a891f355fb01c32cb3df813');
const recipe = JSON.parse(primaryBytes), input = read('minimal.session.json');
const predictions = read('predictions.json'), predicates = read('native-windows.json');
const table = read('source-checks.json').rows;
assert.equal(table.length, 44);
assert.equal(receipt.originalRecipeSHA256, evidencePins['original-recipe.json']);
assert.equal(receipt.primaryRecipeSHA256, sha(primaryBytes));
assert.equal(receipt.minimalInputSHA256, evidencePins['minimal.session.json']);
assert.equal(receipt.sourceInputLockSHA256, evidencePins['input-lock.json']);
assert.equal(receipt.nativeWindowsSHA256, evidencePins['native-windows.json']);
assert.equal(receipt.sourceSealSHA256,
    provenance.packets['pick-nasty-rogue-four-cohort-source-audit'].sealSHA256);
assert.equal(inputLock.recipeSHA256, evidencePins['original-recipe.json']);
const restoredMetadata = structuredClone(recipe);
for (const [key, change] of Object.entries(receipt.changedRootFields)) {
    assert.deepEqual(recipe[key], change.newValue);
    if (change.oldPresent) restoredMetadata[key] = change.oldValue;
    else delete restoredMetadata[key];
}
assert.equal(sha(JSON.stringify(restoredMetadata, null, 2) + '\n'), receipt.originalRecipeSHA256);
assert.deepEqual(recipe.segments, original.segments);
const fields = ['name', 'seed', 'datetime', 'nethackrc', 'moves'];
const tuples = parts => parts.map(s => fields.map(field => ({
    field, present: Object.hasOwn(s, field), value: s[field],
})));
assert.deepEqual(tuples(input.segments), tuples(recipe.segments));
assert.equal(sha(JSON.stringify(tuples(recipe.segments))), inputLock.fiveFieldPresenceTupleSHA256);
assert.equal(inputLock.fiveFieldPresenceTupleSHA256,
    'df18e33d4de98470fe1471f5fd6881330eaf838a15e03b0be239c8735e734146');
assert.deepEqual(receipt.allKeysSHA256, inputLock.allKeysSHA256);
assert.deepEqual(recipe.segments.map(s => s.moves.length), [153, 133, 141]);
const initial = read('original-single-proposal.json');
for (const [i, part] of recipe.segments.entries()) {
    assert.deepEqual(Object.keys(part).sort(), [...fields].sort());
    assert.equal(sha(JSON.stringify([...part.moves])), inputLock.allKeysSHA256[i]);
    const old = initial.segments[i], split = old.moves.indexOf('\x07');
    for (const field of ['seed', 'datetime', 'nethackrc']) assert.equal(part[field], old[field]);
    assert.equal(part.moves, old.moves.slice(0, split) + old.moves.slice(split).repeat(4));
    assert.equal(predictions[i].windows.length, 4);
    for (const w of predictions[i].windows) {
        assert.equal(part.moves[w.commandIndex], '\x07');
        assert.equal(part.moves.indexOf('\r', w.commandIndex), w.nameEnterIndex);
        assert.equal(part.moves.slice(w.commandIndex, w.lastBoundary), old.moves.slice(split));
    }
}
assert.equal(recipe.source, 'c');
assert.equal(input.version, 5);
assert.equal(input.source, 'c');
assert.equal(recipe.requireBranchAssertions, true);
assert.deepEqual(input.branchAssertions, recipe.branchAssertions);
assert.deepEqual(input.branches, recipe.branches);
assert.deepEqual(input.coverage, recipe.coverage);
assert.deepEqual(recipe.branchAssertions.map(r => r.segment), [0, 1, 2]);
assert.deepEqual(recipe.branchAssertions.map(r => r.branch), recipe.branches);
assert.deepEqual(branchAssertionErrors(recipe), []);
const rawSHA256 = 'f1d00ec3d0923086565eedbb535392079086ded1766d0b4d3a200503718273b4';
const rawBytes = pinned('tools/gen-sessions/generated/pick-nasty-rogue.session.json', rawSHA256);
assert.equal(rawBytes.length, 550279);
const raw = JSON.parse(rawBytes), native = raw;
assert.deepEqual(Object.keys(raw).sort(), Object.keys(input).sort(), 'all root fields');
for (const key of Object.keys(input).filter(k => k !== 'segments'))
    assert.deepEqual(raw[key], input[key], 'root ' + key);
assert.equal(raw.source, 'c');
assert.equal(raw.version, 5);
assert.equal(raw.segments.length, 3);
assert.deepEqual(tuples(raw.segments), tuples(recipe.segments));
for (const [i, actual] of raw.segments.entries()) {
    const wanted = input.segments[i];
    assert.deepEqual(Object.keys(actual).sort(), Object.keys(wanted).sort());
    assert.deepEqual(actual.steps.map(s => s.key), [null, ...wanted.moves], `case${i} every key`);
    assert.equal(actual.steps.length, wanted.moves.length + 1);
}
assert.deepEqual(recordingIntegrityErrors(raw), []);
assert.deepEqual(branchAssertionErrors(recipe, raw), []);
const recording = read('native-recording.json');
assert.equal(recording.rawSHA256, rawSHA256);
assert.equal(recording.primaryRecipeSHA256, sha(primaryBytes));
assert.equal(recording.inputSHA256, evidencePins['minimal.session.json']);
assert.equal(recording.cExecutions, 1);
assert.equal(recording.exactInputsAndNativeWindows, true);
assert.equal(recording.calls, 9042);
assert.equal(recording.frames, 0);

    const cases = [];
    for (const item of predicates.cases) {
        const segment = raw.segments[item.case], windows = [];
        for (const w of item.windows) {
            const prompt = segment.steps.slice(w.promptFrom, w.promptTo + 1)
                .map(s => decodeScreen(s.screen).join('\n')).join('\n');
            const output = segment.steps.slice(w.outputFrom, w.outputTo + 1);
            assert.ok(prompt.includes(w.promptText), `case${item.case} creation${w.creation} typed prompt`);
            assert.ok(output.some(s => decodeScreen(s.screen).join('\n').includes(w.appearanceText)),
                `case${item.case} creation${w.creation} appearance`);
            const tagged = output.flatMap((s, offset) => (s.rng || []).map(entry => ({
                step: w.outputFrom + offset, entry,
            })));
            const groups = [];
            for (const call of tagged.filter(t => t.entry.includes('pick_nasty('))) {
                const match = /^rn2\(44\)=(\d+) @ pick_nasty\(wizard\.c:(541|551)\)$/.exec(call.entry);
                assert.ok(match, 'exact pinned pick_nasty sites: ' + call.entry);
                const value = Number(match[1]), line = Number(match[2]);
                assert.ok(value >= 0 && value < table.length);
                const entry = {...call, line, index: value, name: table[value].name,
                    symbol: table[value].symbol};
                if (line === 541) groups.push([entry]);
                else {
                    assert.ok(groups.length, 'retry must follow a first owner draw');
                    groups.at(-1).push(entry);
                }
            }
            for (const group of groups) {
                const uppercase = /^[A-Z]$/.test(group[0].symbol);
                const expected = item.actualRogueFromSourceProbe && !uppercase ? 2 : 1;
                assert.equal(group.length, expected, `case${item.case} creation${w.creation} C retry count`);
                if (group.length === 2) assert.equal(group[1].line, 551);
            }
            if (item.ownerExpected) {
                assert.ok(tagged.some(t => t.entry.includes('select_newcham_form(mon.c:')),
                    `case${item.case} creation${w.creation} sandestin shape gate`);
            } else {
                assert.equal(groups.length, 0, 'kitten must not enter pick_nasty');
                assert.ok(!tagged.some(t => t.entry.includes('select_newcham_form(')));
            }
            windows.push({creation: w.creation, from: w.outputFrom, to: w.outputTo, groups});
        }
        if (item.ownerExpected) assert.ok(windows.some(w => w.groups.length > 0));
        cases.push({case: item.case, windows});
    }
    const positive = predicates.positiveRequirement;
    const positiveGroups = cases[positive.case].windows[positive.creation].groups;
    assert.ok(positiveGroups.filter(g => /^[A-Z]$/.test(g[0].symbol)).length
        >= positive.minimumUppercaseFirstInvocations, 'required first-uppercase positive window');
    const lower = predicates.permittedLowercaseRequirement;
    const lowerGroups = cases[lower.case].windows[lower.creation].groups;
    assert.ok(lowerGroups.filter(g => !/^[A-Z]$/.test(g[0].symbol) && g.length === 2).length
        >= lower.minimumNonuppercaseFirstInvocations, 'permitted nonuppercase retry on actual Rogue');

// Source locations are metadata, derived before gameplay from unique owner contexts.
// These values never replace or normalize an actual observer trace.
function derivePickSites(source) {
    const owners = [...source.matchAll(/^export function pick_nasty\(difcap\) \{\n[\s\S]*?^\}/gm)];
    assert.equal(owners.length, 1, 'one complete pick_nasty owner');
    const owner = owners[0];
    assert.equal([...owner[0].matchAll(/rn2\(nasties\.length\)/g)].length, 2,
        'exact first and optional-retry owner draws');
    const firstText = '    let res = nasties[rn2(nasties.length)];       /* ROLL_FROM */';
    const retryText = '            res = nasties[rn2(nasties.length)];';
    const guard = "    if (Is_rogue_level(game.u?.uz)) {\n"
        + "        const sym = def_monsyms[game.mons[res].mlet];\n"
        + "        /* C checks the initial selection's default symbol before\n"
        + "           the difficulty, genocide, and Gehennom substitutions. */\n"
        + "        if (!('A' <= sym && sym <= 'Z'))\n"
        + retryText + '\n    }';
    for (const context of [firstText, guard, retryText])
        assert.equal(owner[0].split(context).length, 2, 'unique actual owner context');
    assert.ok(owner[0].indexOf(firstText) < owner[0].indexOf(guard));
    assert.ok(owner[0].indexOf(guard) < owner[0].indexOf('    let alt = res;'));
    assert.match(source, /^import \{ def_monsyms \} from '\.\/drawing_data\.js';$/m);
    const line = text => source.slice(0, owner.index + owner[0].indexOf(text)).split('\n').length;
    return {firstPickLine: line(firstText), retryLine: line(retryText),
        ownerSHA256: sha(owner[0]), firstText, retryText};
}
const wizardSource = bytes('js/wizard.js').toString();
const sites = derivePickSites(wizardSource);
function deriveCallerSite(source) {
    const owners = [...source.matchAll(/^export function select_newcham_form\(mon\) \{\n[\s\S]*?^\}/gm)];
    assert.equal(owners.length, 1, 'one complete select_newcham_form owner');
    const owner = owners[0];
    const context = '    case PMNAMES.PM_SANDESTIN:\n'
        + '        if (rn2(7))\n'
        + '            mndx = pick_nasty(game.mons[PMNAMES.PM_ARCHON].difficulty - 1);\n'
        + '        break;';
    assert.equal(owner[0].split(context).length, 2, 'unique sandestin selector draw');
    const offset = owner.index + owner[0].indexOf(context) + context.indexOf('        if');
    return {line: source.slice(0, offset).split('\n').length, ownerSHA256: sha(owner[0])};
}
const monSource = bytes('js/mon.js').toString(), callerSite = deriveCallerSite(monSource);
const lock = {firstPickLine: sites.firstPickLine, retryLine: sites.retryLine,
    callerLine: callerSite.line};
const sourceProbe = bytes(evidence + 'original-probe.mjs').toString();
const installedGate = readFileSync(new URL(import.meta.url), 'utf8');
const preservation = read('body-preservation.json');
assert.deepEqual(preservation.regions, read('body-preservation-initial.json').regions);
for (const region of preservation.regions) {
    // Search only the executable body, after the end of the data preflight.
    const body = installedGate.slice(installedGate.indexOf('// BEGIN ' + 'ORIGINAL OBSERVER'));
    const actual = body.slice(body.indexOf(region.start), body.indexOf(region.end));
    let expected = sourceProbe.slice(sourceProbe.indexOf(region.start), sourceProbe.indexOf(region.end));
    assert.equal(sha(expected), region.sha256);
    assert.equal(Buffer.byteLength(expected), region.bytes);
    for (const relocation of preservation.relocations) {
        if (!expected.includes(relocation.from)) continue;
        assert.equal(expected.split(relocation.from).length, 2);
        expected = expected.replace(relocation.from, relocation.to);
    }
    assert.equal(actual, expected, 'original bytes with only declared source-site relocation');
}
const expectedCases = [read('candidate-case-0.json'), read('source-case-1.json'), read('source-case-2.json')];
const sourceCases = [0, 1, 2].map(i => read(`source-case-${i}.json`));
const expectedNative = read('candidate-native.json'), baselineNative = read('baseline-native.json');
const expectedNegatives = read('negative-hashes.json');
const exact = r => r.fullStyleExact && r.frozenScreenCursorExact && r.fullRngExact && r.animationExact;
assert.equal(baselineNative.filter(exact).length, 2);
assert.ok(expectedNative.every(exact));
assert.equal(sourceCases.flatMap(r => r.checks).length, 127);
assert.equal(sourceCases.flatMap(r => r.checks).filter(r => r.pass).length, 126);
assert.equal(read('history/failed29-summary.json').passed, 51);
assert.equal(read('history/corrected33-summary.json').passed, 69);
for (const i of [1, 2]) assert.deepEqual(expectedNative[i], baselineNative[i]);
assert.equal(Object.values(expectedNegatives).flatMap(r => Object.keys(r.hashes)).length, 10);
// Before execution, declare every allowed actual difference from the historical rows.
const permittedSiteDifferences = expectedCases.map(row => row.traces.flatMap((trace, i) => {
    const originalSites = {...provenance.originalSites, callerLine: 4220};
    assert.ok(['pick_nasty', 'select_newcham_form'].includes(trace.owner));
    const key = trace.owner === 'select_newcham_form' ? 'callerLine'
        : Object.keys(provenance.originalSites).find(k => provenance.originalSites[k] === trace.line);
    assert.ok(key, 'historical owner trace is exactly one pinned draw site');
    assert.equal(trace.line, originalSites[key]);
    return trace.line === lock[key] ? [] : [{path: `/traces/${i}/line`, before: trace.line, after: lock[key]}];
}));
pinned('tools/gen-sessions/assertions.mjs', 'aed2dfe01e18cb2e8b0d62e389ab9d8a9c02b0e3e98d4e427fcead4c228e3adc');
pinned('tools/gen-sessions/screen-decode.mjs', '0831fd4db121dab1d3c8f80efac29c68ce50f67fedbb49f2bd7c21371244dae0');
pinned('tools/half-damage-reader-observe.mjs', '201cdafe4409d5d58414c1d0ebc0449c32b29834cdf35c72c151a555d9031d07');
pinned('frozen/screen-decode.mjs', 'cb4a0fbfed3dda28c14736e6ae9c8b9eb8c87d75916c50d6df80f40eb0368cbe');
const preflight = {pass: true, beforeGameImports: true, rawSHA256, source: 'c', version: 5,
    cases: 3, keys: 427, boundaries: 430, exactFiveFieldsPresenceAndValues: true,
    everyKeyAndRootMetadata: true, integrity: true, primaryBranches: 3, nativeWindows: 12};
// END DATA PREFLIGHT

// All tested modules and the deferred helper are imported only after the checks above.
const {runSegment} = await import('../js/jsmain.js');
const {InMemoryStorage} = await import('../js/storage.js');
const state = await import('../js/gstate.js');
const {Is_rogue_level} = await import('../js/const.js');
const {Protection_from_shape_changers} = await import('../js/youprop.js');
const {PMNAMES} = await import('../js/monst_data.js');
const {def_monsyms} = await import('../js/drawing_data.js');
const {getRngLog, rngLogLength} = await import('../js/rng.js');
const {outputs, hashes, hash, deferred} = await import('./half-damage-reader-observe.mjs');
const nativeResults = [], reports = [];

const compareSegment = (() => {
const {decodeScreen, renderCell, diffCell} = frozenScreen;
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

return compareSegment;
})();

// BEGIN ORIGINAL OBSERVER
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
                assert.equal(t.line, lock.callerLine); assert.match(t.entry, /^rn2\(7\)=[0-6]$/);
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
    nativeResults.push(compareSegment(index, native.segments[index], plain));
}

// END ORIGINAL ASSERTIONS AND FRESH OUTPUT COLLECTION
// Every difference is reported at its exact JSON path. Actual rows remain untouched.
function differences(before, after, path = '') {
    if (JSON.stringify(before) === JSON.stringify(after)) return [];
    if (before && after && typeof before === 'object' && typeof after === 'object'
        && Array.isArray(before) === Array.isArray(after)) {
        const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])];
        return keys.flatMap(key => differences(before[key], after[key], path + '/' + key));
    }
    return [{path, before, after}];
}
const reportBytes = value => JSON.stringify(value, null, 2) + '\n';
const caseComparisons = reports.map((row, index) => {
    const actualDifferences = differences(expectedCases[index], row);
    assert.deepEqual(actualDifferences, permittedSiteDifferences[index],
        `case${index}: only predeclared source-site metadata can differ`);
    for (const mode of ['observed', 'plain', 'deferred'])
        assert.deepEqual(row.modes[mode], expectedCases[index].modes[mode]);
    if (index > 0) {
        assert.deepEqual(row.modes.observed.hashes, expectedNegatives[row.name].hashes);
        assert.deepEqual(nativeResults[index], baselineNative[index]);
    }
    return {index, expectedSHA256: sha(reportBytes(expectedCases[index])),
        actualSHA256: sha(reportBytes(row)), originalBytesEqual: actualDifferences.length === 0,
        everyActualDifference: actualDifferences, allOtherFieldsExact: true,
        stateTraceSHA256: row.stateTraceSHA256, fiveStreamHashes: row.modes.observed.hashes,
        observedPlainDeferredEqual: row.neutral, producerQualified: row.producerQualified,
        checks: row.checks.length, passed: row.checks.filter(c => c.pass).length};
});
assert.deepEqual(nativeResults, expectedNative, 'all three complete native rows unchanged');
assert.ok(nativeResults.every(exact));
assert.ok(nativeResults.every(r => r.calls.discardedEntries === 0));
const negativeHashes = Object.fromEntries(reports.slice(1).map(r => [r.name, {
    qualified: r.producerQualified && r.neutral, hashes: r.modes.observed.hashes}]));
assert.equal(sha(reportBytes(negativeHashes)), evidencePins['negative-hashes.json']);
const failures = reports.flatMap(r => r.checks.filter(c => !c.pass).map(c => ({case: r.index, ...c})));
assert.deepEqual(failures, []);
assert.equal(reports.flatMap(r => r.checks).length, 127);
assert.ok(reports.every(r => r.producerQualified && r.neutral));
const report = {pass: true, preflight, checks: 127, passed: 127, failures,
    currentWizardSHA256: sha(bytes('js/wizard.js')), sourceSites: sites,
    currentMonSHA256: sha(bytes('js/mon.js')), callerSite,
    originalSites: provenance.originalSites, caseComparisons,
    negativeHashCount: 10, negativeHashesSHA256: sha(reportBytes(negativeHashes)),
    native: nativeResults, nativeReportSHA256: sha(reportBytes(nativeResults)),
    nativeFromThisInvocationPlainOutputs: true, additionalNativeReplays: 0,
    history: {source: '126/127', baselineNative: '2/3', failedObserver: '51/70', missedPositive: '69/70'},
    coverage: 'Initial sandestin owner selection; Rogue kittens and off-Rogue controls. No whole-owner closure.'};
if (reportPath) writeFileSync(reportPath, reportBytes(report), {flag: 'wx'});
console.log(JSON.stringify(report));
