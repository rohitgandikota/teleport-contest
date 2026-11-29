import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {verifyRuntime,sourcePreflight} from './preflight.mjs';

const root=new URL('./',import.meta.url);
const read=n=>JSON.parse(readFileSync(new URL(n,root)));
const save=(n,v)=>writeFileSync(new URL(n,root),JSON.stringify(v,null,2)+'\n',{flag:'wx'});
save('reports/preflight.json',sourcePreflight);

// The original complete check body executes once and stays diagnostic. Its
// false survival/text premises are not changed into candidate requirements.
await import('./probe.mjs');
const diagnosticExitCode=process.exitCode??0;
const diagnostic=read('reports/original64-diagnostic.json');
const rows=read('reports/candidate-observation.json');
const original=read('source/baseline-observation.json');
const native=read('native.session.json');
const plans=read('predictions.json');
const contracts=read('counter-contracts.json');
const {runSegment}=await import('./js/jsmain.js');
const {InMemoryStorage}=await import('./js/storage.js');
const {compareSegment}=await import('./compare-native.mjs');
const {decodeScreen,renderCell}=await import('./frozen/screen-decode.mjs');
const exact=r=>r.fullStyleExact&&r.frozenScreenCursorExact&&r.fullRngExact&&r.animationExact;
const results=[],firstDifferences=[],checks=[];
const check=(name,fn)=>{
    try {fn();checks.push({name,pass:true});}
    catch(e) {checks.push({name,pass:false,error:e.message.slice(0,1800)});}
};
for (const [index,part] of native.segments.entries()) {
    const run=await runSegment({...part,storage:new InMemoryStorage()});
    const j={screens:run.getScreens(),cursors:run.getCursors(),calls:run.getRngLog(),
        slices:run.getRngSlices(),frames:run.getAnimationFramesByStep()};
    const r=compareSegment(index,part,j);
    results.push(r);
    check(`case${index}: native full style/cursor/RNG/slices/frames`,()=>assert.ok(exact(r)));
    check(`case${index}: native comparison replay equals passive observation streams`,()=>
        assert.deepEqual(r.rawHashes.js,rows[index].hashes));
    const slice=r.slices.differences[0];
    if (slice) {
        const step=slice.step,offset=slice.first.index;
        const top=s=>decodeScreen(s).slice(0,3).map(row=>row.map(renderCell).join('').trimEnd());
        firstDifferences.push({index,step,offset,
            cCalls:part.steps[step].rng.slice(Math.max(0,offset-6),offset+18),
            jsCalls:(j.slices[step]||[]).slice(Math.max(0,offset-6),offset+18),
            cTop:top(part.steps[step].screen),jsTop:top(j.screens[step]),
            firstScreen:r.screenDifferences[0]??null,firstCursor:r.cursors.firstDifference});
    }
    console.log(JSON.stringify({nativeCase:index,exact:exact(r),firstSlice:slice??null}));
}
check('all64 original checks executed',()=>assert.equal(diagnostic.total,64));
check('all9 original observation/deferred/pending-EOF checks',()=>
    assert.deepEqual(diagnostic.neutrality,{passed:9,total:9}));
check('complete ordinary negative2 unchanged',()=>assert.deepEqual(rows[2],original[2]));
check('complete native negative2 unchanged',()=>
    assert.deepEqual(results[2],read('baseline/native-baseline.json')[2]));
check('all10 original negative stream hashes unchanged',()=>
    assert.deepEqual(read('reports/candidate-negative-hashes.json'),read('source/negative-hashes.json')));

for (const c of contracts.cases) {
    const i=c.index,plan=plans[i],snapshots=read(`reports/clock-${i}.json`).snapshots;
    const at=step=>snapshots.find(s=>s?.step===step);
    check(`case${i}: source removal counter`,()=>{
        const s=at(plan.phases.removal.end);
        assert.ok(s); assert.equal(s.demigod,i!==2); assert.equal(s.count,c.postRemovalCount);
    });
    check(`case${i}: first real wait counter`,()=>{
        const before=at(plan.waits[0].start),after=at(plan.waits[0].end);
        assert.ok(before&&after); assert.equal(after.turn-before.turn,1);
        assert.equal(before.protected,false); assert.equal(after.protected,false);
        assert.equal(after.count,before.count-(c.firstWaitDecrements?1:0));
    });
    for (const event of c.events) check(`case${i}: C counter boundary${event.step}`,()=>{
        assert.equal(at(event.step)?.count,event.count,event.reason);
    });
}
check('case1: real protected prayer freezes counter through callback',()=>{
    const snapshots=read('reports/clock-1.json').snapshots;
    const at=step=>snapshots.find(s=>s?.step===step);
    assert.equal(at(531)?.protected,true); assert.equal(at(531)?.multi,-3);
    assert.equal(at(531)?.count,136);
    assert.equal(at(532)?.protected,false); assert.equal(at(532)?.count,136);
    assert.equal(at(537)?.turn-at(523)?.turn,3);
    assert.equal(at(537)?.protected,false); assert.equal(at(537)?.multi,0);
    assert.equal(at(537)?.afterMove,null); assert.equal(at(537)?.count,136);
});

// Failed positive comparisons retain totals and first cells/calls rather than
// duplicating thousands of divergent output entries. A passing row is complete.
const compact=r=>{
    if(exact(r)||r.segment===2) return r;
    const {screenDifferences,slices,frames,...rest}=r;
    const {differences,...sliceCounts}=slices;
    const {countMismatches,styleDifferences,...frameCounts}=frames;
    return {...rest,screenDifferenceCount:screenDifferences.length,firstScreenDifferences:screenDifferences.slice(0,3),
        slices:{...sliceCounts,differenceCount:differences.length,firstDifferences:differences.slice(0,3)},
        frames:{...frameCounts,countMismatchCount:countMismatches.length,firstCountMismatches:countMismatches.slice(0,3),
            styleDifferenceCount:styleDifferences?.length??0,firstStyleDifferences:(styleDifferences||[]).slice(0,3)}};
};
save('reports/native-candidate.json',results.map(compact));
save('reports/first-differences.json',firstDifferences);
save('reports/trajectory-accounting.json',rows.map((r,i)=>({index:i,
    nativeExact:exact(results[i]),originalFailedChecks:original[i].checks.filter(c=>!c.pass),
    candidateFailedChecks:r.checks.filter(c=>!c.pass),
    originalFinal:original[i].final,candidateFinal:r.final,
    originalWaitSummary:original[i].waitSummary,candidateWaitSummary:r.waitSummary,
    originalMortality:original[i].actualMortality,candidateMortality:r.actualMortality,
    allStreamChanges:Object.fromEntries(Object.keys(r.hashes).map(k=>[k,r.hashes[k]!==original[i].hashes[k]]))})));
verifyRuntime();
const report={passed:checks.filter(c=>c.pass).length,total:checks.length,checks,
    nativeExact:results.map(exact),original64Diagnostic:{passed:diagnostic.passed,total:64,exitCode:diagnosticExitCode},
    nativeRuns:0,observedPlainDeferredRuns:9,nativeComparisonJSRuns:3,
    sourcePreflight,scope:'fixed369 + intervention319; only monmove.js and mthrowu.js additional'};
save('reports/checks.json',report);
console.log(JSON.stringify(report));
process.exitCode=checks.every(c=>c.pass)?0:1;
