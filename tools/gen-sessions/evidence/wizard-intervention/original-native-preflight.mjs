import assert from 'node:assert/strict';
import {readFileSync, readlinkSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve, dirname} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

// Metadata and recorded-data validation only. No gameplay import or execution.
const root = dirname(fileURLToPath(import.meta.url));
const bytes = p => readFileSync(resolve(root, p));
const json = p => JSON.parse(bytes(p));
const sha = b => createHash('sha256').update(b).digest('hex');
const hash = v => sha(JSON.stringify(v));
const pin = p => {
    const b = bytes(p.path);
    assert.equal(sha(b), p.sha256, p.path);
    assert.equal(b.length, p.bytes, p.path);
};
function manifest(packet, seal) {
    const path = resolve(root, packet, 'MANIFEST.json');
    assert.equal(sha(bytes(path)), seal.manifestSHA256);
    const m = json(path);
    assert.equal(Object.keys(m.files).length, seal.members);
    for (const [name, p] of Object.entries(m.files))
        pin({...p, path: resolve(root, packet, name)});
    for (const [name, target] of Object.entries(m.linkedDirectories || {}))
        assert.equal(readlinkSync(resolve(root, packet, name)), target);
    if (m.linkedRuntimeDirectory) {
        const l = m.linkedRuntimeDirectory;
        assert.equal(readlinkSync(resolve(root, packet, l.path)), l.linkTarget);
    }
}
manifest('.', json('SEAL.json'));
const lock = json('derivation-lock.json');
for (const p of lock.priorPackets) {
    pin(p.seal); pin(p.manifest);
    manifest(p.packet, json(p.seal.path));
}
for (const key of ['originalRecipe', 'originalPredictions', 'originalInputLock',
    'originalProbe', 'originalReport', 'originalChecks', 'originalNegativeHashes', 'runtime'])
    pin(lock[key]);
for (const [path, p] of Object.entries(lock.lockedFiles)) pin({...p, path});
for (const p of json('source-pins.json')) pin(p);

const primary = json('primary-recipe.json');
const original = json(lock.originalRecipe.path);
const predictions = json(lock.originalPredictions.path);
const windows = json('window-predicates.json');
const {branches, requireBranchAssertions, branchAssertions, ...unchanged} = primary;
assert.deepEqual(unchanged, original);
assert.deepEqual(lock.onlyRootAdditions, ['branches', 'requireBranchAssertions', 'branchAssertions']);
assert.deepEqual(lock.segmentChanges, []);
assert.equal(requireBranchAssertions, true);
assert.equal(branches.length, 3);
assert.deepEqual(branchAssertions.map(a => [a.branch, a.segment]), branches.map((b,i) => [b,i]));
assert.deepEqual(primary.segments.map(s => lock.fields.map(field => ({field,
    present: Object.hasOwn(s, field), valueSHA256: hash(s[field])}))), lock.fieldPins);
for (const [i,s] of primary.segments.entries()) {
    assert.deepEqual({segment:i,count:s.moves.length,sha256:sha(s.moves)}, lock.keys[i]);
    for (const phase of ['creation', 'removal', 'prayer'])
        assert.deepEqual(windows.cases[i].windows[phase], predictions[i].phases[phase]);
}
const oldChecks = json(lock.originalChecks.path);
assert.deepEqual([oldChecks.passed, oldChecks.total, oldChecks.negativeHashes], [56,64,10]);
const helper = await import(pathToFileURL(resolve(root, '../../../tools/gen-sessions/assertions.mjs')));
const {decodeScreen} = await import(pathToFileURL(resolve(root, '../../../tools/gen-sessions/screen-decode.mjs')));
assert.deepEqual(helper.branchAssertionErrors(primary), []);
assert.ok(process.argv.length <= 3, 'usage: node verify.mjs [parent-native.session.json]');
const report = {metadataLock:'PASS', originalTuples:3, keys:lock.keys.map(k=>k.count),
    originalResultPreserved:'56/64', negativeHashesPreserved:10, sourceRuntime:'36978614',
    newGameplayRuns:0, nativeExecution:0, nativeDataValidation:'pending'};

if (process.argv[2]) {
    const rawPath = resolve(process.argv[2]);
    const rawBytes = bytes(rawPath), raw = JSON.parse(rawBytes);
    assert.equal(raw.source, 'c'); assert.equal(raw.version, 5);
    for (const [key,value] of Object.entries(primary))
        if (key !== 'segments') assert.deepEqual(raw[key], value, `root ${key}`);
    assert.equal(raw.segments.length, 3);
    for (const [i,s] of raw.segments.entries()) {
        for (const field of lock.fields) {
            assert.equal(Object.hasOwn(s,field), Object.hasOwn(primary.segments[i],field), `${i} presence ${field}`);
            assert.deepEqual(s[field], primary.segments[i][field], `${i} ${field}`);
        }
        assert.ok(Array.isArray(s.steps) && s.steps.length > 0);
        assert.ok(s.steps.length <= s.moves.length + 1);
        for (const [k,step] of s.steps.entries()) {
            assert.equal(step.key, k === 0 ? null : s.moves[k-1], `${i} key ${k}`);
            assert.equal(typeof step.screen, 'string');
            assert.ok(Array.isArray(step.rng) && step.rng.every(x=>typeof x==='string'));
        }
    }
    assert.deepEqual(helper.recordingIntegrityErrors(raw), []);
    assert.deepEqual(helper.branchAssertionErrors(primary, raw), []);
    const init = new RegExp(windows.initialization.callPattern);
    const summaries = [];
    for (const c of windows.cases) {
        const s = raw.segments[c.segment];
        const {creation, removal, prayer} = c.windows;
        const end = c.protectedPrayer ? prayer.end : removal.end;
        assert.ok(s.steps.length > end, `${c.name}: required producer window incomplete`);
        const screens = (start,end) => s.steps.slice(start,end+1).map((step,n)=>({
            step:start+n, text:decodeScreen(step.screen).slice(0,3).join('\n')}));
        const has = (start,end,text) => screens(start,end).some(x=>x.text.includes(text));
        if (c.createsWizard)
            assert.ok(has(creation.start,creation.end,c.creationMessage), `${c.name}: actual creation`);
        else
            assert.equal(has(0,removal.end,'The Wizard of Yendor appears next to you.'), false);
        assert.ok(has(removal.start,removal.end,c.removalMessage), `${c.name}: removal text`);
        const calls = s.steps.slice(0,removal.end+1).flatMap((step,k)=>step.rng
            .map(text=>({step:k,text,match:init.exec(text)})).filter(x=>x.match));
        assert.equal(calls.length,c.initializationCallsThroughRemoval, `${c.name}: initialization prefix`);
        const inRemoval = calls.filter(x=>x.step>removal.start && x.step<=removal.end);
        assert.equal(inRemoval.length,c.initializationCallsInRemoval, `${c.name}: initialization window`);
        for (const x of calls) {
            const value = Number(x.match[1]);
            assert.ok(value>=windows.initialization.resultMinimum && value<=windows.initialization.resultMaximum);
        }
        if (c.protectedPrayer) {
            const view = screens(prayer.start,prayer.end);
            const force = view.find(x=>x.text.includes(c.prayerPrompt)
                && s.moves.charCodeAt(x.step)===c.forceAnswerCode);
            const light = view.find(x=>x.text.includes(c.prayerLight) && x.text.includes('--More--')
                && s.moves.charCodeAt(x.step)===c.lightMoreNextKeyCode);
            assert.ok(force && light && force.step<light.step, 'prayer force/light input windows');
        }
        summaries.push({segment:c.segment, producerWindow:'PASS', initializationCalls:calls.map(x=>({
            step:x.step,rawCall:x.text,sourceAssignedCount:Number(x.match[1])+50})),
            recordedBoundaries:s.steps.length, fullInputBoundaries:s.moves.length+1,
            completeInput:s.steps.length===s.moves.length+1});
    }
    report.nativeDataValidation = 'three producer windows PASS; later behavior unasserted';
    report.rawSHA256 = sha(rawBytes);
    report.nativeWindows = summaries;
}
console.log(JSON.stringify(report));
