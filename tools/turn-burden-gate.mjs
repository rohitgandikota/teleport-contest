// C allmain.c movement burden and hack.c overexert_hp, four real keyboard cases.
// Default is read-only. Native comparison reuses the observed pass.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {branchAssertionErrors,recordingIntegrityErrors} from './gen-sessions/assertions.mjs';
import {decodeScreen as preflightDecode} from './gen-sessions/screen-decode.mjs';
import {diffCell} from '../frozen/screen-decode.mjs';
const shaBytes=value=>createHash('sha256').update(value).digest('hex');
assert.ok(process.argv.length<=3&&!process.argv[2]?.startsWith('--'),
    'usage: node tools/turn-burden-gate.mjs [new-report.json]');
const reportPath=process.argv[2];
assert.ok(!reportPath||!fs.existsSync(reportPath),'report path must be new');
const evidence=new URL('gen-sessions/evidence/turn-burden/',import.meta.url);
const bytes=name=>fs.readFileSync(new URL(name,evidence));
const read=name=>JSON.parse(bytes(name));
const evidencePins={
    "README.md": "16c859221eacdf47f435029b74eb6114e9fcc00799843d01e2b4a1de89c287e5",
    "assertions.md": "5aa7a8be0345596af20f6db329e4fdf44c61b5590724291c379a3aac40eb96ce",
    "baseline-native.json": "908dd68a8a3fa47599b298cf7fe03e7dab33fa87064ed55ce2b0867110fe0cec",
    "candidate-batch-receipt.json": "f92b5561a4241c72b9854c6c47ed1b5d0acd580395082db13df4a07728b61625",
    "candidate-manifest.json": "861192cda49f956d81ccd2d8dd0126e2c9921461166cfc78de91d1c9b506af42",
    "candidate-native.json": "fac48b62cf943d88b205afa9152be0e0213d05faf87ab8827e7410b85db9fa97",
    "candidate-review.md": "57f0065090dbd180cea4319bac25a00ccddd14f64ce30a979eee6707741ee0f3",
    "candidate-seal.json": "87e51ec2633cc0a012abd361ca5e13645ca949de12a6677e33a82b211e057712",
    "candidate-summary.json": "3f884593aa8f41a20325279f78e2bf1b90c08c2d358ba9911b9d6db2d4d21861",
    "case-digests.json": "cd5bb6891dbb6c295a1abae59fe81d89fd7a035e51ee160e5aed66c62eb90a15",
    "compare-native-original.mjs": "c2663cfbb2c30e5b114d8e64a0519ec70e2a86580ab9add67d7646e89f87b876",
    "derivation.json": "a1f757eb433817473d94c260f396a08b0c317a88cdbcb79ed008f214d4ef2786",
    "input-lock.json": "61596fd1ae25dfd6a66f5f7cf429f72ea42a9d95a5a64bc8c375e30b6c9ce196",
    "metadata-derivation.json": "783b506f05a322bae2053a70f41b4dcff839ea26c40c61aaa2cddbbea1528d21",
    "metadata-manifest.json": "cc5a7eed03f4572e87048e557d0a627df4635ec52cb087ff16f884b4c5865e17",
    "metadata-seal.json": "0000fccd15afa933b7323ece121cc71712fc39b486e273c5599a80b7a51df12f",
    "metadata-verifier-original.mjs": "cf25a5a07931cfbdf479250821e37ff14562e01a9550c3e1d04c31e524427dc7",
    "native-source-pins.json": "d8564f9ffedad103ef4870ec3ebb4744d7075a8a0e5d13c650fca5f530bb676e",
    "negative-hashes.json": "d92c5aed1c233f1bb7e2961c5904674eb881bbaa40e4c7f9a4920d0afe82ec8c",
    "negative-rows.json": "e457fbfee4284ae54c4ec655b21d619276d4625960bcc5306ce1399c84347a55",
    "ordinary-original.mjs": "9373de365ec2eff52f7345dd3367b285896c65c923666968d23b46d75beebaf2",
    "original-recipe.json": "40c4c9de64c15d45b2fe2bb81b9ceed181db8c81fe25c5bf8f68b1a2810bbd39",
    "parent-preflight.json": "de37fb634427eb4029c676f799b0b76dd39644180cde27c30d15e6b15d711584",
    "parent-preflight.log": "02672176e2d681860499f74c32a02ad41540270f74625453ebdddafb0ca4a5ec",
    "parent-recording.json": "2c267dba828b728393ecd297769a7e21c7531ae49a39ad97abdd2c0a1cd92dcb",
    "predictions.json": "3ed6aa30f8b421038f2695140b5a6f51fa2b830866107477e0fedbb6382ec639",
    "proposal-manifest.json": "0880deeb68c4f0d5030e05d2da0d0161e7040cd49a5fc9a37a8761e57bcf0232",
    "proposal-seal.json": "8fc84eb9f70ce1e0e418d1a20ca00259205c02cde678e7caab2a2643624205eb",
    "provenance.json": "7c55292ee8590fb738a95684871791535f11f1ac42a07c409f1353c2ceee8a1b",
    "source-batch-receipt.json": "e39b220e47bd0eabd324945204265489f85d3f439f3132d0b75388d5d2e82732",
    "source-limits.md": "96730b89833d1c532f2a6ca9db582d17a7d00ef339d4dd4991933943eeb1ef0b",
    "source-manifest.json": "7eb95036685a633f4615a7724ec97c22ecfb18507b7ccadbcedd4cf1ad1cfa7c",
    "source-ranges.json": "c2de1f1972d21b2e637dccba9c2f86d0348f8e4b17c7d195feef71ff1a50b5a9",
    "source-review.md": "872daded6f566ab7a54fbc7ee77836b7f58af501466a3f8aff0ecdac46c04eaa",
    "source-seal.json": "8c61a2f39334143790bf7e2eaa3838fe91a28c4bcdaa06feb9e1cf383f4904af",
    "source-summary.json": "4d039beebfec08bcece53d9f24dd0c9bd1a053e76c00960f9c886d1c97eddf73",
    "window-predicates.json": "da8c8c31d3955a232497174c6610184e2bd921a4f94b9a4a857b5d7b0b8f8003"
};
for (const [name,digest] of Object.entries(evidencePins)) assert.equal(shaBytes(bytes(name)),digest,name);
const supportPins={
    "half-damage-reader-observe.mjs": "201cdafe4409d5d58414c1d0ebc0449c32b29834cdf35c72c151a555d9031d07",
    "gen-sessions/assertions.mjs": "aed2dfe01e18cb2e8b0d62e389ab9d8a9c02b0e3e98d4e427fcead4c228e3adc",
    "gen-sessions/screen-decode.mjs": "0831fd4db121dab1d3c8f80efac29c68ce50f67fedbb49f2bd7c21371244dae0",
    "../frozen/screen-decode.mjs": "cb4a0fbfed3dda28c14736e6ae9c8b9eb8c87d75916c50d6df80f40eb0368cbe"
};
for (const [name,digest] of Object.entries(supportPins))
    assert.equal(shaBytes(fs.readFileSync(new URL(name,import.meta.url))),digest,name);
const originalRecipe=read('original-recipe.json'), original=read('input-lock.json');
const predictions=read('predictions.json'), windows=read('window-predicates.json');
const lock=read('metadata-derivation.json');
const recipeBytes=fs.readFileSync(new URL('gen-sessions/recipes/turn-burden.json',import.meta.url));
const recipeSHA256=shaBytes(recipeBytes);
assert.equal(recipeSHA256,'cf66bceeb0a614daeea2aa20499f871456355ab6dcfe5b3b2c6e5ecf05f196eb');
const recipe=JSON.parse(recipeBytes), primary=recipe;
const unchanged=structuredClone(recipe);
for (const key of lock.onlyRootAdditions) {
    assert.ok(!Object.hasOwn(originalRecipe,key),key+' must be a root addition');
    delete unchanged[key];
}
assert.deepEqual(unchanged,originalRecipe);
assert.equal(JSON.stringify(unchanged,null,2)+'\n',bytes('original-recipe.json').toString('utf8'));
assert.deepEqual(lock.onlyRootAdditions,['version','source','coverage','branches','requireBranchAssertions','branchAssertions']);
assert.equal(recipe.source,'c'); assert.equal(recipe.version,5);
assert.deepEqual(recipe.coverage,['mode.debug']);
assert.equal(recipe.requireBranchAssertions,true); assert.equal(recipe.branches.length,4);
assert.deepEqual(recipe.branchAssertions.map(a=>[a.branch,a.segment]),recipe.branches.map((b,i)=>[b,i]));
assert.deepEqual(original.fields,['name','seed','datetime','nethackrc','moves']);
assert.deepEqual(original.negativeIndexes,[2,3]);
assert.deepEqual(recipe.segments.map(part=>original.fields.map(field=>({field,
    present:Object.hasOwn(part,field),...(Object.hasOwn(part,field)?{value:part[field]}:{})}))),original.tuples);
assert.deepEqual(recipe.segments.map(part=>Array.from(part.moves,c=>c.charCodeAt(0))),original.keys);
assert.deepEqual(lock.fields,original.fields); assert.equal(predictions.length,4);
assert.equal(windows.beforeOriginalC,true); assert.equal(windows.turnsAreDirectNativeObservations,false);
assert.deepEqual(windows.statusRows,[22,23]); assert.equal(windows.cases.length,4);
for (const c of windows.cases) {
    const p=predictions[c.segment];
    assert.equal(c.name,recipe.segments[c.segment].name); assert.equal(c.branch,recipe.branches[c.segment]);
    assert.equal(c.burden,p.expectedBurden); assert.equal(c.negative,p.negative); assert.equal(c.setup.step,p.before);
    assert.equal(c.phases.length,p.phases.length);
    for (const [i,q] of c.phases.entries()) {
        const a=p.phases[i];
        assert.deepEqual([q.index,q.key,q.before,q.after,q.expectedDisplacement],
            [a.index,a.key,a.before,a.after,a.expectedDisplacement]);
        assert.equal(recipe.segments[c.segment].moves[q.before],q.key);
        assert.deepEqual([q.statusStart,q.statusEnd],[q.before+1,q.after]);
    }
}
const rawBytes=fs.readFileSync(new URL('gen-sessions/generated/turn-burden.session.json',import.meta.url));
const rawSHA256=shaBytes(rawBytes);
assert.equal(rawSHA256,'cd285dfdfdc7d235a86023ebe983deb4177b8437dc1e4f3d3c6f9643fe06132c');
assert.equal(rawBytes.length,1018866);
const native=JSON.parse(rawBytes);
let nativeWindows;
{
const decodeScreen=preflightDecode;
// BEGIN ORIGINAL NATIVE PREFLIGHT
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
// END ORIGINAL NATIVE PREFLIGHT
recordedInputs(native);
nativeWindows=statusWindows(native);
}
assert.equal(native.segments.reduce((n,s)=>n+s.moves.length,0),1296);
assert.equal(native.segments.reduce((n,s)=>n+s.steps.length,0),1300);
assert.equal(native.segments.flatMap(s=>s.steps).flatMap(s=>s.rng).length,9338);
assert.equal(native.segments.flatMap(s=>s.steps).flatMap(s=>s.animation_frames||[]).length,0);
assert.equal(nativeWindows.reduce((n,w)=>n+w.checkedStatusBoundaries,0),364);
for (const label of ['proposal','source','metadata','candidate'])
    assert.equal(evidencePins[label+'-manifest.json'],read(label+'-seal.json').manifestSHA256);
const proposalManifest=read('proposal-manifest.json'), sourceManifest=read('source-manifest.json');
const metadataManifest=read('metadata-manifest.json').files, candidateManifest=read('candidate-manifest.json');
for (const [archive,name] of Object.entries({'original-recipe.json':'proposal-recipe.json',
    'predictions.json':'proposal-predictions.json','input-lock.json':'input-proposal-lock.json',
    'assertions.md':'ASSERTIONS.md','source-review.md':'SOURCE-REVIEW.md','source-limits.md':'PRAYER-AND-LIMITS.md',
    'source-ranges.json':'source-ranges.json'})) assert.equal(evidencePins[archive],proposalManifest[name]);
for (const [archive,name] of Object.entries({'ordinary-original.mjs':'probe.mjs','source-summary.json':'checks.json',
    'negative-rows.json':'negative-rows.json','negative-hashes.json':'negative-hashes.json',
    'source-batch-receipt.json':'run-receipt.json'})) assert.equal(evidencePins[archive],sourceManifest[name]);
assert.equal(recipeSHA256,metadataManifest['primary-recipe.json']);
assert.equal(evidencePins['window-predicates.json'],metadataManifest['window-predicates.json']);
assert.equal(evidencePins['metadata-verifier-original.mjs'],metadataManifest['verify.mjs']);
for (const [archive,name] of Object.entries({'candidate-native.json':'native.json','candidate-summary.json':'checks.json',
    'candidate-batch-receipt.json':'batch-receipt.json','candidate-review.md':'OWNER-REVIEW.md',
    'negative-rows.json':'negative-rows.json','negative-hashes.json':'negative-hashes.json'}))
    assert.equal(evidencePins[archive],candidateManifest[name]);
const sourceSummary=read('source-summary.json'), candidateSummary=read('candidate-summary.json');
assert.deepEqual([sourceSummary.passed,sourceSummary.total,sourceSummary.failures.length],[179,184,5]);
assert.deepEqual(sourceSummary.producer,{passed:148,total:148});
assert.deepEqual(sourceSummary.sourceAssertions,{passed:23,total:28});
assert.deepEqual(sourceSummary.neutrality,{passed:8,total:8});
assert.deepEqual([candidateSummary.passed,candidateSummary.total,candidateSummary.failures.length],[184,184,0]);
const beforeNative=read('baseline-native.json'), afterNative=read('candidate-native.json');
const exact=row=>row.fullStyleExact&&row.frozenScreenCursorExact&&row.fullRngExact&&row.animationExact;
assert.deepEqual(beforeNative.results.map(exact),[false,false,true,true]);
assert.deepEqual(afterNative.results.map(exact),[true,true,true,true]);
for (const i of original.negativeIndexes) assert.deepEqual(beforeNative.results[i],afterNative.results[i]);
const recording=read('parent-recording.json');
assert.equal(recording.rawSha256,rawSHA256); assert.equal(recording.exit,0);
assert.equal(recording.primaryRecipeSHA256,recipeSHA256); assert.equal(recording.cExecutedOnce,true);
assert.equal(read('parent-preflight.json').exit,0);
assert.equal(shaBytes(bytes('parent-preflight.log')),read('parent-preflight.json').logSHA256);
const derivation=read('derivation.json'), sourceProbe=bytes('ordinary-original.mjs').toString('utf8');
let body=sourceProbe.slice(sourceProbe.indexOf(derivation.start),sourceProbe.indexOf(derivation.end,sourceProbe.indexOf(derivation.start)));
assert.equal(shaBytes(body),derivation.originalBodySHA256);
for (const [from,to] of derivation.replacements) {
    assert.ok(body.includes(from),from); body=body.replaceAll(from,to);
}
assert.equal(shaBytes(body),derivation.portableBodySHA256);
const current=fs.readFileSync(new URL(import.meta.url),'utf8');
assert.equal(current.split('// BEGIN ORIGINAL ORDINARY BODY\n')[1].split('\n// END ORIGINAL ORDINARY BODY')[0],body);
assert.equal(shaBytes(current.split('// BEGIN ORIGINAL NATIVE PREFLIGHT\n')[1].split('\n// END ORIGINAL NATIVE PREFLIGHT')[0]),
    derivation.nativePreflightBodySHA256);
assert.equal(shaBytes(current.split('// BEGIN NATIVE COMPARATOR\n')[1].split('\n// END NATIVE COMPARATOR')[0]),
    derivation.nativeComparator.inlineSHA256);
// Exact raw/data/history preflight ends here, before tested game imports.

// BEGIN NATIVE COMPARATOR
const calls=a=>(a||[]).map(s=>{
    const call=String(s).replace(/\s*@\s.*$/,'').replace(/^\d+\s+/,'').trim();
    assert.match(call,/^(?:rn2|rnd|rn1|rnl|rne|rnz|d)\(/,'every raw entry is a retained core RNG call');
    return call;
});
const nativeHash=a=>createHash('sha256').update(JSON.stringify(a)).digest('hex');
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
        rawHashes:{c:Object.fromEntries(Object.entries(c).map(([k,v])=>[k,nativeHash(v)])),js:Object.fromEntries(Object.entries(j).map(([k,v])=>[k,nativeHash(v)]))},
        normalizedHashes:{c:{calls:nativeHash(expectedCalls),slices:nativeHash(expectedSlices)},js:{calls:nativeHash(actualCalls),slices:nativeHash(actualSlices)}}};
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

// BEGIN ORIGINAL ORDINARY BODY
const {runSegment} = await import('../js/jsmain.js');
const {InMemoryStorage} = await import('../js/storage.js');
const {ONAMES, OCLASSES} = await import('../js/objects_data.js');
const {A_STR,A_CON,W_ARMG,OBJ_INVENT,ROOM,CORR,STAIRS,NORMAL_SPEED} = await import('../js/const.js');
const {decodeScreen,renderCell} = await import('../frozen/screen-decode.mjs');
const {outputs,hashes,hash,deferred} = await import('./half-damage-reader-observe.mjs');
const nonzero = o => Object.fromEntries(Object.entries(o||{}).filter(([,v]) =>
    (typeof v==='number' || typeof v==='boolean') && v));
const obj = o => o ? Object.fromEntries(['o_id','otyp','oclass','quan','owt','where','invlet',
    'owornmask','cursed','blessed','oartifact'].map(k=>[k,o[k]??null])) : null;

function snapshot(g, step) {
    const u=g.u, inv=(g.invent||[]).map(obj);
    const attrs={base:[...(u.acurr?.a||[])],bonus:[...(u.abon?.a||[])],temporary:[...(u.atemp?.a||[])]};
    const sum = i => (attrs.base[i]||0)+(attrs.bonus[i]||0)+(attrs.temporary[i]||0);
    const strength = u.uarmg?.otyp===ONAMES.GAUNTLETS_OF_POWER ? 125 : Math.max(3,Math.min(125,sum(A_STR)));
    const strengthPlain = strength<=18 ? strength : strength<=121 ? 19+Math.trunc(strength/50) : strength-100;
    const constitution=Math.max(3,Math.min(25,sum(A_CON)));
    // Qualified human form only. Reject every special capacity/attribute producer below.
    const capacity=Math.min(1000,25*(strengthPlain+constitution)+50);
    const weight=inv.reduce((n,o)=>n+(o.oclass===OCLASSES.COIN_CLASS?Math.trunc((o.quan+50)/100):o.owt),0);
    const burden=weight<=capacity?0:Math.min(Math.trunc(2*(weight-capacity)/capacity)+1,5);
    const cell=g.level.locations?.[u.ux]?.[u.uy];
    return {step,turn:g.moves,xy:[u.ux,u.uy],previousXY:[u.ux0,u.uy0],umoved:!!u.umoved,
        movement:u.umovement,savedBurdenPresent:Object.hasOwn(g,'mvl_wtcap'),savedBurden:g.mvl_wtcap??null,
        wcPresent:Object.hasOwn(g,'wc'),wc:g.wc??null,form:u.umonnum,baseForm:u.umonster,
        hp:u.uhp,hpmax:u.uhpmax,mh:u.mh,mhmax:u.mhmax,mortality:u.umortality||0,
        level:{...u.uz},speed:g.youmonst?.data?.mmove,attrs,
        pure:{strength,strengthPlain,constitution,weight,capacity,burden},inventory:inv,
        equipment:Object.fromEntries(['uwep','uarmg','uarm','uarmc','uarmh','uarmf','uarmu','uarms','uleft','uright','uamul','ublindf']
            .map(k=>[k,obj(u[k])])),intrinsic:nonzero(u.intrinsic),extrinsic:nonzero(u.uprops),blocked:nonzero(u.blocked),
        flags:{mounted:!!u.usteed,swallowed:!!u.uswallow,stuck:!!u.ustuck,trapped:u.utrap||0,
            inWater:!!u.uinwater,buried:!!u.uburied,activeRegions:(g.regions||[]).length,
            invulnerable:!!u.uinvulnerable,asleep:u.usleep||0,multi:g.multi||0,multiReason:g.multi_reason??null,
            hunger:u.uhunger,hungerState:u.uhs,woundedLegs:u.EWounded_legs||0,
            gameover:!!(g.program_state?.gameover||g.program_state_gameover),contextMove:!!g.context?.move},
        terrain:cell?{typ:cell.typ,doormask:cell.doormask??0}:null,
        traps:(g.level.traps||[]).filter(t=>t.tx===u.ux&&t.ty===u.uy).map(t=>({type:t.ttyp,x:t.tx,y:t.ty})),
        monsters:(g.level.monsters||[]).filter(m=>m.mhp>0).map(m=>({id:m.m_id,species:m.mnum,
            xy:[m.mx,m.my],hp:m.mhp,peaceful:!!m.mpeaceful,tame:!!m.mtame,movement:m.movement})),
        message:g._toplines||''};
}

function safe(s) {
    if (!s) return false;
    const h=s.intrinsic, e=s.extrinsic, f=s.flags;
    const properties=[['HRegeneration','REGENERATION'],['HFast','FAST'],['HFumbling','FUMBLING'],
        ['HStun','STUNNED'],['HConfusion','CONFUSION'],['HSick','SICK'],['HStoned','STONED'],
        ['HSlimed','SLIMED'],['HStrangled','STRANGLED'],['HVomiting','VOMITING'],['HGlib','GLIB'],
        ['HBlinded','BLINDED'],['HSleepy','SLEEPY'],['HLevitation','LEVITATION'],['HFlying','FLYING'],
        ['HPolymorph','POLYMORPH'],['HTeleportation','TELEPORT']];
    return s.form===s.baseForm && s.speed===NORMAL_SPEED && s.hp>1 && !s.mortality
        && !properties.some(([a,b])=>h[a]||e[b]) && !f.mounted && !f.swallowed && !f.stuck
        && !f.trapped && !f.invulnerable && !f.asleep && f.multi>=0 && !f.woundedLegs
        && !f.inWater && !f.buried && !f.activeRegions
        && !f.gameover && f.hunger>150 && !s.equipment.uwep && !s.equipment.ublindf;
}

function loadMatches(s, p) {
    if (!s) return false;
    const gloves=s.inventory.filter(o=>o.otyp===ONAMES.GAUNTLETS_OF_POWER);
    const stones=s.inventory.filter(o=>o.otyp===ONAMES.LOADSTONE);
    return gloves.length===1 && gloves[0].quan===1 && gloves[0].owt===30
        && s.equipment.uarmg?.o_id===gloves[0].o_id && !!(gloves[0].owornmask&W_ARMG)
        && stones.length>0 && stones.every(o=>o.cursed&&o.owt===500*o.quan)
        && stones.reduce((n,o)=>n+o.quan,0)===p.loadstones
        && s.inventory.length===gloves.length+stones.length
        && s.inventory.every(o=>o.where===OBJ_INVENT)
        && s.pure.weight===p.expectedInventoryWeight && s.pure.capacity===p.expectedCapacity
        && s.pure.burden===p.expectedBurden && s.wc===p.expectedCapacity
        && s.pure.strengthPlain===25 && s.pure.constitution===14;
}

async function ordinary(part, observed) {
    const states=[];
    const previous=Object.getOwnPropertyDescriptor(globalThis,'__step_snapshot');
    let output=null, error=null;
    try {
        if (observed) globalThis.__step_snapshot={step:'*',cb(g,step){
            if (g.u && g.level) states.push(snapshot(g,step));
        }};
        output=structuredClone(outputs(await runSegment({...part,storage:new InMemoryStorage()})));
    } catch (e) { error={name:e.name,message:e.message,stack:e.stack}; }
    finally {
        if (previous) Object.defineProperty(globalThis,'__step_snapshot',previous);
        else delete globalThis.__step_snapshot;
    }
    assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis,'__step_snapshot'),previous);
    return {states,output,error};
}

function analyze(index, observed, plain, delayed) {
    const p=predictions[index], part=recipe.segments[index], states=observed.states;
    const byStep=new Map(states.map(s=>[s.step,s])), start=byStep.get(p.before);
    const checks=[];
    const check=(kind,name,pass,detail)=>checks.push({kind,name,pass:!!pass,...(detail===undefined?{}:{detail})});
    check('producer','all keys and consistent RNG slices',!!observed.output
        && observed.output.screens.length===part.moves.length+1
        && isDeepStrictEqual(observed.output.slices.flat(),observed.output.calls));
    check('producer','no runtime exceptions',!observed.error&&!plain.error&&!delayed.error,
        {observed:observed.error,plain:plain.error,deferred:delayed.error});
    const texts=(observed.output?.screens||[]).map(screen=>decodeScreen(screen)
        .slice(0,2).map(row=>row.map(renderCell).join('').trimEnd()).join('\n'));
    check('producer','blessed cleanup scroll acquired and consumed through star',
        states.some(s=>s.step<p.before&&s.inventory.some(o=>o.otyp===ONAMES.SCR_GENOCIDE&&o.blessed))
        && texts.some(t=>/Eliminated \d+ monsters?\./.test(t))
        && start && !start.inventory.some(o=>o.otyp===ONAMES.SCR_GENOCIDE));
    check('producer','actual worn gloves, cursed load, weight and capacity',loadMatches(start,p),start?.pure);
    check('producer','healthy human entry, normal speed and no special producers',safe(start)
        && start.hp===start.hpmax && start.hpmax>=12);
    const phases=[];
    for (const phase of p.phases) {
        const before=byStep.get(phase.before), after=byStep.get(phase.after);
        const window=states.filter(s=>s.step>=phase.before&&s.step<=phase.after);
        const displacement=before&&after?after.xy.map((v,j)=>v-before.xy[j]):null;
        const elapsed=before&&after?after.turn-before.turn:null;
        const grant=p.expectedBurden===3?3:p.expectedBurden===4?2:6;
        const expectedTurns=before?Math.max(0,Math.ceil((2*NORMAL_SPEED-before.movement)/grant)):null;
        const crossed=before&&after&&p.exertionPeriod
            ?Math.floor(after.turn/p.exertionPeriod)-Math.floor(before.turn/p.exertionPeriod):0;
        const expectedLoss=p.moving&&!p.negative?crossed:0;
        const prefix='phase '+phase.index+': ';
        const phaseFirst=checks.length;
        check('producer',prefix+'actual displacement and time allocation',before&&after
            && isDeepStrictEqual(displacement,phase.expectedDisplacement) && elapsed>0&&elapsed===expectedTurns,
            {displacement,elapsed,expectedTurns});
        const drained=window.filter(s=>s.step>=phase.after-5);
        check('producer',prefix+'padding adds no turns after action drains',drained.length===6&&after
            && drained.every(s=>s.turn===after.turn&&isDeepStrictEqual(s.xy,after.xy)));
        check('producer',prefix+'stable load and captured burden after time advances',before&&after
            && window.every(s=>loadMatches(s,p))
            && window.filter(s=>s.turn>before.turn).every(s=>s.savedBurden===p.expectedBurden)
            && after.savedBurden===p.expectedBurden);
        check('producer',prefix+'human stamina, health maximum and status remain qualified',before&&after
            && window.every(s=>safe(s)&&s.hpmax===start?.hpmax&&isDeepStrictEqual(s.level,start?.level))
            && (!p.moving||before.hp>=10||before.hp===before.hpmax));
        const hostile=window.flatMap(s=>s.monsters.filter(m=>!m.peaceful&&!m.tame)
            .map(m=>({step:s.step,turn:s.turn,...m})));
        check('producer',prefix+'no hostile actors or hazardous route cells',window.length>0
            && hostile.length===0 && window.every(s=>!s.traps.length&&[ROOM,CORR,STAIRS].includes(s.terrain?.typ)),
            {hostileActors:[...new Map(hostile.map(m=>[m.id,m])).values()],
                hazardousSteps:window.filter(s=>s.traps.length||![ROOM,CORR,STAIRS].includes(s.terrain?.typ)).map(s=>s.step)});
        const samples=[];
        for (const s of window) {
            const v={turn:s.turn,xy:s.xy,hp:s.hp,movement:s.movement,savedBurden:s.savedBurden,wc:s.wc,umoved:s.umoved};
            if (!samples.length||!isDeepStrictEqual(samples.at(-1).value,v)) samples.push({step:s.step,value:v});
        }
        phases.push({...phase,turns:before&&after?[before.turn,after.turn]:null,displacement,elapsed,
            expectedTurns,cadenceCrossings:crossed,expectedHPLoss:expectedLoss,
            actualHPLoss:before&&after?before.hp-after.hp:null,
            qualified:checks.slice(phaseFirst).every(c=>c.pass),samples});
    }
    const cadence=phases.reduce((n,q)=>n+q.expectedHPLoss,0);
    check('producer','positive crosses actual cadence',p.negative||cadence>0,{expectedLoss:cadence});
    check('producer','cadence stays within locked stamina bound',cadence<=p.maxCadenceLossOverActionWindow,
        {expectedLoss:cadence,lockedMaximum:p.maxCadenceLossOverActionWindow});
    const qualified=checks.every(c=>c.pass), skipped=[];
    for (const phase of phases) {
        const name='phase '+phase.index+': C active-HP exertion count';
        if (qualified) check('source',name,phase.actualHPLoss===phase.expectedHPLoss,
            {actual:phase.actualHPLoss,expected:phase.expectedHPLoss});
        else skipped.push({name,reason:'At least one locked setup/action producer failed; no HP attribution.'});
    }
    const end=byStep.get(p.phases.at(-1).after);
    if (qualified) check('source','whole action-window HP loss',start.hp-end.hp===cadence,
        {actual:start.hp-end.hp,expected:cadence});
    else skipped.push({name:'whole action-window HP loss',reason:'Producer not qualified.'});
    check('neutrality','observed equals plain, all five collections',!!observed.output&&!!plain.output
        && isDeepStrictEqual(observed.output,plain.output));
    check('neutrality','plain equals deferred EOF, all five collections',!!plain.output&&!!delayed.output
        && isDeepStrictEqual(plain.output,delayed.output));
    const windowStates=states.filter(s=>s.step>=p.before);
    const interference=windowStates.filter(s=>!safe(s)||s.monsters.some(m=>!m.peaceful&&!m.tame)||s.traps.length);
    return {index,name:part.name,negative:p.negative,producerQualified:qualified,
        sourceAttributed:qualified,checks,skipped,hashes:observed.output?hashes(observed.output):null,
        plainHashes:plain.output?hashes(plain.output):null,deferredHashes:delayed.output?hashes(delayed.output):null,
        boundaries:observed.output?.screens.length??0,calls:observed.output?.calls.length??0,
        frames:observed.output?.frames.reduce((n,a)=>n+a.length,0)??0,
        statesSHA256:hash(states),observedStates:states.length,setup:start??null,end:end??null,phases,
        interference:interference.filter((s,i,a)=>i===0||s.turn!==a[i-1].turn).map(s=>({step:s.step,turn:s.turn,
            xy:s.xy,hp:s.hp,flags:s.flags,intrinsic:s.intrinsic,extrinsic:s.extrinsic,monsters:s.monsters,traps:s.traps})),
        cleanupFeedback:[...new Set(texts.filter(t=>/Eliminated \d+ monsters?\./.test(t)))]};
}

const rows=[], nativeResults=[];
for (let index=0;index<recipe.segments.length;index++) {
    const part=recipe.segments[index];
    const observed=await ordinary(part,true);
    nativeResults.push(compareSegment(index,native.segments[index],observed.output));
    const plain=await ordinary(part,false);
    let delayed;
    try { delayed={output:await deferred(part),error:null}; }
    catch(e) { delayed={output:null,error:{name:e.name,message:e.message,stack:e.stack}}; }
    const row=analyze(index,observed,plain,delayed);
    rows.push(row);

}
// END ORIGINAL ORDINARY BODY

const checks=rows.flatMap(r=>r.checks.map(c=>({index:r.index,...c})));
const counts=kind=>({passed:checks.filter(c=>c.kind===kind&&c.pass).length,total:checks.filter(c=>c.kind===kind).length});
const negativeRows=rows.filter(r=>r.negative);
assert.equal(JSON.stringify(negativeRows,null,2)+'\n',bytes('negative-rows.json').toString('utf8'),
    'both complete original ordinary negative rows');
const negativeHashes=negativeRows.map(r=>({index:r.index,producerQualified:r.producerQualified,hashes:r.hashes}));
assert.equal(JSON.stringify(negativeHashes,null,2)+'\n',bytes('negative-hashes.json').toString('utf8'));
for (const i of original.negativeIndexes) assert.deepEqual(nativeResults[i],beforeNative.results[i],
    'complete original native negative '+i);
const report={cases:rows.length,qualifiedCases:rows.filter(r=>r.producerQualified).length,
    producer:counts('producer'),sourceAssertions:counts('source'),neutrality:counts('neutrality'),
    passed:checks.filter(c=>c.pass).length,total:checks.length,
    skippedHPAssertions:rows.reduce((n,r)=>n+r.skipped.length,0),failures:checks.filter(c=>!c.pass),
    nativePassed:nativeResults.filter(exact).length,nativeTotal:nativeResults.length,
    nativeFailures:nativeResults.filter(r=>!exact(r)),
    preflight:{beforeGameplayImports:true,rawSHA256,recipeSHA256,source:'c',version:5,
        fieldsAndPresence:true,allKeys:1296,boundaries:1300,primaryBranches:4,nativeWindows},
    historical:{sourcePassed:179,sourceTotal:184,sourceFailures:sourceSummary.failures,nativeBaselinePassed:2},
    wholeOrdinaryNegatives:2,wholeNativeNegatives:2,negativeHashCount:10,negativeHashes,
    rows:rows.map((r,i)=>({index:i,rowSHA256:hash(r),statesSHA256:r.statesSHA256,
        hashes:r.hashes,nativeRowSHA256:hash(nativeResults[i])}))};
if (reportPath) fs.writeFileSync(reportPath,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify(report));
assert.deepEqual([report.cases,report.qualifiedCases,report.passed,report.total,report.skippedHPAssertions,
    report.neutrality.passed,report.neutrality.total,report.nativePassed,report.nativeTotal],[4,4,184,184,0,8,8,4,4]);
