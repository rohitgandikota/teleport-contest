// C sounds.c tiphat and pickup.c dotip, seven real keyboard cases.
// Default is read-only. Native comparison reuses the observed pass.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {branchAssertionErrors,recordingIntegrityErrors} from './gen-sessions/assertions.mjs';
import {decodeScreen as preflightDecode,renderCell as preflightCell,diffCell} from '../frozen/screen-decode.mjs';
const shaBytes=value=>createHash('sha256').update(value).digest('hex');
assert.ok(process.argv.length<=3&&!process.argv[2]?.startsWith('--'),
    'usage: node tools/tiphat-gate.mjs [new-report.json]');
const reportPath=process.argv[2];
assert.ok(!reportPath||!existsSync(reportPath),'report path must be new');
const evidence=new URL('gen-sessions/evidence/tiphat/',import.meta.url);
const read=name=>JSON.parse(readFileSync(new URL(name,evidence)));
const evidencePins={
    "README.md": "97a2e9bc34556ef842a69dbb6f27b590095746d80f3becd39e05cdeb51f41ca4",
    "baseline-native.json": "5213223a4f9be2e74f36fac7afacfb047b250f5a5a3d382192b35ef921f7039e",
    "candidate-batch-receipt.json": "b44917eed5a79d817b5c3ee70ce7dcc7168d05b2caf3947e88d79ae1e095d84b",
    "candidate-case-digests.json": "a86830add3faa3b64652cb561db65218bb1ab6321639af9180f4987803c0b3eb",
    "candidate-manifest.json": "acd1064c321d7a7ea04896aa462e7bc07cdaac3b68b619de31d77521162f7ae6",
    "candidate-native.json": "61136f1a693a6fba92ae1422851895d4815362789b628c03db5b67b550e89c8b",
    "candidate-review.md": "3aa4f76af15ad654248039246cb25e9f11bad66f02837db67e6327730cec6e3f",
    "candidate-seal.json": "914d6aa4603eb11731c787cdde728b2276d6f2f17a54f7f8a3142da91abcc064",
    "candidate-summary.json": "00e631c41df6fbd605585a9202cf6ebe5278bfc76aa98afc08bf3613db6d30b0",
    "compare-native-original.mjs": "c2663cfbb2c30e5b114d8e64a0519ec70e2a86580ab9add67d7646e89f87b876",
    "derivation.json": "7f8ae84930e9a9358d870ceda6a21b31f9e2d455fd6be462e7ce5d0c3867d8b2",
    "input-lock.json": "985e1ad89da8b56bff3be82cd1833f918c2cd3c351d22a6d42992cbddcc45c2d",
    "native-predicates.json": "824c02b187613e6dd1447cea206fc9540191f7d5839f85e363deef62d70b4aad",
    "negative-case-5.json": "8988091b4f8c4a5b3bed1a59f3dc7cbaf6f74db8adcb7818b32a246d6ff27217",
    "negative-case-6.json": "418103a58e6eaed716e49c6ddc6f33b729483eab94df35ce9ee1cd2315a40175",
    "negative-hashes.json": "ba036595de94d061f831a41a01e3f34c3b75daa87e65b2afe647f2a70b334a83",
    "ordinary-original.mjs": "12c5b1e4df7c3850477d4e9fd04bcaf72d97b141bc64d146c7014ea527f4179d",
    "original-recipe.json": "d8dc286008a53695a1c405b444f22878f5575488df8a83cb788369c962215536",
    "parent-preflight-original.mjs": "91ac390bac532cc04b81ec3668d886066032f987d71c10fa8f92d599359848ff",
    "parent-preflight.json": "006e9f3bf9e9d3f4997ded99d2550adb79f0772a337833e25b9645072a48ff72",
    "predictions.json": "b48a90ed0236863eff14d2ead23c9af0753dbb0d9057f7530f8f49d901b46e7f",
    "provenance.json": "16284da84bec7f8ef33c67bd2d1bae92ac0fa65153f836f8c59be3251e9e38c9",
    "source-batch-receipt.json": "231447e309074ab950c3e4bab2161ec24a3483eed8e1ed700c0276ffd1e0d92a",
    "source-batch.log": "8e0640ce31ae64fa98baeff77626b04cf6cbc7882b9380f2fbf8180f07962a0c",
    "source-case-digests.json": "fe9561ddbbea89a8c3bb3133122accebdbdb34cf123e658d1679510e831570d8",
    "source-manifest.json": "1873d04e3ef75158d7efdd6a87af9039e70592ec48f0f9ddc6e8a4e733dd6e77",
    "source-pins.json": "dc6e4887f108c6a64e0c6689d8e96acefc8d186ca1942eb57014a15ac631186a",
    "source-review.md": "2487536727b5eaea731b29fc97d0d033838c4716833dbdb3cf40b6aa4f615639",
    "source-seal.json": "6ed7006d96bd51562a37aa9b936d916a2d07e6c7625197d4df1c8ecc57893322",
    "source-summary.json": "64c463bf4b814787638644fdfdd3ae3994827905dfc5e19fdb80f534bc75bc30"
};
for (const [name,digest] of Object.entries(evidencePins))
    assert.equal(shaBytes(readFileSync(new URL(name,evidence))),digest,name);
const supportPins={
    "half-damage-reader-observe.mjs": "201cdafe4409d5d58414c1d0ebc0449c32b29834cdf35c72c151a555d9031d07",
    "gen-sessions/assertions.mjs": "aed2dfe01e18cb2e8b0d62e389ab9d8a9c02b0e3e98d4e427fcead4c228e3adc",
    "gen-sessions/screen-decode.mjs": "0831fd4db121dab1d3c8f80efac29c68ce50f67fedbb49f2bd7c21371244dae0",
    "../frozen/screen-decode.mjs": "cb4a0fbfed3dda28c14736e6ae9c8b9eb8c87d75916c50d6df80f40eb0368cbe"
};
for (const [name,digest] of Object.entries(supportPins))
    assert.equal(shaBytes(readFileSync(new URL(name,import.meta.url))),digest,name);
const original=read('original-recipe.json'), input=read('input-lock.json');
const predictions=read('predictions.json'), windows=read('native-predicates.json');
const recipeBytes=readFileSync(new URL('gen-sessions/recipes/tiphat.json',import.meta.url));
const recipeSHA256=shaBytes(recipeBytes);
assert.equal(recipeSHA256,'685902383b7d9d719fb2f213207c33ef34b2ddf17f28e3b54396da3366aa5dc8');
const recipe=JSON.parse(recipeBytes);
const {coverage,branches,requireBranchAssertions,branchAssertions,...recordedRecipe}=recipe;
assert.deepEqual(recordedRecipe,original,'strip only the four root additions');
assert.deepEqual(coverage,['mode.debug','object.armor']);
assert.equal(requireBranchAssertions,true); assert.equal(branches.length,7);
assert.deepEqual(branchAssertions.map(a=>[a.branch,a.segment]),branches.map((b,i)=>[b,i]));
assert.deepEqual(input.fields,['name','seed','datetime','nethackrc','moves']);
assert.deepEqual(input.negativeIndexes,[5,6]);
assert.deepEqual(recipe.segments.map(s=>Object.fromEntries(input.fields.map(k=>
    [k,{present:Object.hasOwn(s,k),value:s[k]??null}]))),input.tuples);
assert.deepEqual(recipe.segments.map(s=>Array.from(s.moves,c=>c.charCodeAt(0))),input.keys);

const rawBytes=readFileSync(new URL('gen-sessions/generated/tiphat.session.json',import.meta.url));
const rawSHA256=shaBytes(rawBytes);
assert.equal(rawSHA256,'bb560f2ab00e585855228d94145542284942dcde6fd2bef6c09955abdba678cb');
assert.equal(rawBytes.length,762085);
const native=JSON.parse(rawBytes);
assert.equal(native.source,'c'); assert.equal(native.version,5);
assert.equal(native.segments.length,7);
for (const [key,value] of Object.entries(original))
    if (key!=='segments') assert.deepEqual(native[key],value,'recorded root '+key);
for (const key of ['coverage','branches','requireBranchAssertions','branchAssertions'])
    assert.equal(Object.hasOwn(native,key),false,'raw predates primary metadata '+key);
assert.deepEqual(recordingIntegrityErrors(native),[]);
assert.deepEqual(branchAssertionErrors(recipe,native),[]);
for (const [i,s] of native.segments.entries()) {
    for (const field of input.fields) {
        assert.equal(Object.hasOwn(s,field),input.tuples[i][field].present,`${i} presence ${field}`);
        assert.deepEqual(s[field],input.tuples[i][field].value,`${i} value ${field}`);
    }
    assert.deepEqual(s.steps.map(step=>step.key),[null,...s.moves],`${i} all keys`);
    assert.ok(s.steps.every(step=>typeof step.screen==='string'
        && Array.isArray(step.rng)&&step.rng.every(call=>typeof call==='string')));
    const texts=s.steps.map(step=>preflightDecode(step.screen)
        .map(row=>row.map(preflightCell).join('').trimEnd()).join('\n'));
    const p=windows.windows[i];
    assert.equal(p.index,i);
    assert.equal(p.start,predictions[i].queryEnd);
    assert.equal(p.end,s.moves.length);
    assert.deepEqual(p.screenIncludes,branchAssertions[i].screenIncludes);
    for (const message of p.screenIncludes)
        assert.ok(texts.slice(p.start,p.end+1).some(text=>text.includes(message)),`${i} native window`);
    if (p.wearBefore)
        assert.ok(texts.slice(0,p.start+1).some(text=>text.includes('You are now wearing a fedora.')));
}
assert.equal(native.segments.reduce((n,s)=>n+s.moves.length,0),228);
assert.equal(native.segments.reduce((n,s)=>n+s.steps.length,0),235);
assert.equal(native.segments.flatMap(s=>s.steps).flatMap(s=>s.rng).length,15565);
assert.equal(native.segments.flatMap(s=>s.steps).flatMap(s=>s.animation_frames||[]).length,0);

const sourceManifest=read('source-manifest.json'), candidateManifest=read('candidate-manifest.json');
assert.equal(evidencePins['source-manifest.json'],read('source-seal.json').manifestSHA256);
assert.equal(evidencePins['candidate-manifest.json'],read('candidate-seal.json').manifestSHA256);
for (const [archive,source] of Object.entries({'original-recipe.json':'recipe.json',
    'predictions.json':'predictions.json','input-lock.json':'input-lock.json','ordinary-original.mjs':'probe.mjs',
    'native-predicates.json':'native-predicates.json','source-summary.json':'summary.json',
    'source-pins.json':'source-pins.json','source-review.md':'source-review.md',
    'negative-case-5.json':'case-5.json','negative-case-6.json':'case-6.json','negative-hashes.json':'negative-hashes.json'}))
    assert.equal(evidencePins[archive],sourceManifest[source],archive);
assert.equal(evidencePins['candidate-summary.json'],candidateManifest['summary.json']);
assert.equal(evidencePins['candidate-native.json'],candidateManifest['native.json']);
for (const i of input.negativeIndexes)
    assert.equal(evidencePins[`negative-case-${i}.json`],candidateManifest[`case-${i}.json`]);
assert.equal(evidencePins['negative-hashes.json'],candidateManifest['negative-hashes.json']);
const sourceSummary=read('source-summary.json'), candidateSummary=read('candidate-summary.json');
assert.deepEqual([sourceSummary.passed,sourceSummary.total,sourceSummary.producers,sourceSummary.neutrality],[31,36,7,14]);
assert.deepEqual(sourceSummary.failures.map(c=>[c.index,c.name]),[0,1,2,3,4].map(i=>[i,'C command response']));
assert.deepEqual([candidateSummary.passed,candidateSummary.total,candidateSummary.producers,candidateSummary.neutrality],[36,36,7,14]);
const beforeNative=read('baseline-native.json'), afterNative=read('candidate-native.json');
const exact=row=>row.fullStyleExact&&row.frozenScreenCursorExact&&row.fullRngExact&&row.animationExact;
assert.equal(beforeNative.results.filter(exact).length,2);
assert.equal(afterNative.results.length,7); assert.ok(afterNative.results.every(exact));
for (const i of input.negativeIndexes) assert.deepEqual(beforeNative.results[i],afterNative.results[i]);
assert.equal(read('parent-preflight.json').rawSHA256,rawSHA256);
assert.equal(read('parent-preflight.json').allSevenPredicates,true);
const derivation=read('derivation.json');
const sourceProbe=readFileSync(new URL('ordinary-original.mjs',evidence),'utf8');
let body=sourceProbe.slice(sourceProbe.indexOf(derivation.start),sourceProbe.indexOf(derivation.end,sourceProbe.indexOf(derivation.start)));
assert.equal(shaBytes(body),derivation.originalBodySHA256);
for (const [from,to] of derivation.replacements) {
    assert.ok(body.includes(from),from); body=body.replaceAll(from,to);
}
assert.equal(shaBytes(body),derivation.portableBodySHA256);
const current=readFileSync(new URL(import.meta.url),'utf8');
assert.equal(current.split('// BEGIN ORIGINAL ORDINARY BODY\n')[1].split('\n// END ORIGINAL ORDINARY BODY')[0],body);
// Exact raw/data/history preflight ends here, before tested game imports.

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

const nativeResults=[];
// BEGIN ORIGINAL ORDINARY BODY
const {runSegment} = await import('../js/jsmain.js');
const {InMemoryStorage} = await import('../js/storage.js');
const {ONAMES} = await import('../js/objects_data.js');
const {W_ARMH} = await import('../js/const.js');
const {outputs, hashes, deferred} = await import('./half-damage-reader-observe.mjs');
const {decodeScreen, renderCell} = await import('../frozen/screen-decode.mjs');
const obj = o => o ? Object.fromEntries(['o_id','otyp','invlet','quan','owornmask','cursed','bknown','where'].map(k=>[k,o[k]??null])) : null;
const results = [];
for (const [index, part] of recipe.segments.entries()) {
    const prediction = predictions[index], states = [];
    const previous = Object.getOwnPropertyDescriptor(globalThis, '__step_snapshot');
    let run;
    try {
        globalThis.__step_snapshot = {step:'*', cb(g, step) {
            if (!g.u || !g.level) return;
            states.push({step, turn:g.moves, xy:[g.u.ux,g.u.uy], hp:g.u.uhp,
                hpmax:g.u.uhpmax, mortality:g.u.umortality||0, multi:g.multi||0,
                direction:[g.u.dx,g.u.dy,g.u.dz], helmet:obj(g.u.uarmh),
                inventory:(g.invent||[]).map(obj), topline:g._toplines||'',
                monsters:(g.level.monsters||[]).filter(m=>m.mhp>0)
                    .map(m=>({id:m.m_id,species:m.mnum,xy:[m.mx,m.my]}))});
        }};
        run = await runSegment({...part, storage:new InMemoryStorage()});
    } finally {
        if (previous) Object.defineProperty(globalThis, '__step_snapshot', previous);
        else delete globalThis.__step_snapshot;
    }
    assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis, '__step_snapshot'), previous);
    const out = outputs(run), digest = hashes(out);
    nativeResults.push(compareSegment(index, native.segments[index], out));
    const text = out.screens.map(s=>decodeScreen(s).map(row=>row.map(renderCell).join('').trimEnd()).join('\n'));
    const before = states.find(s=>s.step===prediction.before);
    const hat = before?.inventory.find(o=>o.otyp===ONAMES.FEDORA);
    const checks = [
        {kind:'producer', name:'all keys captured', pass:out.screens.length===part.moves.length+1},
        {kind:'producer', name:'actual wished fedora in slot a', pass:hat?.invlet==='a' && hat.quan===1},
        {kind:'producer', name:'actual wear and curse state', pass:!!hat
            && !!(hat.owornmask&W_ARMH)===prediction.helmetWorn
            && !!before.helmet===prediction.helmetWorn && !!hat.cursed===prediction.cursed},
        {kind:'producer', name:'healthy before command', pass:!!before && before.hp>0 && !before.mortality && before.multi>=0},
        {kind:'behavior', name:'C command response', pass:text.slice(prediction.queryEnd).some(t=>t.includes(prediction.message))},
    ];
    if (index===6) checks.push({kind:'producer', name:'different selected item is an apple',
        pass:before.inventory.some(o=>o.invlet==='b' && o.otyp===ONAMES.APPLE && !o.owornmask)});
    assert.deepEqual(out.slices.flat(), out.calls);
    const plain = outputs(await runSegment({...part, storage:new InMemoryStorage()}));
    const delayed = await deferred(part);
    assert.deepEqual(hashes(plain), digest, 'passive observer neutrality');
    assert.deepEqual(hashes(delayed), digest, 'deferred EOF neutrality');
    const result = {index, name:part.name, hashes:digest, producer:checks.filter(c=>c.kind==='producer').every(c=>c.pass),
        checks, before, states, observedPlainEqual:true, observedDeferredEqual:true};
    results.push(result);
}
// END ORIGINAL ORDINARY BODY

const persisted=JSON.parse(JSON.stringify(results));
for (const i of input.negativeIndexes) {
    assert.equal(JSON.stringify(persisted[i],null,2)+'\n',
        readFileSync(new URL(`negative-case-${i}.json`,evidence),'utf8'),`complete ordinary negative ${i}`);
    assert.deepEqual(nativeResults[i],beforeNative.results[i],`complete native negative ${i}`);
}
assert.deepEqual(results.filter(r=>input.negativeIndexes.includes(r.index))
    .map(r=>({index:r.index,name:r.name,hashes:r.hashes})),read('negative-hashes.json'));
const checks=results.flatMap(r=>r.checks);
const report={cases:results.length,producers:results.filter(r=>r.producer).length,
    passed:checks.filter(c=>c.pass).length,total:checks.length,neutrality:results.length*2,
    nativePassed:nativeResults.filter(exact).length,nativeTotal:nativeResults.length,
    negativeRows:2,negativeHashes:10,completeNativeNegatives:2,
    preflight:{beforeGameplayImports:true,source:'c',version:5,rawSHA256,recipeSHA256,
        fieldsAndPresence:true,keysExact:true,keys:228,boundaries:235,primaryBranches:7,nativeWindows:7,integrityErrors:[]},
    archived:{source:'31/36',native:'2/7',candidate:'36/36 and 7/7'},
    rows:persisted.map((r,i)=>({index:i,name:r.name,rowSHA256:hash(r),statesSHA256:hash(r.states),hashes:r.hashes,
        nativeRowSHA256:hash(nativeResults[i]),nativeExact:exact(nativeResults[i]),
        boundaries:nativeResults[i].boundaries.actual,calls:nativeResults[i].calls.actual,frames:nativeResults[i].frames.actual,
        failedChecks:r.checks.filter(c=>!c.pass)})),
    nativeFailures:nativeResults.filter(r=>!exact(r)).map(r=>({segment:r.segment,
        firstScreen:r.screenDifferences[0]??null,firstCall:r.calls.firstDifference,firstSlice:r.slices.differences[0]??null,
        cursor:r.cursors.firstDifference,frames:r.frames})),nativeReplaysBeyondObserved:0};
if (reportPath) writeFileSync(reportPath,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify(report));
assert.equal(results.length,7); assert.equal(checks.length,36);
assert.ok(checks.every(c=>c.pass),'all original36 source and producer checks');
assert.ok(nativeResults.every(exact),'all7 native styled grids, cursors, calls, slices and frames');
