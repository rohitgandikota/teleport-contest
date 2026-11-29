// Pure metadata and recorded-data validation. No game or recorder imports.
import assert from 'node:assert/strict';
import {readFileSync,readlinkSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const root=dirname(fileURLToPath(import.meta.url));
const bytes=name=>readFileSync(resolve(root,name));
const json=name=>JSON.parse(bytes(name));
const sha=value=>createHash('sha256').update(value).digest('hex');
const hash=value=>sha(JSON.stringify(value));
const pin=(name,digest)=>assert.equal(sha(bytes(name)),digest,name);

const seal=json('SEAL.json'), manifest=json('MANIFEST.json');
pin('MANIFEST.json',seal.manifestSHA256);
assert.equal(Object.keys(manifest.files).length,seal.members);
for (const [name,digest] of Object.entries(manifest.files)) pin(name,digest);
for (const [name,target] of Object.entries(manifest.linkedDirectories))
    assert.equal(readlinkSync(resolve(root,name)),target,name);
const lock=json('derivation-lock.json');
for (const prior of lock.priorPackets) {
    pin(prior.packet+'/SEAL.json',prior.sealSHA256);
    pin(prior.packet+'/MANIFEST.json',prior.manifestSHA256);
    const m=json(prior.packet+'/MANIFEST.json');
    assert.equal(Object.keys(m).length,prior.members);
    for (const [name,digest] of Object.entries(m)) pin(prior.packet+'/'+name,digest);
}
for (const [name,digest] of Object.entries(lock.lockedFiles)) pin(name,digest);
for (const row of json('source-pins.json')) {
    pin(row.path,row.fileSHA256);
    const lines=bytes(row.path).toString('utf8').match(/.*(?:\n|$)/g).filter(x=>x.length);
    assert.equal(sha(lines.slice(row.first-1,row.last).join('')),row.rangeSHA256,row.purpose);
}
pin('source-batch/runtime.json',lock.runtimeSHA256);
const runtime=json('source-batch/runtime.json');
assert.equal(Object.keys(runtime).length,280);
for (const [name,digest] of Object.entries(runtime)) pin('source-batch/'+name,digest);

const primary=json('primary-recipe.json'), original=json('source-audit/proposal-recipe.json');
const predictions=json('source-audit/proposal-predictions.json');
const inputLock=json('source-audit/input-proposal-lock.json');
const windows=json('window-predicates.json');
const unchanged=structuredClone(primary);
for (const key of lock.onlyRootAdditions) {
    assert.ok(!Object.hasOwn(original,key),key+' must be a root addition');
    delete unchanged[key];
}
assert.deepEqual(unchanged,original,'only root additions');
assert.equal(JSON.stringify(unchanged,null,2)+'\n',bytes('source-audit/proposal-recipe.json').toString('utf8'));
assert.equal(primary.source,'c'); assert.equal(primary.version,5);
assert.equal(primary.requireBranchAssertions,true);
assert.deepEqual(primary.coverage,['mode.debug']);
assert.deepEqual(primary.branchAssertions.map(a=>[a.branch,a.segment]),primary.branches.map((b,i)=>[b,i]));
assert.equal(primary.branches.length,4);
assert.deepEqual(primary.segments.map(s=>inputLock.fields.map(field=>({field,
    present:Object.hasOwn(s,field),...(Object.hasOwn(s,field)?{value:s[field]}:{})}))),inputLock.tuples);
assert.deepEqual(primary.segments.map(s=>Array.from(s.moves,c=>c.charCodeAt(0))),inputLock.keys);
assert.deepEqual(primary.segments.map(s=>lock.fields.map(field=>({field,present:Object.hasOwn(s,field),
    valueSHA256:hash(s[field])}))),lock.fieldPins);
assert.deepEqual(primary.segments.map((s,i)=>({segment:i,count:s.moves.length,sha256:sha(s.moves)})),lock.keys);
const sourceChecks=json('source-batch/checks.json');
assert.deepEqual([sourceChecks.passed,sourceChecks.total,sourceChecks.failures.length],[179,184,5]);
assert.deepEqual(sourceChecks.producer,{passed:148,total:148});
assert.deepEqual(sourceChecks.sourceAssertions,{passed:23,total:28});
assert.deepEqual(sourceChecks.neutrality,{passed:8,total:8});
assert.deepEqual(json('source-batch/negative-rows.json'),[2,3].map(i=>json(`source-batch/case-${i}.json`)));
assert.deepEqual(json('source-batch/negative-hashes.json'),sourceChecks.negativeHashes);
assert.equal(windows.beforeOriginalC,true);
assert.equal(windows.turnsAreDirectNativeObservations,false);
assert.deepEqual(windows.statusRows,[22,23]);
assert.equal(windows.cases.length,4);
for (const c of windows.cases) {
    const p=predictions[c.segment], row=json(`source-batch/case-${c.segment}.json`);
    assert.equal(c.name,primary.segments[c.segment].name);
    assert.equal(c.branch,primary.branches[c.segment]);
    assert.equal(c.burden,p.expectedBurden);
    assert.equal(c.negative,p.negative);
    assert.equal(c.setup.step,p.before);
    assert.deepEqual([c.setup.sourceDerivedTurn,c.setup.expectedHP,c.setup.expectedHPMax],
        [row.setup.turn,row.setup.hp,row.setup.hpmax]);
    assert.equal(c.phases.length,p.phases.length);
    let hp=c.setup.expectedHP;
    for (const [i,q] of c.phases.entries()) {
        const a=p.phases[i], observed=row.phases[i];
        assert.deepEqual([q.index,q.key,q.before,q.after,q.expectedDisplacement],
            [a.index,a.key,a.before,a.after,a.expectedDisplacement]);
        assert.deepEqual(q.sourceDerivedTurns,observed.turns);
        assert.equal(primary.segments[c.segment].moves[q.before],q.key);
        assert.deepEqual([q.statusStart,q.statusEnd],[q.before+1,q.after]);
        const [t0,t1]=q.sourceDerivedTurns, ticks=[];
        if (!p.negative)
            for (let t=t0+1;t<=t1;t++) if (t%p.exertionPeriod===0) ticks.push(t);
        assert.deepEqual(q.exertionTurns,ticks);
        assert.equal(q.expectedBeforeHP,hp);
        hp-=ticks.length;
        assert.equal(q.expectedHP,hp); assert.equal(q.expectedHPMax,c.setup.expectedHPMax);
        assert.ok(hp>1,'no faint branch');
    }
    assert.equal(c.finalExpectedHP,hp);
    assert.equal(c.expectedTotalHPLoss,c.setup.expectedHP-hp);
}
assert.deepEqual(windows.cases.map(c=>c.finalExpectedHP),[11,10,12,12]);

// These maintained helpers only inspect JSON and decode terminal strings.
const {branchAssertionErrors,recordingIntegrityErrors}=await import(
    pathToFileURL(resolve(root,'../../../tools/gen-sessions/assertions.mjs')));
const {decodeScreen}=await import(pathToFileURL(resolve(root,'../../../tools/gen-sessions/screen-decode.mjs')));
assert.deepEqual(branchAssertionErrors(primary),[]);

function recordedInputs(raw) {
    assert.equal(raw.source,'c'); assert.equal(raw.version,5);
    for (const [key,value] of Object.entries(primary))
        if (key!=='segments') assert.deepEqual(raw[key],value,'root '+key);
    assert.equal(raw.segments?.length,4);
    for (const [i,s] of raw.segments.entries()) {
        for (const field of lock.fields) {
            assert.equal(Object.hasOwn(s,field),Object.hasOwn(primary.segments[i],field),`${i} presence ${field}`);
            assert.deepEqual(s[field],primary.segments[i][field],`${i} value ${field}`);
        }
        assert.equal(s.steps?.length,s.moves.length+1,`${i} complete boundaries`);
        for (const [k,step] of s.steps.entries()) {
            assert.equal(step.key,k===0?null:s.moves[k-1],`${i} key ${k}`);
            assert.equal(typeof step.screen,'string');
            assert.ok(Array.isArray(step.rng)&&step.rng.every(v=>typeof v==='string'));
        }
    }
    assert.deepEqual(recordingIntegrityErrors(raw),[]);
    assert.deepEqual(branchAssertionErrors(primary,raw),[]);
}

function statusWindows(raw) {
    const summaries=[];
    for (const c of windows.cases) {
        const s=raw.segments[c.segment];
        const screen=k=>decodeScreen(s.steps[k].screen);
        assert.ok(s.steps.slice(0,c.setup.step+1).some((_,k)=>screen(k).slice(0,2).join('\n')
            .includes(windows.cleanupPrefix)),c.name+': actual cleanup prefix');
        let checked=0;
        const status=(k,hp)=>{
            const text=windows.statusRows.map(y=>screen(k)[y]).join('\n');
            const match=/\bHP:(\d+)\((\d+)\)/.exec(text);
            assert.ok(match,`${c.name} step ${k}: status HP missing`);
            assert.deepEqual(match.slice(1).map(Number),[hp,c.setup.expectedHPMax],`${c.name} step ${k}: status HP`);
            assert.ok(text.includes(c.burdenText),`${c.name} step ${k}: burden`);
            assert.ok(new RegExp(`\\bSt:${c.expectedStrength}\\b`).test(text),`${c.name} step ${k}: strength`);
            assert.ok(new RegExp(`\\bCo:${c.expectedConstitution}\\b`).test(text),`${c.name} step ${k}: constitution`);
            assert.ok(new RegExp(`\\bXp:${c.expectedHumanLevel}\\b`).test(text),`${c.name} step ${k}: human level`);
            checked++;
        };
        status(c.setup.step,c.setup.expectedHP);
        for (const q of c.phases)
            for (let k=q.statusStart;k<=q.statusEnd;k++) status(k,q.expectedHP);
        const badCall=new RegExp(' @ ('+windows.forbiddenActionRNGCallers.join('|')+')\\(');
        assert.ok(!s.steps.slice(c.setup.step+1).some(step=>step.rng.some(call=>badCall.test(call))),
            c.name+': no HP regeneration/overexertion RNG in the qualified action window');
        summaries.push({segment:c.segment,checkedStatusBoundaries:checked,
            finalHP:c.finalExpectedHP,sourceDerivedExertionTurns:c.phases.flatMap(q=>q.exertionTurns),
            directlyObservedNativeTurnCounter:false});
    }
    return summaries;
}

// Constructed data tests of the verifier only, never C evidence or gameplay.
const synthetic=structuredClone(primary);
for (const c of windows.cases) {
    const s=synthetic.segments[c.segment];
    const status=hp=>'\n'.repeat(22)+`Wizard St:25 Co:14\nDlvl:1 $:0 HP:${hp}(12) Pw:8(8) AC:10 Xp:1 ${c.burdenText}`;
    s.steps=Array.from({length:s.moves.length+1},(_,k)=>({key:k===0?null:s.moves[k-1],
        screen:(k===0?windows.cleanupPrefix:'')+status(12),rng:[],cursor:[0,0,1]}));
    for (const q of c.phases)
        for (let k=q.statusStart;k<=q.statusEnd;k++) s.steps[k].screen=status(q.expectedHP);
}
recordedInputs(synthetic); statusWindows(synthetic);
const rejected=[];
function rejects(name,change,validate=recordedInputs) {
    const bad=structuredClone(synthetic); change(bad);
    assert.throws(()=>validate(bad),undefined,name); rejected.push(name);
}
rejects('missing original name field',bad=>{delete bad.segments[0].name;});
rejects('changed original key',bad=>{bad.segments[0].steps[317].key='h';});
rejects('incomplete final boundary',bad=>{bad.segments[3].steps.pop();});
rejects('correct HP elsewhere but late in turn-30 window',bad=>{
    bad.segments[0].steps[317].screen=bad.segments[0].steps[317].screen.replace('HP:11(12)','HP:12(12)');
},statusWindows);
rejects('stationary negative loses HP',bad=>{
    bad.segments[2].steps[274].screen=bad.segments[2].steps[274].screen.replace('HP:12(12)','HP:11(12)');
},statusWindows);
rejects('HP phrase only in message area',bad=>{
    bad.segments[0].steps[317].screen='HP:11(12)'+bad.segments[0].steps[317].screen.replace('HP:11(12)','');
},statusWindows);

assert.ok(process.argv.length<=3,'usage: node verify.mjs [parent-native.session.json]');
const report={metadataLock:'PASS',members:seal.members,originalTuples:4,keys:lock.keys.map(k=>k.count),
    branches:4,sourceDiagnosticsPreserved:'179/184 (148/148 producers, 23/28 HP, 8/8 neutrality)',
    negativeRowsPreserved:2,negativeHashesPreserved:10,syntheticDataControls:{accepted:1,rejected},
    gameplayRuns:0,nativeExecution:0,nativeDataValidation:'pending parent recording',
    primaryRecipeSHA256:sha(bytes('primary-recipe.json')),windowPredicatesSHA256:sha(bytes('window-predicates.json')),
    sealSHA256:sha(bytes('SEAL.json'))};
if (process.argv[2]) {
    const rawBytes=readFileSync(resolve(process.argv[2])), raw=JSON.parse(rawBytes);
    recordedInputs(raw);
    report.nativeWindows=statusWindows(raw);
    report.nativeDataValidation='all four primary and supplemental windows PASS';
    report.rawSHA256=sha(rawBytes);
}
console.log(JSON.stringify(report));
