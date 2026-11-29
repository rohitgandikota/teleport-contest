// C wizard.c aggravate, original quaffs and the separately locked wait suffix.
// Default is read-only. Native comparisons reuse fresh plain outputs.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,existsSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {branchAssertionErrors,recordingIntegrityErrors} from './gen-sessions/assertions.mjs';
import {decodeScreen,renderCell} from '../frozen/screen-decode.mjs';
const root=new URL('../',import.meta.url);
const evidence=new URL('gen-sessions/evidence/wizard-tower-aggravation/',import.meta.url);
const bytes=n=>readFileSync(new URL(n,evidence));
const read=n=>JSON.parse(bytes(n));
const sha=b=>createHash('sha256').update(b).digest('hex');
assert.ok(process.argv.length<=3&&!process.argv[2]?.startsWith('--'),
    'usage: node tools/wizard-tower-aggravation-gate.mjs [new-report.json]');
const reportPath=process.argv[2];
assert.ok(!reportPath||!existsSync(reportPath),'report path must be new');
assert.equal(sha(bytes('source-contract.json')),'ac969da7f5317edace5196b452c16a87c88e6397d665dcc49b234bc0498df164');
const contract=read('source-contract.json');
const pin=(b,p,name)=>{assert.equal(sha(b),p.sha256,name);assert.equal(b.length,p.bytes,name);};
for(const [n,p] of Object.entries(contract.evidencePins))pin(bytes(n),p,n);
for(const [n,p] of Object.entries(contract.portableDependencyPins))pin(readFileSync(new URL(n,root)),p,n);
const provenance=read('provenance.json');
for(const [n,p] of Object.entries(provenance.copies))pin(bytes(n),p,n);
for(const [label,p] of Object.entries(provenance.sourcePackets)){
    pin(bytes(`history/${label}/SEAL.json`),p.seal,label);
    pin(bytes(`history/${label}/MANIFEST.json`),p.manifest,label);
    const seal=read(`history/${label}/SEAL.json`),m=read(`history/${label}/MANIFEST.json`);
    assert.equal(sha(bytes(`history/${label}/MANIFEST.json`)),seal.manifestSHA256);
    assert.equal(Object.keys(m.files??m).length,seal.members);
}
const derivation=read('body-derivation.json');
const current=readFileSync(new URL(import.meta.url),'utf8');
const between=(s,a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)));
const d=derivation.ordinary;
let body=between(bytes(d.source).toString(),d.start,d.end)+d.end;
assert.equal(sha(body),d.originalSHA256);
for(const [from,to] of d.changes){assert.equal(body.split(from).length,2);body=body.replace(from,to);}
assert.equal(sha(body),d.portableSHA256);
assert.equal(current.split('// BEGIN ORIGINAL ORDINARY BODY\n')[1].split('\n// END ORIGINAL ORDINARY BODY')[0],body);
for(const d of derivation.native){
    let body=between(bytes(d.source).toString(),d.start,d.end);
    assert.equal(sha(body),d.originalSHA256);
    for(const [from,to] of d.changes){assert.equal(body.split(from).length,2);body=body.replace(from,to);}
    assert.equal(sha(body),d.portableSHA256);
    assert.equal(current.split('// BEGIN ORIGINAL C PREFLIGHT\n')[1].split('// END ORIGINAL C PREFLIGHT')[0],body);
}
for(const name of ['assertions','observer']){
    const d=derivation[name];assert.equal(sha(between(current,d.start,d.end)),d.sha256,name);
}

function preflightFamily(family){
const prefix=family.label+'/';
const recipeBytes=readFileSync(new URL(family.recipe.path,root));
pin(recipeBytes,family.recipe,'primary recipe');
const recipe=JSON.parse(recipeBytes),original=read(prefix+'source/recipe.json');
const plans=read(prefix+'source/predictions.json'),input=read(prefix+'source/input-lock.json');
const lock=read(prefix+'metadata/input-lock.json');
assert.equal(sha(bytes(prefix+'metadata/input-lock.json')),read(prefix+'metadata/SEAL.json').inputLockSHA256);
assert.deepEqual(input.fields,['name','seed','datetime','nethackrc','moves']);
assert.deepEqual(recipe.segments.map(s=>Object.fromEntries(input.fields.map(k=>
    [k,{present:Object.hasOwn(s,k),value:s[k]??null}]))),input.tuples);
assert.deepEqual(recipe.segments.map(s=>Array.from(s.moves,c=>c.charCodeAt(0))),input.keys);
assert.deepEqual(input.negativeIndexes,[1,2]);
assert.deepEqual(lock.rootAdditions,['version','source','coverage','branches','requireBranchAssertions','branchAssertions']);
assert.deepEqual(recipe.coverage,['mode.debug']);
assert.equal(recipe.branches.length,3);assert.equal(recipe.requireBranchAssertions,true);

// BEGIN ORIGINAL C PREFLIGHT
const reverse={...recipe};
for(const key of lock.rootAdditions) {assert.ok(!Object.hasOwn(original,key));delete reverse[key];}
assert.deepEqual(reverse,original);
const tuples=s=>input.fields.map(field=>({field,present:Object.hasOwn(s,field),value:s[field]}));
assert.deepEqual(recipe.segments.map(tuples),original.segments.map(tuples));
assert.deepEqual(branchAssertionErrors(recipe),[]);
assert.equal(recipe.segments.reduce((n,s)=>n+s.moves.length,0),family.keys);
const rawBytes=readFileSync(new URL(family.raw.path,root));
assert.equal(sha(rawBytes),family.raw.sha256);
const raw=JSON.parse(rawBytes);
assert.equal(raw.source,'c');assert.equal(raw.version,5);
assert.deepEqual(Object.keys(raw).sort(),Object.keys(recipe).sort());
for(const key of Object.keys(recipe).filter(k=>k!=='segments'))assert.deepEqual(raw[key],recipe[key]);
assert.deepEqual(raw.segments.map(tuples),recipe.segments.map(tuples));
assert.deepEqual(recordingIntegrityErrors(raw),[]);
assert.deepEqual(branchAssertionErrors(recipe,raw),[]);
const windows=[];
for(const [i,part] of raw.segments.entries()) {
    const plan=plans[i];
    assert.deepEqual(part.steps.map(s=>s.key),[null,...recipe.segments[i].moves]);
    const steps=part.steps.slice(plan.actionEnd,plan.final+1);
    const text=steps.map(s=>decodeScreen(s.screen).map(row=>row.map(renderCell).join('').trimEnd()).join('\n')).join('\n');
    const ownerCalls=steps.flatMap(s=>s.rng).filter(s=>s.includes('@ peffect_invisibility(potion.c:'));
    assert.ok(ownerCalls.length,part.name+': real invisibility effect in fixed action window');
    assert.equal(text.includes('For some reason, you feel your presence is known.'),plan.cursed,part.name);
    windows.push({index:i,from:plan.actionEnd,to:plan.final,cursedMessage:plan.cursed,ownerCalls});
}
// END ORIGINAL C PREFLIGHT
pin(rawBytes,family.raw,'canonical C raw');
assert.equal(raw.segments.length,3);
assert.equal(raw.segments.reduce((n,s)=>n+s.steps.length,0),family.boundaries);
const recording=read(prefix+'parent-recording.json');
assert.equal(recording.rawSha256,family.raw.sha256);
assert.equal(recording.primaryRecipeSHA256,family.recipe.sha256);
assert.equal(recording.exit,0);assert.equal(recording.cExecutedOnce,true);
assert.equal(sha(bytes(prefix+'parent-recording.log')),recording.logSHA256);
const parent=read(prefix+'parent-preflight.json');
assert.equal(parent.pass,true);assert.equal(parent.rawSHA256,family.raw.sha256);
assert.deepEqual(parent.windows,windows);
return {family,recipe,plans,input,native:raw,preflight:{label:family.label,
    rawSHA256:family.raw.sha256,recipeSHA256:family.recipe.sha256,source:'c',version:5,
    exactRootMetadata:true,fiveFieldPresences:true,keys:family.keys,boundaries:family.boundaries,
    integrity:true,primaryBranches:3,windows,beforeGameplayImports:true}};
}
const families=contract.families.map(preflightFamily);
const ids=families.flatMap(f=>f.recipe.branches);assert.equal(new Set(ids).size,6);
// Record the actual installed graph, not the historical source snapshot.
function runtimeSHA256(){
    const names=readdirSync(new URL('js/',root),{recursive:true}).filter(n=>n.endsWith('.js')).sort();
    const map=Object.fromEntries(names.map(n=>['js/'+n,sha(readFileSync(new URL('js/'+n,root)))]));
    return sha(JSON.stringify(map,null,2)+'\n');
}
const graphBefore=runtimeSHA256();
// All source, tuple, raw, integrity and C windows above precede game imports.
const {runSegment}=await import('../js/jsmain.js');
const {InMemoryStorage}=await import('../js/storage.js');
const {ONAMES}=await import('../js/objects_data.js');
const {PMNAMES}=await import('../js/monst_data.js');
const {outputs,hashes,deferred}=await import('./half-damage-reader-observe.mjs');
const {compareSegment}=await import('./wizard-intervention-compare.mjs');
const saved=new Map();
const exact=r=>r.fullStyleExact&&r.frozenScreenCursorExact&&r.fullRngExact&&r.animationExact;
async function runFamily({family,recipe,input,plans,native}){
const nativeResults=[];
const save=(n,v)=>{const key=family.label+'/'+n;assert.ok(!saved.has(key));saved.set(key,JSON.stringify(v,null,2)+'\n');};

// BEGIN ORIGINAL ORDINARY BODY
const inside = (xy, rect) => rect.nlx > 0 && xy[0]>=rect.nlx && xy[0]<=rect.nhx
    && xy[1]>=rect.nly && xy[1]<=rect.nhy;
const results = [];
for (const [index, part] of recipe.segments.entries()) {
    const plan = plans[index], states = [], checks = [];
    const check = (kind, name, fn) => {
        try { fn(); checks.push({kind,name,pass:true}); }
        catch (e) { checks.push({kind,name,pass:false,error:e.message.slice(0,600)}); }
    };
    const previous = Object.getOwnPropertyDescriptor(globalThis, '__step_snapshot');
    let run;
    try {
        globalThis.__step_snapshot = {step:'*', cb(g, step) {
            if (!g.u || !g.level || step < plan.before) return;
            states.push({step, turn:g.moves, xy:[g.u.ux,g.u.uy], level:[g.u.uz.dnum,g.u.uz.dlevel],
                wizardLevel:g.wiz1_level, rectangle:{...g.dndest}, mortality:g.u.umortality||0,
                hinvis:g.u.intrinsic?.HInvis||0,
                inventory:(g.invent||[]).map(o=>({id:o.o_id,type:o.otyp,letter:o.invlet,cursed:!!o.cursed})),
                monsters:(g.level.monsters||[]).filter(m=>m.mhp>0).map(m=>({id:m.m_id,
                    species:m.mnum,xy:[m.mx,m.my],sleeping:!!m.msleeping,peaceful:!!m.mpeaceful,
                    strategy:m.mstrategy,mcanmove:m.mcanmove,frozen:m.mfrozen}))});
        }};
        run = await runSegment({...part, storage:new InMemoryStorage()});
    } finally {
        if (previous) Object.defineProperty(globalThis, '__step_snapshot', previous);
        else delete globalThis.__step_snapshot;
    }
    assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis, '__step_snapshot'), previous);
    const out = outputs(run), digest = hashes(out);
    const before = states.find(s=>s.step===plan.before), after = states.at(-1);
    const potion = before?.inventory.find(o=>o.letter===plan.invlet);
    const target = before?.monsters.find(m=>m.species===(plan.tower?PMNAMES.PM_WIZARD_OF_YENDOR:PMNAMES.PM_KITTEN));
    const finalTarget = after?.monsters.find(m=>m.id===target?.id);
    const text = out.screens.slice(plan.actionEnd).map(s=>decodeScreen(s)
        .map(row=>row.map(renderCell).join('').trimEnd()).join('\n')).join('\n');
    check('producer','all input boundaries',()=>assert.equal(out.screens.length,part.moves.length+1));
    check('producer','ordered random calls',()=>assert.deepEqual(out.slices.flat(),out.calls));
    check('producer','actual selected potion and curse',()=>{
        assert.equal(potion?.type,ONAMES.POT_INVISIBILITY); assert.equal(potion.cursed,plan.cursed);
    });
    check('producer','potion consumed and invisibility gained',()=>{
        assert.ok(potion); assert.ok(!after.inventory.some(o=>o.id===potion.id)); assert.ok(after.hinvis>0);
    });
    check('producer','actual cursed aggravation message',()=>
        assert.equal(text.includes('For some reason, you feel your presence is known.'),plan.cursed));
    check('producer','healthy action and elapsed turn',()=>{
        assert.equal(before.mortality,0); assert.equal(after.mortality,0); assert.ok(after.turn>before.turn);
    });
    check('producer','live sleeping target before quaff',()=>assert.ok(target?.sleeping));
    if (plan.tower) {
        check('producer','actual top tower level',()=>{
            assert.deepEqual(before.level,[1,16]); assert.deepEqual(after.level,before.level);
            assert.deepEqual(before.wizardLevel,{dnum:1,dlevel:16});
        });
        check('producer','hero outside and Wizard inside rectangle',()=>{
            assert.ok(before.rectangle.nlx>0); assert.ok(!inside(before.xy,before.rectangle));
            assert.ok(inside(target.xy,before.rectangle));
        });
        check('behavior','cross-boundary Wizard stays asleep',()=>assert.ok(finalTarget?.sleeping));
    } else {
        check('producer','ordinary dungeon and peaceful kitten',()=>{
            assert.deepEqual(before.level,[0,1]); assert.ok(target?.peaceful);
        });
        check('behavior','same-side kitten wakes',()=>assert.ok(finalTarget&&!finalTarget.sleeping));
    }
    const plain = outputs(await runSegment({...part, storage:new InMemoryStorage()}));
    const delayed = await deferred(part);
    check('neutrality','passive observer',()=>assert.deepEqual(hashes(plain),digest));
    check('neutrality','pending input',()=>assert.deepEqual(hashes(delayed),digest));
    const result = {index,name:part.name,producer:checks.filter(c=>c.kind==='producer').every(c=>c.pass),
        hashes:digest,checks,before,after,states};
    save(`case-${index}.json`,result); results.push(result);
    nativeResults.push(compareSegment(index,native.segments[index],plain));
}
save('negative-hashes.json',results.filter(r=>input.negativeIndexes.includes(r.index)).map(r=>({index:r.index,hashes:r.hashes})));
const checks=results.flatMap(r=>r.checks);
save('summary.json',{cases:3,producers:results.filter(r=>r.producer).length,passed:checks.filter(c=>c.pass).length,
    total:checks.length,failures:results.flatMap(r=>r.checks.filter(c=>!c.pass).map(c=>({index:r.index,...c}))),
    nativeExecutions:0,runtimeChanges:0});
// Follow-up behavior failures remain visible diagnostics, not expected truths.
// END ORIGINAL ORDINARY BODY
save('native.json',{mode:'candidate',runtimeSHA256:graphBefore,exact:nativeResults.map(exact),results:nativeResults});
return {label:family.label,results:JSON.parse(JSON.stringify(results)),nativeResults};
}
const observed=[];
for(const family of families)observed.push(await runFamily(family));
assert.equal(runtimeSHA256(),graphBefore,'runtime fixed throughout replay');
const acceptance=[];
function requireCheck(name,fn){
    try{fn();acceptance.push({name,pass:true});}
    catch(e){acceptance.push({name,pass:false,error:e.message.slice(0,1800)});}
}
const savedJSON=n=>JSON.parse(saved.get(n));
for(const f of observed){
    const original=f.label==='original',summary=savedJSON(f.label+'/summary.json');
    requireCheck(f.label+': all35 original assertions executed',()=>assert.equal(summary.total,35));
    requireCheck(f.label+': all3 ordinary producers',()=>assert.equal(summary.producers,3));
    requireCheck(f.label+': all6 observer/deferred checks',()=>{
        const checks=f.results.flatMap(r=>r.checks).filter(c=>c.kind==='neutrality');
        assert.equal(checks.length,6);assert.ok(checks.every(c=>c.pass));
    });
    if(original)requireCheck('original: all35 required assertions',()=>assert.equal(summary.passed,35));
    for(const [i,r] of f.nativeResults.entries())
        requireCheck(`${f.label}: native case${i} full style/cursor/calls/slices/frames`,()=>assert.ok(exact(r)));
    for(const i of [1,2]){
        requireCheck(`${f.label}: complete ordinary negative${i}`,()=>
            assert.deepEqual(savedJSON(`${f.label}/case-${i}.json`),read(`${f.label}/source/case-${i}.json`)));
        requireCheck(`${f.label}: complete native negative${i}`,()=>
            assert.deepEqual(f.nativeResults[i],read(f.label+'/native-baseline.json').results[i]));
    }
    requireCheck(f.label+': all10 negative stream hashes',()=>
        assert.deepEqual(savedJSON(f.label+'/negative-hashes.json'),read(f.label+'/source/negative-hashes.json')));
}
const artifactDigests=Object.fromEntries([...saved].map(([n,v])=>[n,{sha256:sha(v),bytes:Buffer.byteLength(v)}]));
const report={passed:acceptance.filter(c=>c.pass).length,total:acceptance.length,checks:acceptance,
    families:observed.map(f=>({label:f.label,summary:savedJSON(f.label+'/summary.json'),
        behaviorRequired:f.label==='original',nativeExact:f.nativeResults.map(exact),nativeResults:f.nativeResults,
        negativeHashes:savedJSON(f.label+'/negative-hashes.json')})),
    addedWaitWorldTurns:observed[1].results.map((r,i)=>({case:i,
        turns:r.after.turn-observed[0].results[i].after.turn})),
    followupBehaviorDiagnosticOnly:true,originalAssertionsUnchanged:true,observerUnchanged:true,
    sourcePreflight:families.map(f=>f.preflight),currentRuntimeSHA256:graphBefore,
    artifactDigests,observedPlainDeferredRuns:18,nativeComparisonReplays:0,nativeExecutions:0,
    nativeUsesFreshPlainOutputs:true,negativeHashes:20,completeNegativeCasesPerFamily:[1,2],
    history:{originalSource:'34/35',originalNativeBaseline:'3/3',followupSource:'33/35',followupNativeBaseline:'2/3',
        failedImportGameplayRuns:0},
    scope:'Two exact recorded input families; no lasting-sleep or one-world-turn assumption.'};
const reportText=JSON.stringify(report,null,2)+'\n';
if(reportPath)writeFileSync(reportPath,reportText,{flag:'wx'});
process.stdout.write(reportText);
process.exitCode=acceptance.every(c=>c.pass)?0:1;
