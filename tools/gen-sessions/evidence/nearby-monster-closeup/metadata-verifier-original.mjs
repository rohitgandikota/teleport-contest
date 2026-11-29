// Pure input/recording-data validation. No game or C-recorder imports.
import assert from 'node:assert/strict';
import {readFileSync,readlinkSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=dirname(fileURLToPath(import.meta.url));
const bytes=name=>readFileSync(resolve(root,name));
const read=name=>JSON.parse(bytes(name));
const sha=b=>createHash('sha256').update(b).digest('hex');
const pin=(name,digest)=>assert.equal(sha(bytes(name)),digest,name);
assert.ok(process.argv.length<=3,'usage: node verify.mjs [parent-native.session.json]');
const seal=read('SEAL.json'),manifest=read('MANIFEST.json');
pin('MANIFEST.json',seal.manifestSHA256);
assert.equal(Object.keys(manifest).length,seal.members);
for(const [name,value] of Object.entries(manifest)) {
    if(typeof value==='string') pin(name,value);
    else assert.equal(readlinkSync(resolve(root,name)),value.symlink,name);
}
const lock=read('derivation-lock.json');
pin('source-audit/SEAL.json',lock.sourceAuditSealSHA256);
pin('source-batch/SEAL.json',lock.sourceBatchSealSHA256);
for(const directory of ['source-audit','source-batch']) {
    const s=read(directory+'/SEAL.json'),m=read(directory+'/MANIFEST.json');
    pin(directory+'/MANIFEST.json',s.manifestSHA256);
    for(const [name,value] of Object.entries(m)) {
        if(typeof value==='string') pin(directory+'/'+name,value);
        else {
            assert.equal(readlinkSync(resolve(root,directory,name)),value.symlink,name);
            if(value.sha256) pin(directory+'/'+name,value.sha256);
        }
    }
}
pin('source-audit/proposal-recipe.json',lock.originalRecipeSHA256);
pin('source-audit/input-proposal-lock.json',lock.originalInputLockSHA256);
pin('primary-recipe.json',lock.primaryRecipeSHA256);
pin('window-predicates.json',lock.windowPredicatesSHA256);
pin('source-batch/negative-hashes.json',lock.negativeHashesSHA256);
pin('source-batch/negative-rows.json',lock.negativeRowsSHA256);
pin('source-batch/runtime.json','306ff0a01b3415b754b36dc5116721cfaab6d639cc241d6342455f8017e0a019');
const runtime=read('source-batch/runtime.json');
assert.equal(Object.keys(runtime).length,280);
for(const [name,digest] of Object.entries(runtime)) pin('source-batch/'+name,digest);
for(const [name,digest] of Object.entries(lock.supportPins)) pin('../../../'+name,digest);
const original=read('source-audit/proposal-recipe.json'),primary=read('primary-recipe.json');
const input=read('source-audit/input-proposal-lock.json'),predictions=read('source-audit/proposal-predictions.json');
const windows=read('window-predicates.json'),stripped=structuredClone(primary);
assert.deepEqual(lock.onlyRootAdditions,['version','source','coverage','branches','requireBranchAssertions','branchAssertions']);
for(const k of lock.onlyRootAdditions) {assert.ok(!Object.hasOwn(original,k));delete stripped[k];}
assert.deepEqual(stripped,original);
assert.equal(JSON.stringify(stripped,null,2)+'\n',bytes('source-audit/proposal-recipe.json').toString());
assert.deepEqual(primary.segments.map(s=>input.fields.map(field=>({field,present:Object.hasOwn(s,field),
    ...(Object.hasOwn(s,field)?{value:s[field]}:{})}))),input.tuples);
assert.deepEqual(primary.segments.map(s=>Array.from(s.moves,c=>c.charCodeAt(0))),input.keys);
assert.deepEqual(input.negativeIndexes,[2,4]);
assert.deepEqual(primary.segments.map(s=>s.moves.length),lock.keyCounts);
assert.deepEqual(primary.coverage,['mode.debug']);
assert.equal(primary.requireBranchAssertions,true);
assert.equal(primary.branches.length,5);
assert.deepEqual(primary.branchAssertions.map(a=>[a.branch,a.segment]),primary.branches.map((b,i)=>[b,i]));
assert.equal(windows.beforeOriginalC,true);assert.equal(windows.nativeObserved,false);
assert.deepEqual(windows.statusRows,[22,23]);
for(const [i,w] of windows.cases.entries()) {
    const p=predictions[i];
    assert.deepEqual([w.segment,w.name,w.branch,w.negative],[i,p.name,primary.branches[i],p.outputNegative]);
    assert.deepEqual([w.setupStep,w.firstSweepEnd,w.finalStep],
        [p.steps.beforeCreation,p.steps.firstSweepEnd,p.steps.end]);
    assert.deepEqual([w.expectedXP,w.expectedLevel,w.blind],
        [p.CSourcePrediction.uexpFinal,p.CSourcePrediction.ulevelFinal,p.equipment.blindfold_worn]);
    assert.deepEqual([w.allStatusStepsFrom,w.allStatusStepsThrough],[w.firstSweepEnd,w.finalStep]);
    assert.deepEqual(w.CStatePrediction,p.CSourcePrediction);
    assert.equal(w.seenCloseAndCountersNativeObservable,false);
}
const checks=read('source-batch/checks.json');
assert.deepEqual([checks.passed,checks.total,checks.qualifiedCases],[177,186,5]);
assert.deepEqual(checks.producer,{passed:131,total:131});
assert.deepEqual(checks.neutrality,{passed:10,total:10});
assert.deepEqual(read('source-batch/negative-rows.json'),[2,4].map(i=>read(`source-batch/case-${i}.json`)));

const {branchAssertionErrors,recordingIntegrityErrors}=await import(pathToFileURL(resolve(root,'../../../tools/gen-sessions/assertions.mjs')));
const {decodeScreen}=await import(pathToFileURL(resolve(root,'../../../tools/gen-sessions/screen-decode.mjs')));
assert.deepEqual(branchAssertionErrors(primary),[]);

function inputIntegrity(raw) {
    assert.equal(raw.source,'c');assert.equal(raw.version,5);
    for(const [k,v] of Object.entries(primary)) if(k!=='segments') assert.deepEqual(raw[k],v,'root '+k);
    assert.equal(raw.segments?.length,5);
    for(const [i,s] of raw.segments.entries()) {
        for(const f of input.fields) {
            assert.equal(Object.hasOwn(s,f),Object.hasOwn(primary.segments[i],f),`${i} presence ${f}`);
            assert.deepEqual(s[f],primary.segments[i][f],`${i} value ${f}`);
        }
        assert.equal(s.steps?.length,s.moves.length+1,`${i} complete boundaries`);
        for(const [k,step] of s.steps.entries()) assert.equal(step.key,k===0?null:s.moves[k-1],`${i} key ${k}`);
    }
    assert.deepEqual(recordingIntegrityErrors(raw),[]);
    assert.deepEqual(branchAssertionErrors(primary,raw),[]);
}
function statusWindows(raw) {
    return windows.cases.map(w=>{
        const segment=raw.segments[w.segment];let count=0;
        const check=(k,xp)=>{
            const screen=decodeScreen(segment.steps[k].screen);
            const status=windows.statusRows.map(y=>screen[y]||'').join('\n');
            const match=/\bXp:(\d+)\/(\d+)\b/.exec(status);
            assert.ok(match,`${w.name} step${k}: XP status required`);
            assert.deepEqual(match.slice(1).map(Number),[w.expectedLevel,xp],`${w.name} step${k}: XP`);
            assert.equal(/\bBlind\b/.test(status),w.blind,`${w.name} step${k}: Blind`);count++;
        };
        check(w.setupStep,w.setupXP);
        for(let k=w.allStatusStepsFrom;k<=w.allStatusStepsThrough;k++) check(k,w.expectedXP);
        return {segment:w.segment,checkedStatusBoundaries:count,finalXP:w.expectedXP,
            seenCloseAndCountersObserved:false};
    });
}

// Constructed terminal data tests only. Never original C or game evidence.
const synthetic=structuredClone(primary);
for(const w of windows.cases) {
    const s=synthetic.segments[w.segment];
    s.steps=Array.from({length:s.moves.length+1},(_,k)=>({key:k===0?null:s.moves[k-1],rng:[],cursor:[0,0,1],
        screen:'\n'.repeat(22)+'Tourist\nDlvl:1 HP:10(10) Xp:1/'+(k>=w.firstSweepEnd?w.expectedXP:0)+(w.blind?' Blind':'')}));
}
inputIntegrity(synthetic);statusWindows(synthetic);
const rejected=[];
function rejects(name,mutate,validate=inputIntegrity) {
    const bad=structuredClone(synthetic);mutate(bad);assert.throws(()=>validate(bad),undefined,name);rejected.push(name);
}
rejects('missing source provenance',r=>{delete r.source;});
rejects('missing original name',r=>{delete r.segments[0].name;});
rejects('changed recorded key',r=>{r.segments[1].steps[264].key='h';});
rejects('missing final boundary',r=>{r.segments[4].steps.pop();});
rejects('late XP at first sweep end',r=>{r.segments[1].steps[264].screen=r.segments[1].steps[264].screen.replace('Xp:1/16','Xp:1/0');},statusWindows);
rejects('negative gains photo XP',r=>{r.segments[2].steps[328].screen=r.segments[2].steps[328].screen.replace('Xp:1/0','Xp:1/16');},statusWindows);
rejects('XP phrase only in message area',r=>{r.segments[1].steps[264].screen='Xp:1/16'+r.segments[1].steps[264].screen.replace('Xp:1/16','');},statusWindows);
const report={passed:true,members:seal.members,tuples:5,keys:lock.keyCounts,totalKeys:1592,
    primaryBranches:5,sourceDiagnostics:'177/186 with nine original failures retained',
    negativeRows:2,negativeHashes:10,syntheticDataControls:{accepted:1,rejected},
    gameplayRuns:0,nativeExecutions:0,nativeDataValidation:'pending parent original C',
    primaryRecipeSHA256:sha(bytes('primary-recipe.json')),sealSHA256:sha(bytes('SEAL.json'))};
if(process.argv[2]) {
    const rawBytes=readFileSync(resolve(process.argv[2])),raw=JSON.parse(rawBytes);
    inputIntegrity(raw);report.nativeWindows=statusWindows(raw);
    report.rawSHA256=sha(rawBytes);report.nativeDataValidation='all five primary and status windows PASS';
}
console.log(JSON.stringify(report));
