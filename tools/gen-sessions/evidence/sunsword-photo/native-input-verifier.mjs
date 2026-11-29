// Read-only metadata and original-C data preflight. Never imports gameplay.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {dirname,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=dirname(fileURLToPath(import.meta.url));
const bytes=n=>fs.readFileSync(resolve(root,n)),read=n=>JSON.parse(bytes(n));
const sha=b=>createHash('sha256').update(b).digest('hex');
const pin=(n,h)=>assert.equal(sha(bytes(n)),h,n);
assert.ok(process.argv.length<=3,'usage: node verify.mjs [parent-native.session.json]');
const seal=read('SEAL.json'),manifest=read('MANIFEST.json');
pin('MANIFEST.json',seal.manifestSHA256);
assert.equal(Object.keys(manifest.files).length,seal.members);
for(const [name,p] of Object.entries(manifest.files)){
    if(p.link)assert.equal(fs.readlinkSync(resolve(root,name)),p.link,name);
    if(p.kind!=='directory-link'){
        pin(name,p.sha256);assert.equal(bytes(name).length,p.bytes,name);
    }
}
const lock=read('derivation-lock.json');
pin('source/SEAL.json',lock.sourceSealSHA256);
pin('source/MANIFEST.json',lock.sourceManifestSHA256);
for(const [directory,digest] of Object.entries({'source':lock.sourceSealSHA256,
    ...Object.fromEntries(Object.entries(lock.historySeals).map(([n,h])=>['source/'+n,h]))})){
    pin(directory+'/SEAL.json',digest);
    const s=read(directory+'/SEAL.json'),m=read(directory+'/MANIFEST.json');
    pin(directory+'/MANIFEST.json',s.manifestSHA256);
    assert.equal(Object.keys(m.files).length,s.members);
    for(const [n,p] of Object.entries(m.files))if(p.kind!=='directory-link')pin(directory+'/'+n,p.sha256);
}
for(const [n,h] of Object.entries(lock.sourcePins))pin('source/'+n,h);
for(const [n,h] of Object.entries(lock.supportPins))pin('../../../'+n,h);
pin('source/runtime.json',lock.runtimeSHA256);
const runtime=read('source/runtime.json');assert.equal(Object.keys(runtime).length,280);
for(const [n,h] of Object.entries(runtime))pin('source/'+n,h);
pin('primary-recipe.json',lock.primaryRecipeSHA256);
pin('window-predicates.json',lock.windowPredicatesSHA256);
const primary=read('primary-recipe.json'),original=read('source/recipe.json'),
    input=read('source/input-lock.json'),plans=read('source/predictions.json'),
    windows=read('window-predicates.json'),stripped=structuredClone(primary);
assert.deepEqual(lock.onlyRootAdditions,
    ['version','source','coverage','branches','requireBranchAssertions','branchAssertions']);
for(const key of lock.onlyRootAdditions){assert.ok(!Object.hasOwn(original,key));delete stripped[key];}
assert.deepEqual(stripped,original);
assert.equal(JSON.stringify(stripped,null,2)+'\n',bytes('source/recipe.json').toString());
assert.deepEqual(input.fields,['name','seed','datetime','nethackrc','moves']);
assert.deepEqual(primary.segments.map(s=>input.fields.map(field=>({field,present:Object.hasOwn(s,field),
    ...(Object.hasOwn(s,field)?{value:s[field]}:{})}))),input.tuples);
assert.deepEqual(primary.segments.map(s=>Array.from(s.moves,c=>c.charCodeAt(0))),input.keys);
assert.deepEqual(input.keys.map(k=>k.length),[696,640,696]);
assert.equal(input.keys.flat().length,2032);assert.deepEqual(input.negativeIndexes,[1,2]);
assert.equal(primary.version,5);assert.equal(primary.source,'c');
assert.deepEqual(primary.coverage,['mode.debug']);assert.equal(primary.requireBranchAssertions,true);
assert.equal(primary.branches.length,3);assert.equal(new Set(primary.branches).size,3);
assert.deepEqual(primary.branchAssertions.map(a=>[a.branch,a.segment]),primary.branches.map((b,i)=>[b,i]));
assert.ok(windows.beforeOriginalC&&!windows.nativeObserved&&!windows.privateStateClaims);
assert.deepEqual(windows.statusRows,[22,23]);assert.equal(windows.cases.length,3);
for(const [i,w] of windows.cases.entries()){
    const p=plans[i];
    assert.deepEqual([w.segment,w.name,w.branch,w.negative],[i,p.name,primary.branches[i],p.negative]);
    assert.deepEqual([w.setupStep,w.entryStep,w.endStep],[p.beforeCreation,p.entry,p.end]);
    assert.deepEqual([w.expectedLevel,w.initialXP,w.finalXP],
        [p.heroLevel,p.initialXP,p.initialXP+p.CSourcePrediction.xpIncrement]);
    assert.deepEqual(w.phases,p.phases.map(q=>Object.fromEntries(
        ['index','direction','actionBefore','directionPrompt','directionConsumed','after','quaffs'].map(k=>[k,q[k]]))));
    assert.equal(w.requiredTargetHitPhases,i===2?0:1);assert.equal(w.requireCancellation,i===2);
    assert.equal(w.photoXP,i===1?49:0);
}
for(const [n,expected] of [['source/checks.json',[399,403,3]],
    ['source/previous/checks.json',[383,388,2]],['source/original/checks.json',[340,356,1]]]){
    const c=read(n);assert.deepEqual([c.passed,c.total,c.qualifiedCases],expected,n);
}
const controls=read('source/negative-hashes.json');assert.deepEqual(controls.map(c=>c.index),[1,2]);
for(const c of controls){
    const row=read(`source/case-${c.index}.json`);
    assert.deepEqual(row.hashes,c.hashes);assert.equal(Object.keys(c.hashes).length,5);
    assert.deepEqual(row.hashes,row.plainHashes);assert.deepEqual(row.hashes,row.deferredHashes);
    assert.ok(row.checks.every(c=>c.pass));
}
const {branchAssertionErrors,recordingIntegrityErrors}=await import(
    pathToFileURL(resolve(root,'../../../tools/gen-sessions/assertions.mjs')));
const {decodeScreen}=await import(pathToFileURL(resolve(root,'../../../tools/gen-sessions/screen-decode.mjs')));
assert.deepEqual(branchAssertionErrors(primary),[]);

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
const report={passed:true,members:seal.members,tuples:3,keys:lock.keyCounts,totalKeys:2032,
    primaryBranches:3,sourceDiagnostic:'399/403,4 unchanged C-source failures',
    originalDiagnostics:['340/356','383/388'],negativeRows:2,negativeHashes:10,
    beforeGameplayImports:true,gameplayRuns:0,nativeExecutions:0,
    primaryRecipeSHA256:sha(bytes('primary-recipe.json')),sealSHA256:sha(bytes('SEAL.json')),
    nativeDataValidation:'pending parent original C'};
if(process.argv[2]){
    const rawBytes=fs.readFileSync(resolve(process.argv[2])),raw=JSON.parse(rawBytes);
    report.nativeWindows=nativePreflight(raw);
    report.rawSHA256=sha(rawBytes);report.rawBytes=rawBytes.length;
    report.nativeDataValidation='C5/root/fields/presence/2032keys/2035boundaries/integrity/3primary/fixedwindows PASS';
}
console.log(JSON.stringify(report));
