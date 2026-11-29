// Pure data preflight only. No game imports, recording, replay or output writes.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const root = new URL('./', import.meta.url);
const bytes = path => readFileSync(new URL(path, root));
const read = path => JSON.parse(bytes(path));
const sha = value => createHash('sha256').update(value).digest('hex');
assert.ok(process.argv.length === 2 || process.argv.length === 4,
    'usage: node verify-native.mjs [raw.session.json exact-parent-SHA256]');
const receipt = read('derivation.json');
assert.equal(sha(bytes('source/SEAL.json')), receipt.sourceSealSHA256);
assert.equal(sha(bytes('source/input-lock.json')), receipt.sourceInputLockSHA256);
assert.equal(sha(bytes('source/recipe.json')), receipt.originalRecipeSHA256);
assert.equal(sha(bytes('primary-recipe.json')), receipt.primaryRecipeSHA256);
assert.equal(sha(bytes('minimal.session.json')), receipt.minimalInputSHA256);
assert.equal(sha(bytes('native-windows.json')), receipt.nativeWindowsSHA256);
for (const [name, pin] of Object.entries(read('support-pins.json')))
    assert.equal(sha(bytes('support/' + name)), pin.sha256, name);
const recipe = read('primary-recipe.json'), input = read('minimal.session.json');
const original = read('source/recipe.json'), predicates = read('native-windows.json');
const fields = ['name', 'seed', 'datetime', 'nethackrc', 'moves'];
const tuples = parts => parts.map(s => fields.map(field => ({
    field, present: Object.hasOwn(s, field), value: s[field],
})));
assert.deepEqual(recipe.segments, original.segments);
assert.deepEqual(tuples(input.segments), tuples(recipe.segments));
assert.equal(sha(JSON.stringify(tuples(recipe.segments))), receipt.fiveFieldPresenceTupleSHA256);
assert.deepEqual(recipe.segments.map(s => s.moves.length), [153, 133, 141]);
for (const [i, part] of recipe.segments.entries())
    assert.equal(sha(JSON.stringify([...part.moves])), receipt.allKeysSHA256[i]);
assert.equal(recipe.source, 'c');
assert.equal(input.source, 'c');
assert.equal(input.version, 5);
assert.deepEqual(input.branchAssertions, recipe.branchAssertions);
assert.deepEqual(input.branches, recipe.branches);
assert.deepEqual(input.coverage, recipe.coverage);
assert.equal(input.requireBranchAssertions, true);
// These two copied maintained helpers are data-only, with no game dependency.
const {branchAssertionErrors, recordingIntegrityErrors} = await import('./support/assertions.mjs');
const {decodeScreen} = await import('./support/screen-decode.mjs');
assert.deepEqual(branchAssertionErrors(recipe), []);
if (process.argv.length === 2) {
    console.log(JSON.stringify({pass: true, mode: 'metadata-only', cases: 3,
        keys: 427, boundaries: 430, primaryBranches: 3, nativeRecording: 'pending',
        gameImports: false, writes: false}));
} else {
    const expectedSHA = process.argv[3];
    assert.match(expectedSHA, /^[0-9a-f]{64}$/, 'exact parent raw SHA is mandatory');
    const rawBytes = readFileSync(process.argv[2]);
    assert.equal(sha(rawBytes), expectedSHA, 'raw SHA');
    const raw = JSON.parse(rawBytes);
    assert.deepEqual(Object.keys(raw).sort(), Object.keys(input).sort(), 'all root fields');
    for (const key of Object.keys(input).filter(k => k !== 'segments'))
        assert.deepEqual(raw[key], input[key], 'root ' + key);
    assert.equal(raw.version, 5); assert.equal(raw.source, 'c');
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
    const tablePath = 'source/source/review/source-checks.json';
    assert.equal(sha(bytes(tablePath)), 'cc0d736e473f04150887b7afa8996e79c9d1baaab9c6d222059ff1ecef6f56f8');
    const table = read(tablePath).rows;
    assert.equal(table.length, 44);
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
    console.log(JSON.stringify({pass: true, mode: 'original-C-data-only', rawSHA256: expectedSHA,
        cases: 3, keys: 427, boundaries: 430, primaryBranches: 3,
        rootMetadata: true, everyInputFieldPresenceAndValue: true, everyKey: true,
        recordingIntegrity: true, windows: cases, gameImports: false, writes: false}));
}
