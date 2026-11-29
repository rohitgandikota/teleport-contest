// C wizard.c intervene and allmain.c demigod countdown, three locked keyboard cases.
// Default is read-only. Native comparison reuses the observed output.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {setImmediate} from 'node:timers/promises';
import {branchAssertionErrors,recordingIntegrityErrors} from './gen-sessions/assertions.mjs';
import {decodeScreen as preflightDecode} from './gen-sessions/screen-decode.mjs';
import {decodeScreen,renderCell} from '../frozen/screen-decode.mjs';

assert.ok(process.argv.length<=3&&!process.argv[2]?.startsWith('--'),
    'usage: node tools/wizard-intervention-gate.mjs [new-report.json]');
const reportPath=process.argv[2];
assert.ok(!reportPath||!existsSync(reportPath),'report path must be new');
const root=new URL('../',import.meta.url);
const evidence=new URL('gen-sessions/evidence/wizard-intervention/',import.meta.url);
const bytes=n=>readFileSync(new URL(n,evidence));
const sha=b=>createHash('sha256').update(b).digest('hex');
const hash=v=>sha(JSON.stringify(v));
// This is the original JSON report roundtrip, kept in memory instead of files.
const saved=new Map();
const save=(n,v)=>{assert.ok(!saved.has(n),n);saved.set(n,JSON.stringify(v,null,2)+'\n');};
const read=n=>JSON.parse(saved.has(n)?saved.get(n):bytes(n));
assert.equal(sha(bytes('source-contract.json')),'9821462c20b0c2a535f612428c595b0bbbde4d0a8ffa36fb3d0a49532e16fd65');
const contract=read('source-contract.json');
const pin=(b,p,name)=>{assert.equal(sha(b),p.sha256,name);assert.equal(b.length,p.bytes,name);};
for(const [name,p] of Object.entries(contract.evidencePins))pin(bytes(name),p,name);
for(const [name,p] of Object.entries(contract.portableDependencyPins))
    pin(readFileSync(new URL(name,root)),p,name);
pin(readFileSync(new URL(contract.compareModule.path,root)),contract.compareModule,'native comparator');
for(const [label,p] of Object.entries(contract.historyPackets)){
    pin(bytes(`history/${label}/SEAL.json`),p.seal,label);
    pin(bytes(`history/${label}/MANIFEST.json`),p.manifest,label);
    const seal=read(`history/${label}/SEAL.json`);
    assert.equal(sha(bytes(`history/${label}/MANIFEST.json`)),seal.manifestSHA256,label);
    const manifest=read(`history/${label}/MANIFEST.json`);
    assert.equal(Object.keys(manifest.files??manifest).length,seal.members,label);
}
const provenance=read('provenance.json');
for(const [name,p] of Object.entries(provenance.copies))pin(bytes(name),p,name);
const originalRecipe=read('original-recipe.json'), lock=read('source/input-lock.json');
const metadataLock=read('metadata-derivation.json'), windows=read('window-predicates.json');
const plans=read('predictions.json');
const recipeBytes=readFileSync(new URL(contract.recipe.path,root));
pin(recipeBytes,contract.recipe,'primary recipe');
const recipe=JSON.parse(recipeBytes);
const {branches,requireBranchAssertions,branchAssertions,...unchanged}=recipe;
assert.deepEqual(unchanged,originalRecipe);
assert.deepEqual(metadataLock.onlyRootAdditions,['branches','requireBranchAssertions','branchAssertions']);
assert.deepEqual(metadataLock.segmentChanges,[]);
assert.equal(requireBranchAssertions,true);assert.equal(branches.length,3);
assert.deepEqual(branchAssertions.map(a=>[a.branch,a.segment]),branches.map((b,i)=>[b,i]));
assert.deepEqual(lock.fields,['name','seed','datetime','nethackrc','moves']);
assert.deepEqual(recipe.segments.map(s=>lock.fields.map(field=>({field,
    present:Object.hasOwn(s,field),value:s[field]}))),lock.tuples);
assert.deepEqual(recipe.segments.map(s=>({count:s.moves.length,sha256:sha(s.moves)})),lock.keys);
assert.deepEqual(recipe.segments.map(s=>lock.fields.map(field=>({field,
    present:Object.hasOwn(s,field),valueSHA256:hash(s[field])}))),metadataLock.fieldPins);
for(const [i,s] of recipe.segments.entries()){
    assert.deepEqual({segment:i,count:s.moves.length,sha256:sha(s.moves)},metadataLock.keys[i]);
    for(const phase of ['creation','removal','prayer'])
        assert.deepEqual(windows.cases[i].windows[phase],plans[i].phases[phase]);
}
assert.deepEqual(branchAssertionErrors(recipe),[]);
const rawBytes=readFileSync(new URL(contract.canonicalRaw.path,root));
pin(rawBytes,contract.canonicalRaw,'canonical C raw');
const native=JSON.parse(rawBytes);
const derivation=read('body-derivation.json');
const current=readFileSync(new URL(import.meta.url),'utf8');
const between=(text,a,b)=>text.slice(text.indexOf(a),text.indexOf(b,text.indexOf(a)));
for(const [name,start,end] of [['ordinary','// BEGIN ORIGINAL ORDINARY BODY\n','// END ORIGINAL ORDINARY BODY'],
    ['required','// BEGIN REQUIRED BODY\n','// END REQUIRED BODY']]){
    const d=derivation[name],original=bytes(d.source).toString();
    let body=between(original,d.start,d.end)+(name==='ordinary'?d.end:'');
    assert.equal(sha(body),d.originalSHA256,name);
    for(const [from,to] of d.changes){assert.equal(body.split(from).length,2,name);body=body.replace(from,to);}
    assert.equal(sha(body),d.portableSHA256,name);
    assert.equal(current.split(start)[1].split(end)[0],body+(name==='ordinary'?'\n':''),name);
}
for(const name of ['assertions','observer']){
    const d=derivation[name];
    assert.equal(sha(between(current,d.start,d.end)),d.sha256,name);
}
assert.equal(sha(current.split('// BEGIN ORIGINAL C PREFLIGHT\n')[1].split('// END ORIGINAL C PREFLIGHT')[0]),
    derivation.nativePreflight.sha256);
assert.equal(sha(readFileSync(new URL(contract.compareModule.path,root))),derivation.comparison.sha256);
const historySource=read('source/checks.json');
assert.deepEqual([historySource.passed,historySource.total,historySource.negativeHashes],[56,64,10]);
assert.deepEqual([read('candidate319/checks.json').passed,read('candidate319/checks.json').total],[19,23]);
assert.deepEqual(read('candidate319/checks.json').nativeExact,[false,false,true]);
assert.deepEqual([read('composition324/checks.json').passed,read('composition324/checks.json').total],[23,23]);
assert.deepEqual([read('composition324/original64-diagnostic.json').passed,
    read('composition324/original64-diagnostic.json').total],[59,64]);
const recording=read('parent-recording.json');
assert.equal(recording.rawSha256,contract.canonicalRaw.sha256);
assert.equal(recording.primaryRecipeSHA256,contract.recipe.sha256);
assert.equal(recording.cExecutedOnce,true);assert.equal(recording.exit,0);
assert.equal(read('parent-preflight.json').exit,0);

let nativeWindows;
{
const raw=native, primary=recipe, decodeScreen=preflightDecode;
const helper={recordingIntegrityErrors,branchAssertionErrors};
// BEGIN ORIGINAL C PREFLIGHT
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
// END ORIGINAL C PREFLIGHT
nativeWindows=summaries;
}
for(const s of native.segments)assert.equal(s.steps.length,s.moves.length+1);
assert.equal(native.segments.reduce((n,s)=>n+s.moves.length,0),8908);
assert.equal(native.segments.reduce((n,s)=>n+s.steps.length,0),8911);
assert.equal(native.segments.reduce((n,s)=>n+s.steps.reduce((n,t)=>n+t.rng.length,0),0),264604);
assert.equal(native.segments.reduce((n,s)=>n+s.steps.reduce((n,t)=>n+(t.animation_frames||[]).length,0),0),761);
const ownerHashes=()=>Object.fromEntries(contract.currentOwnerPaths.map(path=>[path,sha(readFileSync(new URL(path,root)))]));
const beforeOwners=ownerHashes();
const sourcePreflight={rawSHA256:contract.canonicalRaw.sha256,rawBytes:rawBytes.length,
    recipeSHA256:contract.recipe.sha256,source:'c',version:5,keys:8908,boundaries:8911,
    calls:264604,frames:761,primaryWindows:3,nativeWindows,
    fiveFieldPresencesAndKeys:true,integrity:true,rootMetadata:true,
    immutableEvidence:Object.keys(contract.evidencePins).length,
    original64BodyUnchanged:true,passiveObserverUnchanged:true,supplementalReadOnlyBoundaries:24,
    beforeGameplayImports:true,currentOwnerHashes:beforeOwners};
const {compareSegment}=await import('./wizard-intervention-compare.mjs');
const nativeComparisons=[],nativeFirstDifferences=[];
function compareObserved(index,j){
    const part=native.segments[index],r=compareSegment(index,part,j);
    nativeComparisons.push(r);
    const slice=r.slices.differences[0];
    if(slice){
        const step=slice.step,offset=slice.first.index;
        const top=s=>decodeScreen(s).slice(0,3).map(row=>row.map(renderCell).join('').trimEnd());
        nativeFirstDifferences.push({index,step,offset,
            cCalls:part.steps[step].rng.slice(Math.max(0,offset-6),offset+18),
            jsCalls:(j.slices[step]||[]).slice(Math.max(0,offset-6),offset+18),
            cTop:top(part.steps[step].screen),jsTop:top(j.screens[step]),
            firstScreen:r.screenDifferences[0]??null,firstCursor:r.cursors.firstDifference});
    }
}

// Gameplay imports follow complete source, input, root metadata and C validation.
const {runSegment,NethackGame} = await import('../js/jsmain.js');
const {InMemoryStorage} = await import('../js/storage.js');
const {GameDisplay} = await import('../js/game_display.js');
const {moveloop_core} = await import('../js/allmain.js');
const state = await import('../js/gstate.js');
const {ONAMES} = await import('../js/objects_data.js');
const {PMNAMES,MFLAGS} = await import('../js/monst_data.js');
const {Upolyd,MON_DETACH,UNENCUMBERED,NORMAL_SPEED,W_ARMH} = await import('../js/const.js');
const {Fast,Very_fast} = await import('../js/attrib.js');
const {Antimagic,Reflecting,Regeneration,Slow_digestion} = await import('../js/youprop.js');
{
// BEGIN ORIGINAL ORDINARY BODY
const outputs = run=>({screens:run.getScreens(),cursors:run.getCursors(),calls:run.getRngLog(),
    slices:run.getRngSlices(),frames:run.getAnimationFramesByStep()});
const hashes = out=>Object.fromEntries(Object.entries(out).map(([k,v])=>[k,hash(v)]));
const object = o=>o ? {id:o.o_id,type:o.otyp,letter:o.invlet,quantity:o.quan,
    spe:o.spe,blessed:!!o.blessed,cursed:!!o.cursed,worn:o.owornmask||0,artifact:o.oartifact||0} : null;
const monster = m=>m ? {id:m.m_id,species:m.mnum,iswiz:!!m.iswiz,hp:m.mhp,
    state:m.mstate||0,xy:[m.mx,m.my]} : null;
const shortError = e=>String(e.stack||e).split('\n').slice(0,7).join('\n');

// Same real deferred input path as the maintained half-damage helper, with
// explicit evidence that EOF is a pending read before releasing the harness.
async function deferred(part) {
    const display = new GameDisplay(null);
    const run = new NethackGame({...part,storage:new InMemoryStorage()});
    run._pendingDisplay = display;
    state.game.nhDisplay = display;
    const keys = Array.from(part.moves,ch=>ch.charCodeAt(0));
    let consumed=0, stop, atEnd;
    const exhausted = new Promise(resolve=>{atEnd=resolve;});
    const end = new Error('deferred input complete');
    display.onEmptyQueue = async()=>{
        await setImmediate();
        if (consumed<keys.length) return keys[consumed++];
        return new Promise((_resolve,reject)=>{
            stop=()=>reject(end);
            atEnd('pending-input');
        });
    };
    const operation=(async()=>{
        try {
            await run.start();
            while(!state.game.program_state?.gameover) await moveloop_core();
        } catch(e) {if(e!==end) throw e;}
    })();
    try {
        const outcome=await Promise.race([exhausted,operation.then(()=>'game-exit')]);
        return {out:structuredClone(outputs(run)),eof:{outcome,consumed,expected:keys.length,
            gameover:!!state.game.program_state?.gameover,pending:typeof stop==='function'}};
    } finally {
        if(stop) stop();
        await operation;
    }
}

const rows=[];
const supplemental=[];
const supplementalSteps=read('supplemental-observation-lock.json').cases.map(c=>new Set(c.steps));
for(const [index,part] of recipe.segments.entries()) {
    const plan=plans[index], checks=[], states=[], checkpoints={};
    const markerSteps=new Set(Object.values(plan.phases).flatMap(p=>[p.start,p.end]));
    const previous=Object.getOwnPropertyDescriptor(globalThis,'__step_snapshot');
    let run,error,trackedWizard, priorKey;
    const events=[];
    const check=(kind,name,fn)=>{
        try {fn();checks.push({kind,name,pass:true});}
        catch(e){checks.push({kind,name,pass:false,error:e.message.slice(0,1400)});}
    };
    try {
        globalThis.__step_snapshot={step:'*',cb(g,step){
            if(!g.u||!g.level) return;
            const roster=(g.level.monsters||[]).map(monster);
            if(!trackedWizard) trackedWizard=(g.level.monsters||[]).find(m=>m.iswiz&&m.mhp>0);
            const top=(g.nhDisplay?.grid||[]).slice(0,3).map(r=>r.map(c=>c.ch).join('').trimEnd());
            const s={step,turn:g.moves,hp:g.u.uhp,hpmax:g.u.uhpmax,level:g.u.ulevel,
                mortality:g.u.umortality||0,gameover:!!g.program_state?.gameover,
                role:g.urole?.name?.m,race:g.urace?.noun,female:!!g.flags?.female,
                form:g.u.umonnum,polymorphed:!!Upolyd(g.u),movement:g.youmonst?.data?.mmove,
                ac:g.u.uac,hunger:g.u.uhunger,xy:[g.u.ux,g.u.uy],uz:{...g.u.uz},
                demigod:!!g.u.uevent?.udemigod,countPresent:Object.hasOwn(g.u,'udg_cnt'),count:g.u.udg_cnt??0,
                wizardCount:g.context?.no_of_wizards??0,wizardDeaths:g.mvitals?.[PMNAMES.PM_WIZARD_OF_YENDOR]?.died??0,
                protected:!!g.u.uinvulnerable,timedInvulnerable:g.u.intrinsic?.HInvulnerable||0,
                multi:g.multi??0,afterMove:g.afternmv?.name??null,
                fast:!!Fast(),veryFast:!!Very_fast(),capacity:g.mvl_wtcap??0,
                antimagic:!!Antimagic(),reflection:!!Reflecting(),regeneration:!!Regeneration(),slowDigestion:!!Slow_digestion(),
                debugMongen:!!g.iflags?.debug_mongen,debugHunger:!!g.iflags?.debug_hunger,safeWait:!!g.flags?.safe_wait,
                liveWizardIds:roster.filter(m=>m.iswiz&&m.hp>0).map(m=>m.id),
                trackedWizard:monster(trackedWizard),liveCount:roster.filter(m=>m.hp>0).length,
                pending:{more:top.some(t=>t.includes('--More--')),surface:top,
                    nextKey:step<part.moves.length?part.moves.charCodeAt(step):null,
                    toplin:g._toplin??null,queue:g.nhDisplay?.inputQueueLength??null}};
            if (supplementalSteps[index].has(step)) {
                const inventory = o=>({id:o.o_id,type:o.otyp,worn:o.owornmask||0,
                    description:g.obj_descr?.[g.objects?.[o.otyp]?.oc_descr_idx]?.oc_descr??null});
                const detail = m=>m?{id:m.m_id,species:m.mnum,hp:m.mhp,state:m.mstate||0,
                    xy:[m.mx,m.my],peaceful:m.mpeaceful,peacefulType:typeof m.mpeaceful,
                    cansee:m.mcansee,blinded:m.mblinded,flags1:m.data?.mflags1,
                    inventory:(m.minvent||[]).map(inventory)}:null;
                const pos=g.bhitpos;
                supplemental.push({index,step,turn:g.moves,
                    masks:{noEyes:MFLAGS.M1_NOEYES,helmet:W_ARMH},
                    thrown:g.thrownobj?inventory(g.thrownobj):null,
                    hitPosition:pos?{x:pos.x,y:pos.y}:null,
                    gridTarget:pos?detail(g.level.monAt?.get(`${pos.x},${pos.y}`)):null,
                    roster:(g.level.monsters||[]).map(detail)});
            }
            states.push(s);
            if(markerSteps.has(step)||step===part.moves.length)
                checkpoints[step]={...s,inventory:(g.invent||[]).map(object),roster};
            const key=JSON.stringify([s.demigod,s.wizardCount,s.protected,s.mortality,s.gameover]);
            if(key!==priorKey) {
                events.push({step,turn:s.turn,demigod:s.demigod,count:s.count,wizardCount:s.wizardCount,
                    protected:s.protected,mortality:s.mortality,gameover:s.gameover,trackedWizard:s.trackedWizard});
                priorKey=key;
            }
        }};
        run=await runSegment({...part,storage:new InMemoryStorage()});
    } catch(e){error=shortError(e);}
    finally {
        if(previous) Object.defineProperty(globalThis,'__step_snapshot',previous);
        else delete globalThis.__step_snapshot;
    }
    assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis,'__step_snapshot'),previous);
    const out=run?structuredClone(outputs(run)):null;
    const at=step=>states.find(s=>s.step===step);
    const end=name=>checkpoints[plan.phases[name].end];
    const cleanup=end('cleanup'),gear=end('boots'),before=end('removalWish'),created=end('creation');
    const removed=end('removal'),prayed=end('prayer'),last=states.at(-1);
    const waits=plan.waits.map(w=>({before:at(w.start),after:at(w.end)}));
    const textAt=step=>out?.screens[step] ? decodeScreen(out.screens[step])
        .map(row=>row.map(renderCell).join('').trimEnd()).join('\n') : '';
    const textBetween=(a,b)=>out?.screens.slice(a,b+1).map((_,i)=>textAt(a+i)).join('\n')||'';
    const live=states.filter(s=>s.step>=plan.phases.level.end);
    const waitStates=states.filter(s=>s.step>=plan.waits[0].start);

    check('producer','all ordinary keys and output boundaries complete',()=>{
        assert.equal(error,undefined);assert.equal(last?.step,part.moves.length);
        assert.equal(out?.screens.length,part.moves.length+1);assert.deepEqual(out.slices.flat(),out.calls);
    });
    check('producer','actual level30 normal human Wizard has normal movement',()=>{
        assert.equal(gear?.level,30);assert.equal(gear.role,'Wizard');assert.equal(gear.race,'human');assert.equal(gear.female,false);assert.equal(gear.polymorphed,false);assert.equal(gear.movement,NORMAL_SPEED);
        assert.equal(gear.fast,false);assert.equal(gear.veryFast,false);
    });
    check('producer','first real genocide-star cleanup leaves no live monsters',()=>{
        assert.equal(cleanup?.liveCount,0);assert.equal(cleanup.demigod,false);
        assert.ok(textBetween(plan.phases.cleanup.start,plan.phases.cleanup.end).includes('Eliminated '));
    });
    check('producer','all eight ordinary wished items are really worn with intended enchantments',()=>{
        assert.equal(gear?.inventory.length,8);
        for(const expected of plan.gear){
            const o=gear.inventory.find(o=>o.type===ONAMES[expected.constant]);
            assert.ok(o,expected.constant);assert.equal(o.letter,expected.letter);assert.ok(o.worn);
            assert.equal(o.quantity,1);assert.equal(o.artifact,0);assert.equal(o.blessed,true);assert.equal(o.cursed,false);
            if(expected.spe!==null)assert.equal(o.spe,expected.spe);
        }
    });
    check('producer','real armor and rings supply survival properties without speed or burden',()=>{
        assert.ok(gear?.ac<=-20);assert.ok(gear.antimagic&&gear.reflection&&gear.regeneration&&gear.slowDigestion);
        assert.equal(gear.capacity,UNENCUMBERED);assert.ok(gear.hunger>700);
    });
    check('producer','generation hunger and wait mechanics are not suppressed',()=>{
        assert.ok(live.length);assert.ok(live.every(s=>!s.debugMongen&&!s.debugHunger&&!s.safeWait));
        assert.ok(live.every(s=>s.timedInvulnerable===0));
    });
    check('producer','all phases stay on the ordinary starting dungeon level',()=>{
        assert.ok(live.every(s=>s.uz.dnum===0&&s.uz.dlevel===1));
    });
    check('producer','second actual blessed scroll is j before creation',()=>{
        const scroll=before?.inventory.find(o=>o.type===ONAMES.SCR_GENOCIDE);
        assert.equal(scroll?.letter,'j');assert.equal(scroll.blessed,true);
        assert.equal(before.demigod,false);assert.equal(before.wizardCount,0);assert.deepEqual(before.liveWizardIds,[]);
    });
    check('producer',plan.createsWizard?'force creates an actual live Wizard with count1':'negative creates no Wizard',()=>{
        if(plan.createsWizard){
            assert.equal(created?.liveWizardIds.length,1);assert.equal(created.wizardCount,1);
            assert.equal(created.trackedWizard.species,PMNAMES.PM_WIZARD_OF_YENDOR);assert.ok(created.trackedWizard.iswiz);
            assert.equal(created.demigod,false);
            assert.ok(textBetween(plan.phases.creation.start,plan.phases.creation.end).includes('The Wizard of Yendor appears'));
        }else{assert.deepEqual(created?.liveWizardIds,[]);assert.equal(created.wizardCount,0);}
    });
    check('producer',plan.createsWizard?'actual star removal produces demigod clock':'negative star removal preserves non-demigod state',()=>{
        assert.deepEqual(removed?.liveWizardIds,[]);assert.equal(removed.wizardCount,0);
        assert.equal(removed.demigod,plan.createsWizard);
        assert.ok(textBetween(plan.phases.removal.start,plan.phases.removal.end).includes('Eliminated '));
        if(plan.createsWizard){assert.ok(removed.count>=49&&removed.count<=299);assert.equal(removed.countPresent,true);}
        else assert.equal(removed.count,0);
    });
    check('producer','Wizard leaves through removal without a combat death counter increment',()=>{
        assert.equal(removed?.wizardDeaths,created?.wizardDeaths);
        if(plan.createsWizard){assert.equal(removed.trackedWizard.id,created.trackedWizard.id);
            assert.equal(removed.trackedWizard.hp,0);assert.ok(removed.trackedWizard.state&MON_DETACH);}
    });
    check('producer','setup phases finish with no pending More or incomplete question',()=>{
        for(const s of [cleanup,gear,before,created,removed,prayed]){
            assert.ok(s);assert.equal(s.pending.more,false);assert.ok(!s.pending.surface[0].includes('?'));
            assert.equal(s.multi,0);
        }
    });
    check('producer','hero survives the complete family without life saving or a death prompt',()=>{
        assert.ok(live.every(s=>s.hp>0&&!s.mortality&&!s.gameover));
    });
    check('producer','exactly350 fixed wait actions each advance one real turn',()=>{
        assert.equal(waits.length,350);
        for(const [i,w] of waits.entries()){
            assert.ok(w.before&&w.after,`wait ${i} missing`);
            assert.equal(w.after.turn-w.before.turn,1,`wait ${i}`);
            assert.equal(w.before.pending.more,false);assert.equal(w.after.pending.more,false);
        }
        assert.equal(waits.at(-1).after.turn-waits[0].before.turn,350);
    });
    check('producer','waiting retains normal speed full protection and adequate nutrition',()=>{
        assert.ok(waitStates.length);assert.ok(waitStates.every(s=>!s.polymorphed&&!s.fast&&!s.veryFast
            &&s.capacity===UNENCUMBERED&&s.antimagic&&s.reflection&&s.regeneration&&s.slowDigestion&&s.hunger>300));
    });
    if(plan.protectedPrayer){
        check('producer','real forced protected prayer completes in three real turns',()=>{
            const text=textBetween(plan.phases.prayer.start,plan.phases.prayer.end);
            assert.ok(text.includes('Force the gods to be pleased?'));
            assert.ok(text.includes('You are surrounded by a shimmering light.'));
            assert.ok(text.includes('You finish your prayer.'));
            assert.equal(prayed.turn-removed.turn,3);assert.equal(prayed.protected,false);
        });
        check('source','protected prayer window freezes the existing demigod clock',()=>{
            assert.ok(removed?.demigod&&prayed?.demigod);assert.equal(prayed.count,removed.count);
        });
    }
    if(plan.createsWizard){
        check('source','first unprotected actual wait decrements the counter',()=>{
            assert.ok(waits[0].before.count>1);assert.equal(waits[0].after.count,waits[0].before.count-1);
        });
        check('source','every unprotected wait follows the C decrement-or-reset rule',()=>{
            for(const [i,w]of waits.entries()){
                assert.ok(w.before&&w.after,`wait ${i}`);assert.equal(w.before.protected,false);assert.equal(w.after.protected,false);
                if(w.before.count>1)assert.equal(w.after.count,w.before.count-1,`wait ${i}`);
                else assert.ok(w.after.count>=50&&w.after.count<=249,`wait ${i} reset`);
            }
        });
        check('source','finite wait crosses the initial bound and reaches a natural intervention reset',()=>{
            assert.ok(waits.some(w=>w.before&&w.after&&w.after.count>w.before.count
                &&w.after.count>=50&&w.after.count<=249));
        });
    }else{
        check('source','non-demigod negative never acquires Wizard harassment state',()=>assert.ok(live.every(s=>!s.demigod&&s.wizardCount===0)));
        check('source','non-demigod negative counter stays absent or zero through350turns',()=>assert.ok(waitStates.every(s=>s.count===0)));
    }
    let plain,delayed,plainError,deferredError;
    try{plain=structuredClone(outputs(await runSegment({...part,storage:new InMemoryStorage()})));}catch(e){plainError=shortError(e);}
    try{delayed=await deferred(part);}catch(e){deferredError=shortError(e);}
    check('neutrality','passive observation preserves complete five-stream values',()=>{
        assert.equal(plainError,undefined);assert.ok(out&&plain&&isDeepStrictEqual(out,plain));
    });
    check('neutrality','deferred input preserves complete five-stream values',()=>{
        assert.equal(deferredError,undefined);assert.ok(out&&delayed&&isDeepStrictEqual(out,delayed.out));
    });
    check('neutrality','deferred EOF remains a pending read after every locked key',()=>{
        assert.equal(delayed?.eof.outcome,'pending-input');assert.equal(delayed.eof.consumed,part.moves.length);
        assert.equal(delayed.eof.pending,true);assert.equal(delayed.eof.gameover,false);
    });
    const deltaCounts={};
    const samples=waits.map((w,i)=>({wait:i,step:w.after?.step,turn:w.after?.turn,
        before:w.before?.count,after:w.after?.count,delta:w.before&&w.after?w.after.turn-w.before.turn:null}));
    for(const s of samples)deltaCounts[s.delta]=(deltaCounts[s.delta]||0)+1;
    const prefixStep=plan.phases.prayer.end;
    const prefix=out?{screens:out.screens.slice(0,prefixStep+1),cursors:out.cursors.slice(0,prefixStep+1),
        slices:out.slices.slice(0,prefixStep+1),frames:out.frames.slice(0,prefixStep+1),
        calls:out.slices.slice(0,prefixStep+1).flat()}:null;
    const messages=[];let oldTop;
    (out?.screens||[]).forEach((screen,step)=>{
        const top=decodeScreen(screen).slice(0,3).map(row=>row.map(renderCell).join('').trimEnd()).join('\n').trimEnd();
        if(top!==oldTop&&/Wizard of Yendor|Eliminated |Force the gods|shimmering light|finish your prayer|vaguely nervous|glow surrounding|voice booms|using the touch of death|You die|life sav/.test(top))
            messages.push({step,top});
        oldTop=top;
    });
    const selected=Object.fromEntries(['cleanup','boots','removalWish','creation','removal','prayer'].map(n=>[n,end(n)]));
    save(`reports/clock-${index}.json`, {index, snapshots:read('counter-contracts.json').cases[index].boundaries.map(step=>at(step))});
    rows.push({index,name:part.name,negative:plan.negative,checks,error,plainError,deferredError,
        producer:checks.filter(c=>c.kind==='producer').every(c=>c.pass),
        source:checks.filter(c=>c.kind==='source').every(c=>c.pass),
        checkpoints:selected,final:checkpoints[part.moves.length],events,messages,
        waitSummary:{requested:350,complete:waits.filter(w=>w.before&&w.after).length,turnDeltaCounts:deltaCounts,
            elapsed:waits[0].before&&waits.at(-1).after?waits.at(-1).after.turn-waits[0].before.turn:null,
            first:samples.slice(0,3),last:samples.slice(-3),badTurnIndexes:samples.filter(s=>s.delta!==1).map(s=>s.wait),
            resets:samples.filter(s=>s.after>s.before).slice(0,10),
            minHP:waitStates.length?Math.min(...waitStates.map(s=>s.hp)):null,
            minHunger:waitStates.length?Math.min(...waitStates.map(s=>s.hunger)):null},
        actualMortality:live.length?Math.max(...live.map(s=>s.mortality)):null,
        firstDeath:live.find(s=>s.mortality||s.gameover||s.hp<=0)||null,
        protectedSnapshots:states.filter(s=>s.protected).map(s=>({step:s.step,turn:s.turn,count:s.count,multi:s.multi})).slice(0,12),
        observedStates:states.length,statesSHA256:hash(states),hashes:out?hashes(out):null,
        plainHashes:plain?hashes(plain):null,deferredHashes:delayed?hashes(delayed.out):null,deferredEOF:delayed?.eof??null,
        protectedPrefixHashes:plan.protectedPrayer&&prefix?hashes(prefix):null,
        boundaries:out?.screens.length,calls:out?.calls.length,frames:out?.frames.flat().length,
        nativeParityClaimed:false});
    compareObserved(index,out);
}
save('reports/supplemental-observations.json',supplemental);
save('reports/candidate-observation.json',rows);
save('reports/candidate-negative-hashes.json',lock.negativeControls.map(n=>({...n,hashes:n.scope==='whole'?rows[n.index].hashes:rows[n.index].protectedPrefixHashes})));
const all=rows.flatMap(r=>r.checks);
const count=kind=>({passed:all.filter(c=>c.kind===kind&&c.pass).length,total:all.filter(c=>c.kind===kind).length});
const report={cases:rows.length,producers:rows.filter(r=>r.producer).length,producerChecks:count('producer'),
    sourceChecks:count('source'),neutrality:count('neutrality'),passed:all.filter(c=>c.pass).length,total:all.length,
    negativeControls:lock.negativeControls,negativeHashes:10,nativeRuns:0,runtimeEdits:0,
    failures:rows.map(r=>({index:r.index,failed:r.checks.filter(c=>!c.pass).map(c=>({kind:c.kind,name:c.name,error:c.error}))}))};
save('reports/original64-diagnostic.json',report);
// The original failures remain diagnostics; the separate23 decide exit status.
// END ORIGINAL ORDINARY BODY
}
const diagnostic=read('reports/original64-diagnostic.json');
const diagnosticExitCode=diagnostic.passed===diagnostic.total?0:1;
const rows=read('reports/candidate-observation.json');
const original=read('source/baseline-observation.json');
const contracts=read('counter-contracts.json');
// BEGIN REQUIRED BODY
const exact=r=>r.fullStyleExact&&r.frozenScreenCursorExact&&r.fullRngExact&&r.animationExact;
const results=[],firstDifferences=[],checks=[];
const check=(name,fn)=>{
    try {fn();checks.push({name,pass:true});}
    catch(e) {checks.push({name,pass:false,error:e.message.slice(0,1800)});}
};
for (const [index,part] of native.segments.entries()) {
    const r=nativeComparisons[index];
    results.push(r);
    check(`case${index}: native full style/cursor/RNG/slices/frames`,()=>assert.ok(exact(r)));
    check(`case${index}: native comparison reuses passive observation streams`,()=>
        assert.deepEqual(r.rawHashes.js,rows[index].hashes));
    firstDifferences.push(...nativeFirstDifferences.filter(d=>d.index===index));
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
// END REQUIRED BODY
assert.deepEqual(ownerHashes(),beforeOwners,'owners fixed throughout replay');
const supplemental=read('reports/supplemental-observations.json');
assert.deepEqual(supplemental.map(s=>[s.index,s.step]),read('supplemental-observation-lock.json')
    .cases.flatMap(c=>c.steps.map(step=>[c.index,step])));
const reportDigests=Object.fromEntries([...saved].map(([name,value])=>[name.slice('reports/'.length),
    {sha256:sha(value),bytes:Buffer.byteLength(value)}]));
const report={passed:checks.filter(c=>c.pass).length,total:checks.length,checks,
    nativeExact:results.map(exact),nativeResults:results.map(compact),
    original64Diagnostic:diagnostic,original64Acceptance:false,
    observedPlainDeferredRuns:9,nativeComparisonJSRuns:0,nativeExecutions:0,
    observedOutputsReused:true,neutrality:diagnostic.neutrality,
    supplemental:{boundaries:supplemental.length,sha256:reportDigests['supplemental-observations.json'].sha256,
        attribution:'Raw peacefulness and target fields only; exact C object ids and first target order are not recorded.'},
    negativeHashes:read('reports/candidate-negative-hashes.json'),
    completeNegativeRows:{ordinary:rows[2],native:results[2]},
    reportDigests,sourcePreflight,
    history:{originalProducer:'56/64',candidate319:{required:'19/23',native:'1/3'},
        candidate323:{required:'23/23',native:'3/3',diagnostic:'59/64'},composition324:{required:'23/23',native:'3/3',diagnostic:'59/64'}},
    scope:'Current installed runtime; no survival, Tower, Astral, nervous or aggravation branch closure claimed.'};
const reportText=JSON.stringify(report,null,2)+'\n';
if(reportPath)writeFileSync(reportPath,reportText,{flag:'wx'});
process.stdout.write(reportText);
process.exitCode=checks.every(c=>c.pass)?0:1;
