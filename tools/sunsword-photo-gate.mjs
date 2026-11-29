// Sunsword rays flash normally; only an expensive camera grants photo credit.
// Default reads only. An optional compact report must name a new file.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as equal} from 'node:util';
import {branchAssertionErrors,recordingIntegrityErrors} from './gen-sessions/assertions.mjs';
import {decodeScreen as preflightDecode} from './gen-sessions/screen-decode.mjs';
import {decodeScreen,renderCell,diffCell} from '../frozen/screen-decode.mjs';

assert.ok(process.argv.length<=3&&!process.argv[2]?.startsWith('--'),
    'usage: node tools/sunsword-photo-gate.mjs [new-report.json]');
const reportPath=process.argv[2];
assert.ok(!reportPath||!fs.existsSync(reportPath),'report path must be new');
const shaBytes=value=>createHash('sha256').update(value).digest('hex');
const serialized=value=>JSON.stringify(value,null,2)+'\n';
const evidence=new URL('gen-sessions/evidence/sunsword-photo/',import.meta.url);
const bytes=n=>fs.readFileSync(new URL(n,evidence)),read=n=>JSON.parse(bytes(n));
assert.equal(shaBytes(bytes('pins.json')),'a494132a7d2d17f1db2d8a0b347781a81068f753cbb92d954749cdbbce72d74f');
const pins=read('pins.json');
for(const [n,h] of Object.entries(pins))assert.equal(shaBytes(bytes(n)),h,n);
const dependencies=read('portable-dependency-pins.json');
for(const [n,h] of Object.entries(dependencies))
    assert.equal(shaBytes(fs.readFileSync(new URL('../'+n,import.meta.url))),h,n);
const origins=read('evidence-origins.json');
for(const [n,p] of Object.entries(origins)){
    assert.equal(pins[n],p.sha256,n);assert.equal(bytes(n).length,p.bytes,n);
}
const primaryBytes=fs.readFileSync(new URL('gen-sessions/recipes/sunsword-photo.json',import.meta.url));
assert.equal(shaBytes(primaryBytes),'b37be24e36189d7c3fff995b03a1c2739ad47dfbf695d5f81f19c12e67c7edd3');
const primary=JSON.parse(primaryBytes),recipe=primary,input=read('input-lock.json'),
    plans=read('predictions.json'),menuInput=read('menu-input.json'),windows=read('window-predicates.json'),
    original=read('original-recipe.json'),metadata=read('metadata-derivation.json');
const stripped=structuredClone(primary);
assert.deepEqual(metadata.onlyRootAdditions,
    ['version','source','coverage','branches','requireBranchAssertions','branchAssertions']);
for(const field of metadata.onlyRootAdditions){assert.ok(!Object.hasOwn(original,field));delete stripped[field];}
assert.deepEqual(stripped,original);assert.equal(serialized(stripped),bytes('original-recipe.json').toString());
assert.equal(metadata.primaryRecipeSHA256,shaBytes(primaryBytes));
assert.equal(metadata.windowPredicatesSHA256,pins['window-predicates.json']);
assert.deepEqual(input.fields,['name','seed','datetime','nethackrc','moves']);
assert.deepEqual(input.negativeIndexes,[1,2]);
assert.deepEqual(primary.segments.map(s=>input.fields.map(field=>({field,present:Object.hasOwn(s,field),
    ...(Object.hasOwn(s,field)?{value:s[field]}:{})}))),input.tuples);
assert.deepEqual(primary.segments.map(s=>Array.from(s.moves,c=>c.charCodeAt(0))),input.keys);
assert.deepEqual(input.keys.map(k=>k.length),[696,640,696]);
assert.equal(input.keys.flat().length,2032);assert.equal(primary.version,5);assert.equal(primary.source,'c');
assert.deepEqual(primary.coverage,['mode.debug']);assert.equal(primary.requireBranchAssertions,true);
assert.equal(primary.branches.length,3);assert.equal(new Set(primary.branches).size,3);
assert.deepEqual(primary.branchAssertions.map(a=>[a.branch,a.segment]),primary.branches.map((b,i)=>[b,i]));
assert.deepEqual(branchAssertionErrors(primary),[]);
const initial=read('initial-recipe.json'),message=read('message-recipe.json');
const rcSuffix='MSGTYPE=hide "^You feel drained"\nMSGTYPE=hide "^You are blasted by"\n';
for(let i=0;i<3;i++){
    const a=initial.segments[i],b=message.segments[i],c=original.segments[i];
    assert.deepEqual({...b,nethackrc:a.nethackrc},a);assert.equal(b.nethackrc,a.nethackrc+rcSuffix);
    assert.deepEqual({...c,moves:b.moves},b);
    assert.equal(c.moves,b.moves.slice(0,52)+menuInput.insertion+b.moves.slice(52));
}
assert.equal(menuInput.insertion,'#optionsfull\r:debug_mongen\r\r'+'\x1b'.repeat(6));
assert.equal(initial.segments.reduce((n,s)=>n+s.moves.length,0),1930);
assert.ok(windows.beforeOriginalC&&!windows.nativeObserved&&!windows.privateStateClaims);
for(const [i,w] of windows.cases.entries()){
    const p=plans[i];
    assert.deepEqual([w.segment,w.name,w.branch,w.negative],[i,p.name,primary.branches[i],p.negative]);
    assert.deepEqual([w.setupStep,w.entryStep,w.endStep],[p.beforeCreation,p.entry,p.end]);
    assert.deepEqual([w.expectedLevel,w.initialXP,w.finalXP],
        [p.heroLevel,p.initialXP,p.initialXP+p.CSourcePrediction.xpIncrement]);
    assert.deepEqual(w.phases,p.phases.map(q=>Object.fromEntries(
        ['index','direction','actionBefore','directionPrompt','directionConsumed','after','quaffs'].map(k=>[k,q[k]]))));
}
const rawBytes=fs.readFileSync(new URL('gen-sessions/generated/sunsword-photo.session.json',import.meta.url));
const rawSHA256=shaBytes(rawBytes);
assert.equal(rawSHA256,'250878eeee15a52cc9a2e9c1cce4188c24a9434d7a2309a4d79e14cdb754b1ed');
assert.equal(rawBytes.length,1491124);
const native=JSON.parse(rawBytes);
let nativeWindows;
{
const decodeScreen=preflightDecode;
// BEGIN ORIGINAL NATIVE PREFLIGHT
function nativePreflight(raw){
    assert.equal(raw.source,'c');assert.equal(raw.version,5);
    assert.deepEqual(Object.keys(raw).sort(),Object.keys(primary).sort(),'root field presence');
    for(const [k,v] of Object.entries(primary))if(k!=='segments')assert.deepEqual(raw[k],v,'root '+k);
    assert.equal(raw.segments?.length,3);
    for(const [i,s] of raw.segments.entries()){
        for(const field of input.fields){
            assert.equal(Object.hasOwn(s,field),Object.hasOwn(primary.segments[i],field),`${i} presence ${field}`);
            assert.deepEqual(s[field],primary.segments[i][field],`${i} value ${field}`);
        }
        assert.equal(s.steps?.length,s.moves.length+1,`${i} complete boundaries`);
        for(const [k,step] of s.steps.entries()){
            assert.equal(step.key,k===0?null:s.moves[k-1],`${i} key ${k}`);
            assert.equal(typeof step.screen,'string');assert.ok(Array.isArray(step.rng));
        }
    }
    assert.deepEqual(recordingIntegrityErrors(raw),[]);
    assert.deepEqual(branchAssertionErrors(primary,raw),[]);
    return windows.cases.map(w=>{
        const segment=raw.segments[w.segment],screens=segment.steps.map(s=>decodeScreen(s.screen)),
            text=(first,last)=>screens.slice(first,last+1).map(s=>s.join('\n')).join('\n'),
            menu=text(windows.menu.menuFirst,windows.menu.menuLast);
        for(const expected of windows.menu.requiredMenuText)assert.ok(menu.includes(expected),w.name+' menu '+expected);
        assert.ok(screens[windows.menu.toggleStep].join('\n').includes(windows.menu.toggleText),w.name+' menu commit');
        for(const hidden of windows.hiddenFeedback)
            assert.ok(screens.every(s=>!s.join('\n').includes(hidden)),w.name+' hidden '+hidden);
        let statusChecks=0,xp=w.initialXP,hitPhases=0,cancelPhases=0;
        const status=(step,expected)=>{
            const rows=windows.statusRows.map(y=>screens[step][y]).join('\n');
            const m=/\bXp:(\d+)\/(\d+)\b/.exec(rows);
            assert.ok(m,`${w.name} step${step} requires actual XP status`);
            assert.deepEqual(m.slice(1).map(Number),[w.expectedLevel,expected],`${w.name} step${step} XP`);
            statusChecks++;
        };
        for(const step of [windows.menu.first,windows.menu.last,w.setupStep,w.entryStep])status(step,xp);
        const phases=[];
        for(const p of w.phases){
            for(const q of p.quaffs){status(q.before,xp);status(q.after,xp);}
            status(p.actionBefore,xp);status(p.directionPrompt,xp);
            assert.ok(screens[p.directionPrompt].join('\n').includes(windows.directionPrompt),
                `${w.name} phase${p.index} real direction prompt`);
            const feedback=text(p.directionConsumed,p.after),hit=windows.flashFeedback.some(s=>feedback.includes(s));
            const canceled=feedback.includes(windows.cancelFeedback);
            if(w.requireCancellation){assert.ok(canceled&&!hit,`${w.name} phase${p.index} cancellation`);cancelPhases++;}
            else assert.ok(!canceled,`${w.name} phase${p.index} not canceled`);
            if(hit){hitPhases++;xp+=w.photoXP;}
            status(p.after,xp);
            phases.push({phase:p.index,direction:p.direction,from:p.directionConsumed,to:p.after,hit,canceled,xp});
        }
        assert.equal(hitPhases,w.requiredTargetHitPhases,w.name+' exact hit phase count');
        assert.equal(cancelPhases,w.requireCancellation?8:0,w.name+' cancel phase count');
        assert.equal(xp,w.finalXP);status(w.endStep,w.finalXP);
        return {segment:w.segment,menu:true,hiddenFeedbackAbsent:true,hitPhases,cancelPhases,
            statusChecks,finalXP:w.finalXP,phases,privatePhotoOrDiscoveryCountsObserved:false};
    });
}
// END ORIGINAL NATIVE PREFLIGHT
nativeWindows=nativePreflight(native);
}
assert.equal(nativeWindows.reduce((n,w)=>n+w.statusChecks,0),279);
const recording=read('parent-recording.json'),parentPreflight=read('parent-preflight.json');
assert.equal(recording.rawSha256,rawSHA256);assert.equal(recording.exit,0);assert.equal(recording.cExecutedOnce,true);
assert.equal(recording.primaryRecipeSHA256,shaBytes(primaryBytes));
assert.equal(recording.logSHA256,pins['parent-recording.log']);
assert.deepEqual([recording.segments,recording.keys,recording.boundaries,recording.calls,recording.frames],
    [3,2032,2035,8681,12]);
assert.equal(parentPreflight.passed,true);assert.equal(parentPreflight.rawSHA256,rawSHA256);
assert.deepEqual(parentPreflight.nativeWindows,nativeWindows);
for(const [name,passed,total,producers,sources] of [
    ['initial-summary.json',340,356,13,3],['message-summary.json',383,388,1,4],['source-summary.json',399,403,0,4]]){
    const c=read(name);assert.deepEqual([c.passed,c.total],[passed,total]);
    assert.equal(c.failures.filter(x=>x.kind==='producer').length,producers);
    assert.equal(c.failures.filter(x=>x.kind==='source').length,sources);
}
const baseline=read('baseline-native.json'),isolated=read('candidate-native.json'),composed=read('composition-native.json');
assert.deepEqual(baseline.exact,[false,true,true]);assert.deepEqual(isolated.exact,[true,true,true]);
assert.deepEqual(composed.exact,[true,true,true]);assert.deepEqual(composed.results,isolated.results);
for(const i of [1,2])assert.deepEqual(composed.results[i],baseline.results[i]);
const contracts=read('case-contracts.json'),originalNegatives=read('original-negative-hashes.json');
assert.deepEqual(originalNegatives.map(r=>r.index),[1,2]);
for(const c of contracts){
    assert.equal(c.caseSHA256,c.candidateCaseSHA256);
    assert.deepEqual(c.hashes,composed.results[c.index].rawHashes.js);
    if(c.negative){
        assert.equal(c.caseSHA256,c.sourceCaseSHA256);
        assert.deepEqual(c.hashes,originalNegatives.find(r=>r.index===c.index).hashes);
    }
}
assert.equal(read('candidate-comparison.json').passed,true);
assert.equal(read('composition-comparison.json').passed,true);
assert.equal(read('composition-comparison.json').all3WholeCaseRowsExact,true);
const correction=read('metadata-correction.json');
assert.equal(correction.gameplayExecutions,0);assert.equal(correction.beforeGameplay,true);
assert.deepEqual(correction.actualBaselineAnimationExact,[false,true,true]);
const preservation=read('body-preservation.json'),originalProbe=bytes('ordinary-original.mjs').toString();
const currentGate=fs.readFileSync(new URL('sunsword-photo-gate.mjs',import.meta.url),'utf8');
const ordinaryBody=originalProbe.slice(originalProbe.indexOf(preservation.ordinaryStart),
    originalProbe.indexOf(preservation.ordinaryEnd)+preservation.ordinaryEnd.length);
assert.equal(shaBytes(ordinaryBody),preservation.ordinarySHA256);
assert.equal(currentGate.split('// BEGIN ORIGINAL ORDINARY BODY\n')[1]
    .split('\n// END ORIGINAL ORDINARY BODY')[0],ordinaryBody);
const originalAssertion=bytes('initial-probe.mjs').toString().split('// BEGIN LOCKED ASSERTIONS\n')[1]
    .split('// END LOCKED ASSERTIONS')[0];
assert.equal(ordinaryBody.split('// BEGIN LOCKED ASSERTIONS\n')[1].split('// END LOCKED ASSERTIONS')[0],originalAssertion);
assert.equal(shaBytes(currentGate.split('// BEGIN ORIGINAL NATIVE PREFLIGHT\n')[1]
    .split('\n// END ORIGINAL NATIVE PREFLIGHT')[0]),preservation.nativePreflightSHA256);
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
const {ART_SUNSWORD,artifact_records}=await import('../js/artilist_data.js');
const {IN_SIGHT}=await import('../js/const.js');
const {outputs,hashes,hash,deferred}=await import('./half-damage-reader-observe.mjs');

// BEGIN ORIGINAL ORDINARY BODY
const object=o=>Object.fromEntries(['o_id','otyp','oartifact','invlet','quan','spe','blessed','cursed',
    'age','ox','oy','owornmask','where','owt','dknown','known'].map(k=>[k,o[k]??null]));
// BEGIN LOCKED PASSIVE OBSERVER
function snapshot(g,step){
    const u=g.u;
    return {step,turn:g.moves,xy:[u.ux,u.uy],level:{...u.uz},hp:u.uhp,hpmax:u.uhpmax,
        mortality:u.umortality??0,form:u.umonnum,baseForm:u.umonster,ulevel:u.ulevel,
        ulevelmax:u.ulevelmax,uexp:u.uexp,urexp:u.urexp,uen:u.uen,uenmax:u.uenmax,
        role:g.urole?.mnum??null,alignment:u.ualign?.type??null,showexp:!!g.flags?.showexp,
        gameover:!!(g.program_state?.gameover||g.program_state_gameover),hunger:u.uhunger,
        intrinsic:{...u.intrinsic},extrinsic:{...u.uprops},blocked:{...u.blocked},
        swallowed:!!u.uswallow,buried:!!u.uburied,underwater:!!u.underwater,
        inWater:!!u.uinwater,trapped:u.utrap??0,multi:g.multi??0,
        inventory:(g.invent||[]).map(object),direction:[u.dx,u.dy,u.dz],
        messageRules:(g.plinemsg_types||[]).map(r=>({type:r.msgtype,pattern:r.pattern,
            compiled:!!r.regex?.re,error:r.regex?.err??null})),
        discovery:Object.fromEntries([['c',ONAMES.POT_GAIN_ENERGY],['d',ONAMES.POT_FULL_HEALING]]
            .map(([letter,type])=>[letter,{type,known:!!g.objects?.[type]?.oc_name_known,
                encountered:!!g.objects?.[type]?.oc_encountered}])),
        potionFlags:{unknown:g.potion_unkn??null,nothing:g.potion_nothing??null},
        bhitpos:g.bhitpos?{...g.bhitpos}:null,notonhead:g.notonhead??null,
        targetVitals:structuredClone(g.mvitals?.[PMNAMES.PM_BLUE_JELLY]??{}),
        lifelist:structuredClone(g.context?.lifelist??{}),
        lightSources:(g.light_sources||[]).map(l=>({type:l.type,id:l.id??null,x:l.x,y:l.y,range:l.range})),
        monsters:(g.level.monsters||[]).map(m=>({id:m.m_id,species:m.mnum,xy:[m.mx,m.my],
            hp:m.mhp,hpmax:m.mhpmax,level:m.m_lev,sleeping:!!m.msleeping,peaceful:!!m.mpeaceful,
            tame:!!m.mtame,invisible:!!m.minvis,hidden:!!m.mundetected,buried:!!m.mburied,
            appearance:m.m_ap_type??0,wormno:m.wormno??0,mtemplit:m.mtemplit??0,
            occupancy:g.level.monAt?.get(`${m.mx},${m.my}`)?.m_id??null,
            viz:g.viz_array?.[m.my]?.[m.mx]??0,lit:g.level.locations?.[m.mx]?.[m.my]?.lit??null,
            inventory:(m.minvent||[]).map(object),data:m.data?{ac:m.data.ac,speed:m.data.mmove,
                mflags1:m.data.mflags1,attacks:structuredClone(m.data.mattk)}:null}))};
}
async function ordinary(part,observe){
    const states=[],previous=Object.getOwnPropertyDescriptor(globalThis,'__step_snapshot');
    let output=null,error=null;
    try{
        if(observe)globalThis.__step_snapshot={step:'*',cb(g,step){
            if(g.u&&g.level)states.push(snapshot(g,step));
        }};
        output=structuredClone(outputs(await runSegment({...part,storage:new InMemoryStorage()})));
    }catch(e){error={name:e.name,message:e.message,stack:e.stack};}
    finally{
        if(previous)Object.defineProperty(globalThis,'__step_snapshot',previous);
        else delete globalThis.__step_snapshot;
    }
    assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis,'__step_snapshot'),previous);
    return {states,output,error};
}
// END LOCKED PASSIVE OBSERVER
// BEGIN LOCKED GENERATION OBSERVATIONS
// Only this probe's snapshot is extended. No game function or field is changed.
const photoSnapshot=snapshot;
snapshot=(g,step)=>({...photoSnapshot(g,step),generation:{
    wizard:!!g.wizard,enabled:!!g.iflags?.debug_mongen,
    present:Object.hasOwn(g.iflags||{},'debug_mongen'),raw:g.iflags?.debug_mongen??null,
    rndmongen:!!g.level?.flags?.rndmongen,demigod:!!g.u?.uevent?.udemigod}});
// END LOCKED GENERATION OBSERVATIONS
const inv=(s,letter)=>s?.inventory.find(o=>o.invlet===letter);
const live=s=>(s?.monsters||[]).filter(m=>m.hp>0);
const target=s=>live(s).find(m=>m.species===PMNAMES.PM_BLUE_JELLY);
const photo=s=>s?.targetVitals.photographed||0;
const count=s=>s?.lifelist.total_photographed||0;
const quantity=(s,letter)=>inv(s,letter)?.quan||0;
const dirs={h:[-1,0],y:[-1,-1],k:[0,-1],u:[1,-1],l:[1,0],n:[1,1],j:[0,1],b:[-1,1]};
function healthy(s){
    const h=s.intrinsic,e=s.extrinsic;
    return s.hp>0&&!s.mortality&&!s.gameover&&s.form===s.baseForm&&s.hunger>0
        &&!h.HHallucination&&!e.HALLUC&&!h.HConfusion&&!h.HStun&&!h.HBlinded&&!e.BLINDED
        &&!s.swallowed&&!s.buried&&!s.underwater&&!s.inWater&&!s.trapped&&s.multi>=0;
}
function targetOK(s,p){
    const t=target(s),q=p.target;
    return t&&live(s).length===1&&t.species===q.species&&t.level===q.level
        &&t.data?.ac===q.ac&&t.data?.speed===q.speed&&equal(t.data?.attacks,q.attacks)
        &&(t.data.mflags1&q.mindlessMask)!==0&&(t.data.mflags1&q.eyelessMask)!==0
        &&!t.inventory.length&&t.peaceful&&!t.tame&&!t.invisible&&!t.hidden&&!t.buried
        &&!t.appearance&&!t.wormno&&t.occupancy===t.id&&!!(t.viz&IN_SIGHT)
        &&Math.max(Math.abs(t.xy[0]-s.xy[0]),Math.abs(t.xy[1]-s.xy[1]))===1;
}
const flashText=t=>t.includes('The flash of light shines on the blue jelly.')
    ||t.includes('The blue jelly is illuminated.');
// BEGIN LOCKED ASSERTIONS
function analyze(index,observed,plain,delayed){
    const p=plans[index],part=recipe.segments[index],states=observed.states,
        byStep=new Map(states.map(s=>[s.step,s])),at=n=>byStep.get(n),
        before=at(p.beforeCreation),entry=at(p.entry),end=at(p.end),checks=[];
    const check=(kind,name,pass,detail)=>checks.push({kind,name,pass:!!pass,
        ...(detail===undefined?{}:{detail})});
    const texts=(observed.output?.screens||[]).map(s=>decodeScreen(s)
        .map(row=>row.map(renderCell).join('').trimEnd()).join('\n'));
    const window=(a,b)=>texts.slice(a,b+1).join('\n');
    check('producer','all input boundaries and ordered RNG slices',observed.output
        &&observed.output.screens.length===part.moves.length+1
        &&equal(observed.output.slices.flat(),observed.output.calls));
    check('producer','no observed/plain/deferred error',!observed.error&&!plain.error&&!delayed.error,
        {observed:observed.error,plain:plain.error,deferred:delayed.error});
    check('producer','all observed steps healthy, human and unimpaired',states.length>0&&states.every(healthy),
        states.filter(s=>!healthy(s)).map(s=>({step:s.step,hp:s.hp,mortality:s.mortality,gameover:s.gameover})));
    check('producer','actual Tourist level30 and locked initial XP',before
        &&(before.role==='PM_TOURIST'||before.role===PMNAMES.PM_TOURIST)
        &&before.ulevel===30&&before.ulevelmax===30&&before.uexp===p.initialXP
        &&before.uenmax>=30&&before.showexp&&equal(before.level,{dnum:0,dlevel:1}));
    check('producer','real camera a twenty charges',inv(before,'a')?.otyp===ONAMES.EXPENSIVE_CAMERA
        &&inv(before,'a').quan===1&&inv(before,'a').spe===20&&!inv(before,'a').cursed);
    check('producer','actual Sunsword b and BLINDING_RAY property',inv(before,'b')?.otyp===ONAMES.LONG_SWORD
        &&inv(before,'b').oartifact===ART_SUNSWORD&&ART_SUNSWORD===20
        &&inv(before,'b').quan===1&&artifact_records[ART_SUNSWORD].inv_prop==='BLINDING_RAY');
    check('producer','real blessed energy c and healing d stacks',inv(before,'c')?.otyp===ONAMES.POT_GAIN_ENERGY
        &&inv(before,'c').blessed&&!inv(before,'c').cursed&&quantity(before,'c')===24
        &&inv(before,'d')?.otyp===ONAMES.POT_FULL_HEALING&&inv(before,'d').blessed
        &&!inv(before,'d').cursed&&quantity(before,'d')===8);
    check('producer','actual genocide star removed all initial monsters',states.some(s=>s.inventory.some(
        o=>o.otyp===ONAMES.SCR_GENOCIDE&&o.invlet==='e'&&o.blessed))
        &&texts.some(t=>/Eliminated \d+ monsters?\./.test(t))&&live(before).length===0
        &&before&&!before.inventory.some(o=>o.otyp===ONAMES.SCR_GENOCIDE));
    check('producer','clean species photo history before creation',before&&!photo(before)
        &&!(before.targetVitals.seen_close||0));
    check('producer','actual sleeping peaceful adjacent level6 jelly',targetOK(entry,p)&&target(entry).sleeping);
    const active=states.filter(s=>s.step>=p.entry);
    check('producer','sole target remains alive stationary visible and peaceful',active.length>0
        &&active.every(s=>targetOK(s,p)&&equal(s.xy,entry.xy)&&equal(s.level,entry.level)
            &&target(s).id===target(entry).id&&equal(target(s).xy,target(entry).xy)
            &&target(s).hp===target(entry).hp&&s.ulevel===30));
    const phases=p.phases.map(phase=>{
        for(const [n,q] of phase.quaffs.entries()){
            const a=at(q.before),b=at(q.after);
            check('producer',`phase${phase.index} real quaff${n} consumes one ${q.letter}`,
                a&&b&&quantity(b,q.letter)===quantity(a,q.letter)-1&&b.turn>a.turn);
            check('producer',`phase${phase.index} quaff${n} source effect`,a&&b&&(q.letter==='d'
                ?b.hp===b.hpmax&&b.hpmax>=a.hpmax
                :b.uenmax-a.uenmax>=3&&b.uenmax-a.uenmax<=18
                 &&b.uen>=Math.min(a.uen+9,b.uenmax)));
        }
        const a=at(phase.actionBefore),selected=at(phase.directionPrompt),b=at(phase.after),t=target(a);
        const delta=t&&a?[t.xy[0]-a.xy[0],t.xy[1]-a.xy[1]]:null;
        const aims=phase.direction!==null&&equal(delta,dirs[phase.direction]);
        const feedback=window(phase.directionConsumed,phase.after);
        check('producer',`phase${phase.index} actual direction prompt`,texts[phase.directionPrompt]?.includes('In what direction?'));
        check('producer',`phase${phase.index} real power available`,a&&a.uen>=25);
        if(index!==1){
            const ready=a&&inv(a,'b')?.age<=a.turn;
            check('producer',`phase${phase.index} actual artifact cost before direction`,a&&selected
                &&(ready?inv(selected,'b')?.age>selected.turn&&selected.uen===a.uen
                    :inv(selected,'b')?.age===inv(a,'b').age&&selected.uen===a.uen-25));
        }
        check('producer',`phase${phase.index} action time and camera charge`,a&&b&&equal(a.xy,b.xy)
            &&(index===2?b.turn===a.turn:b.turn>a.turn)
            &&inv(b,'a')?.spe===(index===1?19-phase.index:20));
        if(index===2)check('producer',`phase${phase.index} real direction cancellation`,
            feedback.includes('Never mind.')&&!flashText(feedback)&&b&&inv(b,'b')?.age===b.turn);
        if(aims)check('producer',`phase${phase.index} independently proved target hit`,b&&t
            &&flashText(feedback)&&equal(b.bhitpos,{x:t.xy[0],y:t.xy[1]})&&!b.notonhead
            &&inv(b,index===1?'a':'b')?.ox===b.xy[0]&&inv(b,index===1?'a':'b')?.oy===b.xy[1]);
        return {...phase,aimsAtTarget:aims,hitFeedback:flashText(feedback),
            turns:a&&b?[a.turn,b.turn]:null,power:a&&selected&&b?[a.uen,selected.uen,b.uen]:null,
            age:a&&selected&&b?[inv(a,'b')?.age,inv(selected,'b')?.age,inv(b,'b')?.age]:null,
            feedback:[...new Set(texts.slice(phase.actionBefore,phase.after+1).map(t=>t.split('\n').slice(0,2).join('\n')))]};
    });
    check('producer','fixed sweep contains exactly one actual target direction',index===2
        ?phases.every(q=>!q.aimsAtTarget&&!q.hitFeedback):phases.filter(q=>q.aimsAtTarget).length===1);
    check('producer','all32 real potions consumed',end&&quantity(end,'c')===0&&quantity(end,'d')===0);
    const qualified=checks.every(c=>c.pass),expected=p.CSourcePrediction;
    for(const [name,actual,wanted] of [
        ['C non-camera does not photograph',photo(end),expected.photographed],
        ['C photograph counter',count(end)-count(before),expected.photoIncrement],
        ['C experience delta',end?.uexp-before?.uexp,expected.xpIncrement],
        ['C score delta',end?.urexp-before?.urexp,expected.scoreIncrement],
        ['C level unchanged',end?.ulevel,expected.level],
        ['C camera charges',inv(end,'a')?.spe,expected.cameraCharges],
        ['C adjacent seen-close flag',end?.targetVitals.seen_close||0,expected.seenClose]]){
        check('source',name,equal(actual,wanted),{actual:actual??null,expected:wanted,producerQualified:qualified});
    }
    check('neutrality','observed equals plain all5 streams',observed.output&&plain.output&&equal(observed.output,plain.output));
    check('neutrality','plain equals deferred pending EOF all5 streams',plain.output&&delayed.output&&equal(plain.output,delayed.output));
    const selectedSteps=new Set([0,...Object.values(p.stages),p.beforeCreation,p.entry,p.end,
        ...p.phases.flatMap(q=>[q.before,q.actionBefore,q.directionPrompt,q.after,...q.quaffs.map(x=>x.after)])]);
    const transitions=active.filter((s,i)=>!i||s.uexp!==active[i-1].uexp||photo(s)!==photo(active[i-1]));
    return {index,name:part.name,negative:p.negative,producerQualified:qualified,checks,
        hashes:observed.output?hashes(observed.output):null,plainHashes:plain.output?hashes(plain.output):null,
        deferredHashes:delayed.output?hashes(delayed.output):null,
        observedStates:states.length,statesSHA256:hash(states),
        checkpoints:states.filter(s=>selectedSteps.has(s.step)),photoXPTransitions:transitions,
        setup:before??null,entry:entry??null,end:end??null,phases,
        health:{minHP:states.length?Math.min(...states.map(s=>s.hp)):null,failures:states.filter(s=>!healthy(s)).map(s=>s.step)},
        boundaries:observed.output?.screens.length??0,calls:observed.output?.calls.length??0,
        frames:observed.output?.frames.reduce((n,a)=>n+a.length,0)??0,
        finalStatus:texts.at(-1)?.split('\n').slice(-3)??[],
        separateLightCleanupDiagnostic:{maxNullObjectSources:Math.max(0,...states.map(s=>s.lightSources.filter(l=>l.id===null).length)),
            finalSources:end?.lightSources??[],finalMonsterTemporaryLight:target(end)?.mtemplit??null,
            assertedClosed:false,nativeVisualEffectUnverified:true},nativeExecutions:0};
}
// END LOCKED ASSERTIONS
// BEGIN LOCKED MESSAGE PREREQUISITES
function addMessageChecks(row,observed){
    const states=observed.states,p=plans[row.index],byStep=new Map(states.map(s=>[s.step,s])),
        at=n=>byStep.get(n),check=(name,pass,detail)=>row.checks.push({kind:'prerequisite',name,
            pass:!!pass,...(detail===undefined?{}:{detail})});
    const wanted=[{type:2,pattern:'^You are blasted by',compiled:true,error:0},
        {type:2,pattern:'^You feel drained',compiled:true,error:0}];
    check('actual two configured hide rules remain active',states.length>0
        &&states.every(s=>equal(s.messageRules,wanted)));
    const texts=(observed.output?.screens||[]).map(s=>decodeScreen(s)
        .map(r=>r.map(renderCell).join('').trimEnd()).join('\n'));
    check('only authorized touch and cost feedback absent',texts.length>0
        &&texts.every(t=>!t.includes('You are blasted by')&&!t.includes('You feel drained')));
    const first=p.phases[0].quaffs;
    row.discoveryEvidence=[];
    for(const q of [first[0],first[1]]){
        const a=at(q.before),b=at(q.after),letter=q.letter;
        check(`first ${letter} visible potion type actually unknown`,a&&inv(a,letter)?.dknown
            &&a.discovery[letter].known===false);
        check(`first ${letter} effect identifies type`,b&&b.discovery[letter].known===true
            &&b.discovery[letter].encountered===true
            &&b.potionFlags.unknown===0&&b.potionFlags.nothing===0);
        check(`first ${letter} grants10 score and0 XP`,a&&b
            &&b.urexp-a.urexp===10&&b.uexp===a.uexp);
        row.discoveryEvidence.push({letter,before:a?{step:a.step,discovery:a.discovery[letter],
            dknown:inv(a,letter)?.dknown,uexp:a.uexp,urexp:a.urexp}:null,
            after:b?{step:b.step,discovery:b.discovery[letter],flags:b.potionFlags,
                uexp:b.uexp,urexp:b.urexp}:null});
    }
    const later=p.phases.flatMap(q=>q.quaffs).filter(q=>q!==first[0]&&q!==first[1]);
    check('later known-type quaffs grant no extra score or XP',later.every(q=>{
        const a=at(q.before),b=at(q.after);
        return a&&b&&a.discovery[q.letter].known&&b.discovery[q.letter].known
            &&a.urexp===b.urexp&&a.uexp===b.uexp;
    }));
    const entry=at(p.entry),ready=at(p.phases[0].actionBefore);
    check('identification20 precedes rays independently of photo',entry&&ready
        &&ready.urexp-entry.urexp===20&&ready.uexp===entry.uexp
        &&photo(ready)===0&&count(ready)===count(entry));
    row.hiddenEffects=p.phases.map(q=>{
        const a=at(q.actionBefore),b=at(q.directionPrompt);
        return {phase:q.index,before:a?{hp:a.hp,power:a.uen,turn:a.turn,age:inv(a,'b')?.age}:null,
            atDirection:b?{hp:b.hp,power:b.uen,turn:b.turn,age:inv(b,'b')?.age}:null};
    });
    if(row.index!==1)check('hidden touch retains source-bounded HP effect',row.hiddenEffects.every(e=>{
        if(!e.before||!e.atDirection)return false;
        const damage=e.before.hp-e.atDirection.hp;
        return damage===0||(damage>=4&&damage<=16);
    }));
    row.originalProducerQualified=row.producerQualified;
    row.messagePrerequisitesQualified=row.checks.filter(c=>c.kind==='prerequisite').every(c=>c.pass);
    row.producerQualified&&=row.messagePrerequisitesQualified;
}
// END LOCKED MESSAGE PREREQUISITES
// BEGIN LOCKED MENU PREREQUISITES
function addMenuChecks(row,observed){
    const p=plans[row.index],states=observed.states,byStep=new Map(states.map(s=>[s.step,s])),
        at=n=>byStep.get(n),start=at(menuInput.start),end=at(menuInput.end),
        check=(name,pass)=>row.checks.push({kind:'menu',name,pass:!!pass});
    const menuTexts=(observed.output?.screens||[]).slice(menuInput.start,menuInput.end+1)
        .map((screen,n)=>({step:menuInput.start+n,lines:decodeScreen(screen)
            .map(r=>r.map(renderCell).join('').trimEnd())}));
    const contains=text=>menuTexts.some(s=>s.lines.some(line=>line.includes(text)));
    check('actual full options menu and named search',
        contains('Booleans (selecting will toggle value):')&&contains('Search for:')
        &&contains('debug_mongen'));
    check('actual wizard menu false through search then true at commit',start&&end
        &&start.generation.wizard&&start.generation.enabled===false
        &&at(menuInput.searchAcceptedBoundary)?.generation.enabled===false
        &&at(menuInput.commitBoundary)?.generation.enabled===true&&end.generation.enabled===true
        &&contains("'debug_mongen' option toggled on."));
    const menuStates=states.filter(s=>s.step>=menuInput.start&&s.step<=menuInput.end);
    check('real level30 menu takes no world turns',start&&end&&start.ulevel===30
        &&menuStates.length===menuInput.keys+1
        &&menuStates.every(s=>s.turn===start.turn&&s.ulevel===30));
    check('real Ctrl-G temporarily permits creation then restores suppression',
        at(p.beforeCreation)?.generation.enabled===true
        &&at(p.beforeCreation+1)?.generation.enabled===false
        &&at(p.entry)?.generation.enabled===true&&targetOK(at(p.entry),p));
    const active=states.filter(s=>s.step>=p.entry);
    check('suppression remains active throughout the complete unchanged target window',
        active.length>0&&active.every(s=>s.generation.enabled&&s.generation.wizard
            &&s.generation.rndmongen));
    const checkpoints=[menuInput.start,menuInput.commandEnterIndex+1,
        menuInput.searchKeyIndex+1,menuInput.searchAcceptedBoundary,menuInput.commitBoundary,
        menuInput.end,p.beforeCreation,p.beforeCreation+1,p.entry];
    row.menuProof={input:menuInput,states:checkpoints.map(step=>{
        const s=at(step);return s?{step,turn:s.turn,ulevel:s.ulevel,generation:s.generation}:null;
    }),snippets:menuTexts.map(s=>({step:s.step,lines:s.lines.map((text,y)=>({y,text}))
        .filter(r=>/Booleans \(selecting|Search for:|debug_mongen|Set what options/.test(r.text))}))
        .filter(s=>s.lines.length)};
    row.menuPrerequisitesQualified=row.checks.filter(c=>c.kind==='menu').every(c=>c.pass);
    row.producerQualified&&=row.menuPrerequisitesQualified;
}
// END LOCKED MENU PREREQUISITES
// END ORIGINAL ORDINARY BODY

const rows=[],nativeResults=[];
for(const [index,part] of recipe.segments.entries()){
    const observed=await ordinary(part,true),plain=await ordinary(part,false);
    let delayed;
    try{delayed={output:await deferred(part),error:null};}
    catch(e){delayed={output:null,error:{name:e.name,message:e.message,stack:e.stack}};}
    const row=analyze(index,observed,plain,delayed);
    addMessageChecks(row,observed);addMenuChecks(row,observed);
    rows.push(row);
    nativeResults.push(plain.output?compareSegment(index,native.segments[index],plain.output):null);
}
const all=rows.flatMap(r=>r.checks.map(c=>({index:r.index,...c}))),countKind=kind=>({
    passed:all.filter(c=>c.kind===kind&&c.pass).length,total:all.filter(c=>c.kind===kind).length});
const exact=r=>!!r&&r.fullStyleExact&&r.frozenScreenCursorExact&&r.fullRngExact&&r.animationExact;
const caseHashes=rows.map(r=>shaBytes(serialized(r)));
const wholeCasesExact=caseHashes.map((h,i)=>h===contracts[i].caseSHA256);
const nativeRowsExact=nativeResults.map((r,i)=>equal(r,composed.results[i]));
const negativeHashesUnchanged=originalNegatives.reduce((n,c)=>n+Object.entries(c.hashes)
    .filter(([stream,digest])=>rows[c.index].hashes?.[stream]===digest).length,0);
const report={passed:all.length===403&&all.every(c=>c.pass)&&rows.every(r=>r.producerQualified)
        &&wholeCasesExact.every(Boolean)&&nativeRowsExact.every(Boolean)&&negativeHashesUnchanged===10,
    sourceChecks:{passed:all.filter(c=>c.pass).length,total:all.length},producer:countKind('producer'),
    sourceAssertions:countKind('source'),messagePrerequisites:countKind('prerequisite'),
    menu:countKind('menu'),neutrality:countKind('neutrality'),qualifiedCases:rows.filter(r=>r.producerQualified).length,
    nativeExact:nativeResults.map(exact),allWholeCaseRowsExact:wholeCasesExact,
    completeNativeResultsExact:nativeRowsExact,wholeOriginalOrdinaryControls:[1,2].filter(i=>wholeCasesExact[i]),
    originalNegativeHashesUnchanged:negativeHashesUnchanged,
    history:{originalSource:'340/356',messageSource:'383/388',menuSource:'399/403',nativeBefore:[false,true,true],
        frameAccountingFailurePreserved:true,defaultMessagesNotTested:true,privateCPhotoCountsObserved:false},
    preflight:{beforeGameImports:true,rawSHA256,primaryBranches:3,inputKeys:2032,boundaries:2035,nativeWindows},
    cases:rows.map((r,i)=>({index:r.index,name:r.name,caseSHA256:caseHashes[i],statesSHA256:r.statesSHA256,
        hashes:r.hashes,producerQualified:r.producerQualified,checks:r.checks})),
    nativeResults,failures:all.filter(c=>!c.pass),gameplayPasses:9,separateNativeReplays:0,newCExecutions:0};
if(reportPath)fs.writeFileSync(reportPath,serialized(report),{flag:'wx'});
console.log(JSON.stringify(report));
if(!report.passed||!report.nativeExact.every(Boolean))process.exitCode=1;
