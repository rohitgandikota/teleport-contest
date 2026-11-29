// C mon.c closeup scan/photo guards and zap.c blind camera visibility.
// All five cases run. Default writes nothing; optional compact report must be new.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as equal} from 'node:util';
import {branchAssertionErrors,recordingIntegrityErrors} from './gen-sessions/assertions.mjs';
import {decodeScreen as preflightDecode} from './gen-sessions/screen-decode.mjs';
import {decodeScreen,renderCell,diffCell} from '../frozen/screen-decode.mjs';

assert.ok(process.argv.length<=3&&!process.argv[2]?.startsWith('--'),
    'usage: node tools/nearby-monster-closeup-gate.mjs [new-report.json]');
const reportPath=process.argv[2];
assert.ok(!reportPath||!fs.existsSync(reportPath),'report path must be new');
const shaBytes=value=>createHash('sha256').update(value).digest('hex');
const serialized=value=>JSON.stringify(value,null,2)+'\n';
const evidence=new URL('gen-sessions/evidence/nearby-monster-closeup/',import.meta.url);
const bytes=name=>fs.readFileSync(new URL(name,evidence));
const read=name=>JSON.parse(bytes(name));
assert.equal(shaBytes(bytes('pins.json')),'568bae79a7c1687e2f098d06d8ab0db56c22674e1edfa95ca3838b1d75628568');
const pins=read('pins.json');
for(const [name,digest] of Object.entries(pins)) assert.equal(shaBytes(bytes(name)),digest,name);
const supportPins={
    "tools/half-damage-reader-observe.mjs": "201cdafe4409d5d58414c1d0ebc0449c32b29834cdf35c72c151a555d9031d07",
    "tools/gen-sessions/assertions.mjs": "aed2dfe01e18cb2e8b0d62e389ab9d8a9c02b0e3e98d4e427fcead4c228e3adc",
    "tools/gen-sessions/screen-decode.mjs": "0831fd4db121dab1d3c8f80efac29c68ce50f67fedbb49f2bd7c21371244dae0",
    "frozen/screen-decode.mjs": "cb4a0fbfed3dda28c14736e6ae9c8b9eb8c87d75916c50d6df80f40eb0368cbe"
};
for(const [name,digest] of Object.entries(supportPins))
    assert.equal(shaBytes(fs.readFileSync(new URL('../'+name,import.meta.url))),digest,name);

const recipeBytes=fs.readFileSync(new URL('gen-sessions/recipes/nearby-monster-closeup.json',import.meta.url));
const recipeSHA256=shaBytes(recipeBytes);
assert.equal(recipeSHA256,'3bca2722a929b5fecf4ee04f7a7fe16a37baa3cd20dafb30d628ef95405c41f6');
const recipe=JSON.parse(recipeBytes),primary=recipe,originalRecipe=read('original-recipe.json');
const input=read('input-lock.json'),predictions=read('predictions.json');
const windows=read('window-predicates.json'),metadata=read('metadata-derivation.json');
assert.deepEqual(metadata.onlyRootAdditions,['version','source','coverage','branches','requireBranchAssertions','branchAssertions']);
const stripped=structuredClone(recipe);
for(const key of metadata.onlyRootAdditions) {
    assert.ok(!Object.hasOwn(originalRecipe,key));delete stripped[key];
}
assert.deepEqual(stripped,originalRecipe);
assert.equal(serialized(stripped),bytes('original-recipe.json').toString());
assert.equal(metadata.primaryRecipeSHA256,recipeSHA256);
assert.equal(metadata.originalRecipeSHA256,pins['original-recipe.json']);
assert.equal(metadata.originalInputLockSHA256,pins['input-lock.json']);
assert.equal(metadata.windowPredicatesSHA256,pins['window-predicates.json']);
assert.equal(metadata.negativeHashesSHA256,pins['original-negative-hashes.json']);
assert.deepEqual(input.fields,['name','seed','datetime','nethackrc','moves']);
assert.deepEqual(input.negativeIndexes,[2,4]);
assert.deepEqual(recipe.segments.map(p=>input.fields.map(field=>({field,present:Object.hasOwn(p,field),
    ...(Object.hasOwn(p,field)?{value:p[field]}:{})}))),input.tuples);
assert.deepEqual(recipe.segments.map(p=>Array.from(p.moves,c=>c.charCodeAt(0))),input.keys);
assert.deepEqual(input.keys.map(k=>k.length),[296,336,328,328,304]);
assert.equal(recipe.source,'c');assert.equal(recipe.version,5);
assert.deepEqual(recipe.coverage,['mode.debug']);assert.equal(recipe.requireBranchAssertions,true);
assert.equal(recipe.branches.length,5);assert.equal(recipe.segments.length,5);
assert.deepEqual(recipe.branchAssertions.map(a=>[a.branch,a.segment]),recipe.branches.map((b,i)=>[b,i]));
assert.deepEqual(branchAssertionErrors(primary),[]);
assert.equal(windows.beforeOriginalC,true);assert.equal(windows.nativeObserved,false);
assert.deepEqual(windows.statusRows,[22,23]);assert.equal(windows.cases.length,5);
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
const rawBytes=fs.readFileSync(new URL('gen-sessions/generated/nearby-monster-closeup.session.json',import.meta.url));
const rawSHA256=shaBytes(rawBytes);
assert.equal(rawSHA256,'57d2481627a06a3432aa46615a289dcc26bfba918aaa87911172cf5b58a25bcd');
assert.equal(rawBytes.length,1450958);
const native=JSON.parse(rawBytes);
let nativeWindows;
{
const decodeScreen=preflightDecode;
// BEGIN ORIGINAL NATIVE PREFLIGHT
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

// END ORIGINAL NATIVE PREFLIGHT
inputIntegrity(native);nativeWindows=statusWindows(native);
}
assert.equal(nativeWindows.reduce((n,w)=>n+w.checkedStatusBoundaries,0),338);

const history=read('history-pins.json'),origins=read('evidence-origins.json');
for(const [name,origin] of Object.entries(origins)) {
    assert.equal(pins[name],origin.sha256,name);
    assert.equal(bytes(name).length,origin.bytes,name);
}
assert.equal(history.composed.runtimeSHA256,'5843e938523d44e94ef7c917661b56f54ebe97ee4dcfc84c93e0a956f3002270');
const recording=read('parent-recording.json'),parentPreflight=read('parent-preflight.json');
assert.equal(recording.rawSha256,rawSHA256);assert.equal(recording.exit,0);
assert.equal(recording.cExecutedOnce,true);assert.equal(recording.primaryRecipeSHA256,recipeSHA256);
assert.equal(recording.logSHA256,pins['parent-recording.log']);
assert.deepEqual([recording.segments,recording.keys,recording.boundaries,recording.calls,recording.frames],
    [5,1592,1597,13283,50]);
assert.equal(parentPreflight.passed,true);assert.equal(parentPreflight.rawSHA256,rawSHA256);
assert.deepEqual(parentPreflight.nativeWindows,nativeWindows);
const sourceSummary=read('source-summary.json'),closeupSummary=read('closeup-summary.json');
assert.deepEqual([sourceSummary.passed,sourceSummary.total,sourceSummary.failures.length],[177,186,9]);
assert.deepEqual(sourceSummary.producer,{passed:131,total:131});
assert.deepEqual(sourceSummary.sourceAssertions,{passed:36,total:45});
assert.deepEqual(sourceSummary.neutrality,{passed:10,total:10});
assert.deepEqual([closeupSummary.passed,closeupSummary.total,closeupSummary.failures.length],[186,186,0]);
const exact=r=>r.fullStyleExact&&r.frozenScreenCursorExact&&r.fullRngExact&&r.animationExact;
const baseline=read('baseline-native.json'),closeup=read('closeup-native.json');
const flash=read('flash-native.json'),composed=read('composed-native.json');
assert.deepEqual(baseline.results.map(exact),[true,false,false,true,true]);
assert.deepEqual(closeup.results.map(exact),[true,false,false,true,true]);
assert.deepEqual(flash.results.map(exact),[true,false,true,true,true]);
assert.deepEqual(composed.results.map(exact),[true,true,true,true,true]);
for(const i of [0,3,4]) assert.deepEqual(composed.results[i],closeup.results[i]);
assert.deepEqual(composed.results[2],flash.results[2]);
const expectedCases=read('case-contracts.json'),oldNegatives=read('original-negative-hashes.json');
assert.equal(expectedCases.length,5);
for(const [i,c] of expectedCases.entries()) {
    assert.equal(c.index,i);assert.equal(c.statesSHA256,c.closeupStatesSHA256);
    for(const stream of ['screens','cursors','calls','slices'])
        assert.equal(c.hashes[stream],c.closeupHashes[stream]);
    if([0,3,4].includes(i)) assert.equal(c.caseSHA256,c.closeupCaseSHA256);
}
assert.equal(expectedCases[4].caseSHA256,expectedCases[4].sourceCaseSHA256);
let oldNegativeHashesUnchanged=0;
for(const n of oldNegatives) for(const [stream,digest] of Object.entries(n.hashes)) {
    if(n.index===2&&stream==='frames') assert.notEqual(expectedCases[2].hashes.frames,digest);
    else {assert.equal(expectedCases[n.index].hashes[stream],digest);oldNegativeHashesUnchanged++;}
}
assert.equal(oldNegativeHashesUnchanged,9);
assert.equal(expectedCases[2].hashes.frames,'6ebcda93412ec66445606b217616cce4cefca5f5498cfa3019a7c09b6fa8c517');
assert.deepEqual(read('composed-report-comparison.json').negativeHashDifferences.map(d=>d.path),['/0/hashes/frames']);
const setupFailure=read('flash-setup-failure.json'),cursorCorrection=read('flash-cursor-accounting-correction.json');
assert.deepEqual([setupFailure.gameplayRuns,setupFailure.nativeExecutions,setupFailure.runtimeImports],[0,0,0]);
assert.deepEqual([cursorCorrection.actualCursorMatches,cursorCorrection.gameplayReruns,cursorCorrection.runtimeChanges],[18,0,0]);
const preservation=read('body-preservation.json'),originalProbe=bytes('ordinary-original.mjs').toString();
const originalBody=originalProbe.slice(originalProbe.indexOf(preservation.originalBodyStart),
    originalProbe.indexOf(preservation.originalBodyEnd));
assert.equal(shaBytes(originalBody),preservation.ordinaryBodySHA256);
assert.equal(preservation.originalProbeSHA256,pins['ordinary-original.mjs']);
const currentGate=fs.readFileSync(new URL(import.meta.url),'utf8');
assert.equal(currentGate.split('// BEGIN ORIGINAL ORDINARY BODY\n')[1].split('\n// END ORIGINAL ORDINARY BODY')[0],originalBody);
assert.equal(shaBytes(currentGate.split('// BEGIN ORIGINAL NATIVE PREFLIGHT\n')[1].split('\n// END ORIGINAL NATIVE PREFLIGHT')[0]),
    preservation.nativePreflightSHA256);
assert.equal(shaBytes(currentGate.split('// BEGIN NATIVE COMPARATOR\nconst compareSegment=(()=>{\n')[1]
    .split('\nreturn compareSegment;\n})();\n// END NATIVE COMPARATOR')[0]),preservation.nativeComparatorSHA256);
// Exact raw/data/history preflight ends here, before tested game imports.

// BEGIN NATIVE COMPARATOR
const compareSegment=(()=>{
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
// END NATIVE COMPARATOR

const {runSegment}=await import('../js/jsmain.js');
const {InMemoryStorage}=await import('../js/storage.js');
const {ONAMES}=await import('../js/objects_data.js');
const {PMNAMES}=await import('../js/monst_data.js');
const {W_AMUL,W_TOOL,IN_SIGHT}=await import('../js/const.js');
const {outputs,hashes,hash,deferred}=await import('./half-damage-reader-observe.mjs');

// BEGIN ORIGINAL ORDINARY BODY
const obj=o=>o?Object.fromEntries(['o_id','otyp','quan','where','invlet','owornmask','spe','blessed','cursed','oartifact']
    .map(k=>[k,o[k]??null])):null;

function snapshot(g,step) {
    const u=g.u;
    return {step,turn:g.moves,xy:[u.ux,u.uy],hp:u.uhp,hpmax:u.uhpmax,mortality:u.umortality??0,
        form:u.umonnum,baseForm:u.umonster,ulevel:u.ulevel,uexp:u.uexp,urexp:u.urexp,
        role:g.urole?.mnum??null,showexp:g.flags?.showexp??null,level:{...u.uz},
        inventory:(g.invent||[]).map(obj),amulet:obj(u.uamul),blindfold:obj(u.ublindf),
        intrinsic:{...u.intrinsic},extrinsic:{...u.uprops},blocked:{...u.blocked},
        flags:{swallowed:!!u.uswallow,buried:!!u.uburied,inWater:!!u.uinwater,
            underwater:!!u.underwater,mounted:!!u.usteed,trapped:u.utrap??0,multi:g.multi??0,
            gameover:!!(g.program_state?.gameover||g.program_state_gameover)},
        targetVitals:g.mvitals?.[56]?structuredClone(g.mvitals[56]):null,
        lifelist:g.context?.lifelist?structuredClone(g.context.lifelist):null,
        bhitpos:g.bhitpos?{...g.bhitpos}:null,notonhead:g.notonhead??null,
        message:g._toplines||'',
        monsters:(g.level.monsters||[]).filter(m=>m.mhp>0).map(m=>({id:m.m_id,species:m.mnum,
            xy:[m.mx,m.my],hp:m.mhp,hpmax:m.mhpmax,level:m.m_lev,sleeping:!!m.msleeping,
            peaceful:!!m.mpeaceful,tame:!!m.mtame,invisible:!!m.minvis,hidden:!!m.mundetected,
            buried:!!m.mburied,appearance:m.m_ap_type??0,mappearance:m.mappearance??null,
            wormno:m.wormno??0,mcansee:m.mcansee??null,inventory:(m.minvent||[]).map(obj),
            occupancy:g.level.monAt?.get(`${m.mx},${m.my}`)?.m_id??null,
            viz:g.viz_array?.[m.my]?.[m.mx]??0,terrain:g.level.locations?.[m.mx]?.[m.my]?.typ??null,
            lit:g.level.locations?.[m.mx]?.[m.my]?.lit??null,
            data:m.data?{ac:m.data.ac,mmove:m.data.mmove,mflags1:m.data.mflags1,
                mflags2:m.data.mflags2,mattk:structuredClone(m.data.mattk)}:null}))};
}

async function ordinary(part,observed) {
    const states=[], previous=Object.getOwnPropertyDescriptor(globalThis,'__step_snapshot');
    let output=null,error=null;
    try {
        if (observed) globalThis.__step_snapshot={step:'*',cb(g,step){
            if(g.u&&g.level) states.push(snapshot(g,step));
        }};
        output=structuredClone(outputs(await runSegment({...part,storage:new InMemoryStorage()})));
    } catch(e) { error={name:e.name,message:e.message,stack:e.stack}; }
    finally {
        if(previous) Object.defineProperty(globalThis,'__step_snapshot',previous);
        else delete globalThis.__step_snapshot;
    }
    assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis,'__step_snapshot'),previous);
    return {states,output,error};
}

function equipment(s,p) {
    if(!s) return false;
    const camera=s.inventory.find(o=>o.otyp===ONAMES.EXPENSIVE_CAMERA),
        amulet=s.inventory.find(o=>o.otyp===ONAMES.AMULET_OF_ESP),
        blindfold=s.inventory.find(o=>o.otyp===ONAMES.BLINDFOLD);
    return s.inventory.length===3 && camera?.invlet==='a' && camera.quan===1 && !camera.cursed
        && amulet?.invlet==='b' && amulet.quan===1 && !amulet.cursed
        && blindfold?.invlet==='c' && blindfold.quan===1 && !blindfold.cursed
        && !!(amulet.owornmask&W_AMUL)===p.equipment.ESP_worn
        && (s.amulet?.o_id===amulet.o_id)===p.equipment.ESP_worn
        && !!s.extrinsic.TELEPAT===p.equipment.ESP_worn && !s.intrinsic.HTelepat
        && !!(blindfold.owornmask&W_TOOL)===p.equipment.blindfold_worn
        && (s.blindfold?.o_id===blindfold.o_id)===p.equipment.blindfold_worn
        && !s.intrinsic.HBlinded && !s.blocked.BLINDED;
}
const camera=s=>s?.inventory.find(o=>o.otyp===ONAMES.EXPENSIVE_CAMERA);
const target=s=>s?.monsters.find(m=>m.species===56);
const seen=s=>s?.targetVitals?.seen_close||0;
const photo=s=>s?.targetVitals?.photographed||0;
const closeCount=s=>s?.lifelist?.total_seen_upclose||0;
const photoCount=s=>s?.lifelist?.total_photographed||0;

function healthy(s) {
    if(!s) return false;
    const h=s.intrinsic,e=s.extrinsic,f=s.flags;
    return s.form===s.baseForm && (s.role==='PM_TOURIST'||s.role===PMNAMES.PM_TOURIST)
        && s.ulevel===1 && s.showexp && s.hp>0 && !s.mortality
        && !h.HHallucination && !e.HALLUC && !h.HDetect_monsters && !e.DETECT_MONSTERS
        && !h.HWarn_of_mon && !e.WARN_OF_MON && !h.HStun && !h.HConfusion
        && !f.swallowed && !f.buried && !f.inWater && !f.underwater && !f.mounted
        && !f.trapped && f.multi>=0 && !f.gameover;
}

function targetOK(s,p) {
    const t=target(s),q=p.qualifiedTarget;
    if(!t||s.monsters.length!==1) return false;
    const dx=t.xy[0]-s.xy[0],dy=t.xy[1]-s.xy[1];
    return t.level===q.m_lev && t.data?.ac===q.dataAC && t.data?.mmove===q.mmove
        && !!(t.data.mflags1&q.mindlessMask) && !!(t.data.mflags1&q.eyelessMask)
        && equal(t.data.mattk,[[0,3,0,6],[0,0,0,0],[0,0,0,0],[0,0,0,0],[0,0,0,0],[0,0,0,0]])
        && !t.inventory.length && t.sleeping && t.peaceful && !t.invisible && !t.hidden
        && !t.buried && !(t.appearance&7) && !t.wormno && t.occupancy===t.id
        && Math.max(Math.abs(dx),Math.abs(dy))===1
        && !!(t.viz&IN_SIGHT)===!p.equipment.blindfold_worn;
}

function analyze(index,observed,plain,delayed) {
    const p=predictions[index],part=recipe.segments[index],states=observed.states,
        map=new Map(states.map(s=>[s.step,s])),at=k=>map.get(k),
        before=at(p.steps.beforeCreation),entry=at(p.steps.afterCreation),
        middle=at(p.steps.firstSweepEnd),end=at(p.steps.end),cleanup=at(p.steps.cleanupEnd);
    const checks=[],skipped=[];
    const check=(kind,name,pass,detail)=>checks.push({kind,name,pass:!!pass,...(detail===undefined?{}:{detail})});
    const texts=(observed.output?.screens||[]).map(screen=>decodeScreen(screen)
        .map(row=>row.map(renderCell).join('').trimEnd()).join('\n'));
    check('producer','all original keys and ordered slices',!!observed.output
        && observed.output.screens.length===part.moves.length+1
        && equal(observed.output.slices.flat(),observed.output.calls));
    check('producer','no observed plain or deferred error',!observed.error&&!plain.error&&!delayed.error,
        {observed:observed.error,plain:plain.error,deferred:delayed.error});
    check('producer','actual blessed genocide star cleanup',states.some(s=>s.step<p.steps.cleanupEnd
        && s.inventory.some(o=>o.otyp===ONAMES.SCR_GENOCIDE&&o.blessed))
        && texts.some(t=>/Eliminated \d+ monsters?\./.test(t)) && cleanup?.monsters.length===0
        && before?.monsters.length===0 && !before.inventory.some(o=>o.otyp===ONAMES.SCR_GENOCIDE));
    check('producer','exact real camera and worn ESP blindfold before creation',equipment(before,p)
        && camera(before).spe===20);
    check('producer','human Tourist level1 XP0 and clean target history',healthy(before)
        && before.uexp===0 && !seen(before) && !photo(before));
    check('producer','actual stationary adjacent level3 blue jelly',targetOK(entry,p),entry?.monsters);
    const window=states.filter(s=>s.step>=p.steps.afterCreation);
    check('producer','target and hero stay qualified without interference',window.length>0
        && window.every(s=>healthy(s)&&equipment(s,p)&&targetOK(s,p)
            && equal(s.xy,entry?.xy)&&equal(target(s)?.xy,target(entry)?.xy)
            && target(s)?.id===target(entry)?.id && target(s)?.hp===target(entry)?.hp
            && s.hp===entry?.hp&&s.hpmax===entry?.hpmax&&equal(s.level,entry?.level)));
    check('producer','charge checkpoints20 to12 to4 or unchanged20',camera(entry)?.spe===20
        && camera(middle)?.spe===(p.camera.applications?12:20)
        && camera(end)?.spe===p.camera.finalCharges);
    const phases=p.phases.map(phase=>{
        const a=at(phase.before),b=at(phase.after),t=target(a);
        const delta=t&&a?[t.xy[0]-a.xy[0],t.xy[1]-a.xy[1]]:null;
        const directions={h:[-1,0],y:[-1,-1],k:[0,-1],u:[1,-1],l:[1,0],n:[1,1],j:[0,1],b:[-1,1]};
        const aimsAtTarget=!!phase.direction&&equal(delta,directions[phase.direction]);
        check('producer',`phase${phase.index} actual camera charge and time`,a&&b
            && camera(b)?.spe===phase.expectedCameraSpe && b.turn>a.turn
            && equal(a.xy,b.xy));
        if(aimsAtTarget) check('producer',`phase${phase.index} actual ray reaches target head`,
            b?.bhitpos?.x===t.xy[0]&&b?.bhitpos?.y===t.xy[1]&&!b?.notonhead);
        return {...phase,aimsAtTarget,turns:a&&b?[a.turn,b.turn]:null,
            charges:[camera(a)?.spe??null,camera(b)?.spe??null],
            rayEndpoint:b?.bhitpos??null};
    });
    check('producer','both fixed sweeps aim once at the actual adjacent cell',!p.camera.applications
        || (phases.slice(0,8).filter(q=>q.aimsAtTarget).length===1
            && phases.slice(8).filter(q=>q.aimsAtTarget).length===1));
    const qualified=checks.every(c=>c.pass),q=p.CSourcePrediction;
    const expectations=[
        ['C target seen_close',seen(end),q.seen_close],
        ['C target photographed',photo(end),q.photographed],
        ['C closeup counter increment',closeCount(end)-closeCount(before),q.targetCloseupIncrement],
        ['C photograph counter increment',photoCount(end)-photoCount(before),q.photoIncrement],
        ['C first sweep XP',middle?.uexp,q.uexpFinal],
        ['C final XP',end?.uexp,q.uexpFinal],
        ['C level unchanged',end?.ulevel,q.ulevelFinal],
        ['C second sweep adds no XP',(end?.uexp??NaN)-(middle?.uexp??NaN),q.secondSweepAdditionalXP],
        ['C showexp status after action',texts.at(-1)?.includes(p.nativeHypothesis.screenIncludes[0]),true],
    ];
    for(const [name,actual,expected] of expectations) {
        if(qualified) check('source',name,equal(actual,expected),{actual,expected});
        else skipped.push({name,actual:actual??null,expected,reason:'Locked producer not qualified.'});
    }
    check('neutrality','observed equals plain, all five streams',!!observed.output&&!!plain.output&&equal(observed.output,plain.output));
    check('neutrality','plain equals deferred EOF, all five streams',!!plain.output&&!!delayed.output&&equal(plain.output,delayed.output));
    const stateRuns=[];
    for(const s of states) {
        const {step,...value}=s,last=stateRuns.at(-1);
        if(last&&step===last.last+1&&equal(last.value,value)) last.last=step;
        else stateRuns.push({first:step,last:step,value});
    }
    return {index,name:part.name,negative:p.outputNegative,producerQualified:qualified,
        sourceAttributed:qualified,checks,skipped,statesSHA256:hash(states),observedStates:states.length,stateRuns,
        hashes:observed.output?hashes(observed.output):null,plainHashes:plain.output?hashes(plain.output):null,
        deferredHashes:delayed.output?hashes(delayed.output):null,boundaries:observed.output?.screens.length??0,
        calls:observed.output?.calls.length??0,frames:observed.output?.frames.reduce((n,a)=>n+a.length,0)??0,
        setup:before??null,entry:entry??null,middle:middle??null,end:end??null,phases,
        feedback:[...new Set(texts.slice(p.steps.afterCreation).map(t=>t.split('\n').slice(0,2).join('\n')))],
        finalStatus:texts.at(-1)?.split('\n').slice(-3)??[],
        cleanupFeedback:[...new Set(texts.filter(t=>/Eliminated \d+ monsters?\./.test(t)).map(t=>t.split('\n').slice(0,2).join('\n')))],
        currentJSExpectedFinal:p.currentJSExpectedFinal,nativeExecutions:0};
}

// END ORIGINAL ORDINARY BODY

const rows=[],nativeRows=[],caseReports=[];
for(const [index,part] of recipe.segments.entries()) {
    const observed=await ordinary(part,true),plain=await ordinary(part,false);
    let delayed;
    try { delayed={output:await deferred(part),error:null}; }
    catch(e) { delayed={output:null,error:{name:e.name,message:e.message,stack:e.stack}}; }
    const row=analyze(index,observed,plain,delayed);
    rows.push(row);
    assert.equal(row.checks.filter(c=>!c.pass).length,0,JSON.stringify({index,failures:row.checks.filter(c=>!c.pass)}));
    assert.equal(row.skipped.length,0);assert.equal(row.producerQualified,true);
    const expected=expectedCases[index],caseSHA256=shaBytes(serialized(row));
    assert.equal(caseSHA256,expected.caseSHA256,`case${index}: whole fresh ordinary row`);
    assert.equal(row.statesSHA256,expected.statesSHA256,`case${index}: full physical-state history`);
    assert.equal(row.observedStates,expected.observedStates);
    assert.deepEqual(row.hashes,expected.hashes);
    const nativeRow=compareSegment(index,native.segments[index],plain.output);
    assert.equal(exact(nativeRow),true,`case${index}: full native comparison`);
    assert.deepEqual(nativeRow,composed.results[index],`case${index}: whole native row`);
    assert.deepEqual(nativeRow.rawHashes.js,row.hashes,`case${index}: native uses fresh plain output`);
    nativeRows.push(nativeRow);
    caseReports.push({index,name:row.name,caseSHA256,statesSHA256:row.statesSHA256,
        observedStates:row.observedStates,hashes:row.hashes,
        nativeRowSHA256:shaBytes(serialized(nativeRow)),nativeExact:exact(nativeRow)});
}
const all=rows.flatMap(r=>r.checks.map(c=>({index:r.index,...c})));
const count=kind=>({passed:all.filter(c=>c.kind===kind&&c.pass).length,total:all.filter(c=>c.kind===kind).length});
assert.equal(all.length,186);assert.equal(all.filter(c=>c.pass).length,186);
assert.deepEqual(count('neutrality'),{passed:10,total:10});
assert.deepEqual([nativeRows.reduce((n,r)=>n+r.boundaries.expected,0),
    nativeRows.reduce((n,r)=>n+r.calls.expected,0),nativeRows.reduce((n,r)=>n+r.frames.expected,0)],
    [1597,13283,50]);
const report={passed:true,cases:5,qualifiedCases:rows.filter(r=>r.producerQualified).length,
    sourceChecks:{passed:186,total:186},producer:count('producer'),sourceAssertions:count('source'),
    neutrality:count('neutrality'),nativeExact:nativeRows.map(exact),
    native:{boundaries:1597,calls:13283,frames:50,allStylesCursorsSlicesAndFrameCursors:true},
    preflight:{beforeGameImports:true,rawSHA256,recipeSHA256,fields:input.fields,totalKeys:1592,
        primaryBranches:5,statusWindows:nativeWindows},
    sourceHistory:{originalChecks:'177/186',baselineNative:'3/5',closeupOnlyChecks:'186/186',
        closeupOnlyNative:'3/5',flashOnlyNative:'4/5',composedNative:'5/5'},
    wholePhysicalStateHistoriesEqualCloseup:true,wholeOrdinaryAndNativeControls:[0,3,4],
    originalNegativeHashesUnchanged:9,originalNegativeHashIntentionallyChanged:{index:2,stream:'frames',
        sourceSHA256:oldNegatives.find(n=>n.index===2).hashes.frames,composedSHA256:expectedCases[2].hashes.frames,
        meaning:'Photo XP negative, C-confirmed animation positive.'},
    wholeOriginalNegativeCases:[4],casesWithFreshWholeRowEquality:caseReports,
    gameplayBatches:1,observedPasses:5,plainPasses:5,deferredPasses:5,separateNativeReplays:0,nativeExecutions:0};
if(reportPath) fs.writeFileSync(reportPath,serialized(report),{flag:'wx'});
console.log(JSON.stringify(report));
