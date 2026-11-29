import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

const root = new URL('./', import.meta.url);
const read = name => JSON.parse(readFileSync(new URL(name, root)));
const sha = value => createHash('sha256').update(value).digest('hex');
const save = (name, value) => writeFileSync(new URL(name, root), JSON.stringify(value, null, 2)+'\n', {flag:'wx'});
const lock = read('input-lock.json');
for (const [name, digest] of Object.entries(lock.files))
    assert.equal(sha(readFileSync(new URL(name, root))), digest, name);
const runtime = read('runtime.json');
function verifyPins() {
    assert.equal(Object.keys(runtime).length, 280);
    for (const [name,digest] of Object.entries({...runtime,...read('source-pins.json').files}))
        assert.equal(sha(readFileSync(new URL(name, root))), digest, name);
}
verifyPins();
const recipe = read('recipe.json'), predictions = read('predictions.json');
const tuples = recipe.segments.map(s => lock.fields.map(field =>
    ({field,present:Object.hasOwn(s,field),...(Object.hasOwn(s,field)?{value:s[field]}:{})})));
assert.deepEqual(tuples,lock.tuples);
assert.equal(sha(JSON.stringify(tuples)),lock.tuplesSHA256);
assert.equal(sha(JSON.stringify(recipe.segments.map(s=>[null,...s.moves]))),lock.allKeysSHA256);
const provenance=read('producer-provenance.json');
// BEGIN MONGEN input preservation
const priorRecipe=read('evidence/prior-family/recipe.json');
const menuProposal=read('evidence/mongen-proposal/proposal.json');
assert.equal(menuProposal.literalInsertion,'mO:debug_mongen\r\r    \x1b\x1b');
assert.equal(menuProposal.insertionKeys,23);
for(const [i,s] of recipe.segments.entries()){
    const expected=structuredClone(priorRecipe.segments[i]);
    if(i<2)expected.moves=expected.moves.slice(0,99)+menuProposal.literalInsertion+expected.moves.slice(99);
    assert.deepEqual(s,expected);
}
assert.equal(sha(JSON.stringify(tuples)),menuProposal.proposedTuplesSHA256);
assert.equal(sha(JSON.stringify(recipe.segments.map(s=>[null,...s.moves]))),menuProposal.proposedAllKeysSHA256);
// END MONGEN input preservation
const oldRecipe=read('evidence/human-producer-recipe.json');
const oldRaw=read('evidence/human-producer-native.session.json');
assert.equal(oldRaw.version,5);assert.equal(oldRaw.source,'c');
const old=oldRecipe.segments[6], recorded=oldRaw.segments[6];
for(const f of lock.fields){assert.equal(Object.hasOwn(old,f),Object.hasOwn(recorded,f));assert.deepEqual(old[f],recorded[f]);}
assert.deepEqual(recorded.steps.map(s=>s.key),[null,...old.moves]);
assert.equal(sha(old.moves.slice(0,99)),provenance.prefixSHA256);
for(const s of recipe.segments.slice(0,4)){
    assert.equal(s.moves.slice(0,99),old.moves.slice(0,99));
    for(const f of ['seed','datetime','nethackrc'])assert.equal(s[f],old[f]);
}
const {branchAssertionErrors,recordingIntegrityErrors}=await import('./tools/assertions.mjs');
assert.deepEqual(branchAssertionErrors(oldRecipe,oldRaw),[]);
assert.deepEqual(recordingIntegrityErrors(oldRaw),[]);
save('review/provenance-preflight.json',{status:'pass',existingRawSHA256:provenance.originalRawSHA256,
    existingCVersion:5,existingCSource:'c',existingPrimaryBranches:oldRecipe.branchAssertions.length,
    selectedOriginalSegment:6,selectedFiveFieldsAndPresence:true,selectedEveryKey:true,
    exact99KeyPrefix:true,newNativeEvidence:false,beforeGameImports:true});

// All source, original-C provenance and new input checks precede game imports.
const {runSegment}=await import('./js/jsmain.js');
const {InMemoryStorage}=await import('./js/storage.js');
const {Upolyd,FIRE_TRAP,ROOM,W_ARMS,TOPLINE_SPECIAL_PROMPT}=await import('./js/const.js');
const {Fire_resistance,Drain_resistance,Fumbling,Underwater,Flying,Levitation}=await import('./js/youprop.js');
const {can_reach_floor}=await import('./js/pickup.js');
const {ONAMES}=await import('./js/objects_data.js');
const {PMNAMES}=await import('./js/monst_data.js');
const {outputs,hashes,deferred}=await import('./tools/half-damage-reader-observe.mjs');
const {decodeScreen,renderCell}=await import('./frozen/screen-decode.mjs');
const item=o=>o?{id:o.o_id,type:o.otyp,letter:o.invlet,quantity:o.quan,
    cursed:!!o.cursed,blessed:!!o.blessed,worn:o.owornmask||0,proof:!!o.oerodeproof}:null;
const rows=[];
// BEGIN MONGEN comparison collection
const controlComparisons=[];
// END MONGEN comparison collection
for(const [index,part] of recipe.segments.entries()){
    const p=predictions[index], states=new Map(), checks=[], events=[];
    const wanted=new Set([part.moves.length]);
    function collectSteps(value){
        if(!value||typeof value!=='object')return;
        for(const [key,v] of Object.entries(value)){
            if(['start','end','prompt','select','cleanup','levelReady'].includes(key)&&typeof v==='number')wanted.add(v);
            else if(typeof v==='object')collectSteps(v);
        }
    }
    collectSteps(p);
    // BEGIN MONGEN checkpoint collection
    if(p.mongen)for(const step of Object.values(p.mongen))wanted.add(step);
    // END MONGEN checkpoint collection
    const check=(kind,name,body)=>{
        try{body();checks.push({kind,name,pass:true});return true;}
        catch(e){checks.push({kind,name,pass:false,error:e.message});return false;}
    };
    const previous=Object.getOwnPropertyDescriptor(globalThis,'__step_snapshot');
    let out=null,error=null;
    try{
        globalThis.__step_snapshot={step:'*',cb(g,step){
            if(!wanted.has(step)||!g.u||!g.level?.at)return;
            const u=g.u,cell=g.level.at(u.ux,u.uy),t=g.level.traps.find(t=>t.tx===u.ux&&t.ty===u.uy);
            states.set(step,{step,turn:g.moves,hp:u.uhp,max:u.uhpmax,level:u.ulevel,peak:u.uhppeak,
                hpLossForNextLevel:u.uhpinc?.[u.ulevel-1]??null,
                mh:u.mh,mhmax:u.mhmax,form:u.umonnum,polymorphed:!!Upolyd(u),
                mortality:u.umortality||0,gameover:!!g.program_state?.gameover,
                drain:!!Drain_resistance(),fire:!!Fire_resistance(),fumbling:!!Fumbling(),
                underwater:!!Underwater(),flying:!!Flying(),levitating:!!Levitation(),
                canReachFloor:!!can_reach_floor(false),utrap:u.utrap||0,
                xy:[u.ux,u.uy],terrain:cell?.typ??null,
                trap:t?{type:t.ttyp,seen:!!t.tseen}:null,
                floor:g.level.objectsAt(u.ux,u.uy).map(item),
                living:g.level.monsters.filter(m=>m.mhp>0).length,
                nearby:g.level.monsters.filter(m=>m.mhp>0&&Math.max(Math.abs(m.mx-u.ux),Math.abs(m.my-u.uy))<=1).length,
                lycanthrope:u.ulycn??-1,weapon:item(u.uwep),armor:item(u.uarm),gloves:item(u.uarmg),shield:item(u.uarms),
                inventory:(g.invent||[]).map(item),
                // BEGIN MONGEN passive flags
                ...(p.mongen?{wizard:!!g.wizard,fuzzer:!!g.iflags?.debug_fuzzer,
                    mongenRaw:g.iflags?.debug_mongen??null,mongenEnabled:!!g.iflags?.debug_mongen}:{}),
                // END MONGEN passive flags
                phase:{toplin:g._toplin??null,inGetlin:g.program_state?.in_getlin??null,
                    inRead:g.ttyDisplay?.inread??null,inMore:g.ttyDisplay?.inmore??null,
                    menuRequested:g.iflags?.menu_requested??null,forceInvmenu:g.iflags?.force_invmenu??null,
                    prompt:g._pending_message??null,history:g._toplines??null,
                    cursor:[g.nhDisplay?.cursorCol??null,g.nhDisplay?.cursorRow??null]}});
        }};
        out=structuredClone(outputs(await runSegment({...part,storage:new InMemoryStorage()})));
    }catch(e){error=String(e.stack||e).slice(0,2000);}
    finally{
        if(previous)Object.defineProperty(globalThis,'__step_snapshot',previous);
        else delete globalThis.__step_snapshot;
    }
    assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis,'__step_snapshot'),previous);
    const at=step=>states.get(step)??null;
    const screenLines=step=>out?.screens[step] ? decodeScreen(out.screens[step]).map(r=>r.map(renderCell).join('').trimEnd()):[];
    // Phase text comes from this invocation's displayed frame, not cached expectations.
    for(const [step,s] of states){
        const lines=screenLines(step);
        s.phase.topRows=lines.slice(0,3);
        s.phase.visibleMore=lines.some(t=>t.includes('--More--'));
        s.phase.statusRows=lines.slice(22);
    }
    const settled=s=>{
        assert.ok(s,'missing live snapshot');assert.ok(!s.gameover);
        assert.ok(!s.phase.inGetlin&&!s.phase.inRead);
        assert.notEqual(s.phase.toplin,TOPLINE_SPECIAL_PROMPT);
        assert.equal(s.phase.visibleMore,false);
    };
    const prompt=(s,text)=>{
        assert.ok(s,'missing live prompt');
        assert.ok(s.phase.topRows.join('\n').includes(text),`actual prompt does not contain ${text}`);
        assert.equal(s.phase.toplin,TOPLINE_SPECIAL_PROMPT);
    };
    const completion=check('producer','all fixed keys and boundaries complete',()=>{
        assert.equal(error,null);assert.equal(out.screens.length,part.moves.length+1);
        assert.equal(at(part.moves.length).step,part.moves.length);assert.deepEqual(out.slices.flat(),out.calls);
    });
    let baseOK=true;
    if(p.human){
        baseOK=check('producer','C-confirmed prefix reaches a human level30 clear room and empty inventory',()=>{
            const s=at(p.cleanup);settled(s);assert.equal(s.level,30);assert.equal(s.polymorphed,false);
            assert.equal(s.terrain,ROOM);assert.deepEqual(s.floor,[]);assert.deepEqual(s.inventory,[]);assert.equal(s.living,0);
        });
        baseOK=check('producer','real level adjustment and shield wish/wear finish through actual prompts',()=>{
            assert.ok(baseOK);const ready=at(p.levelReady);settled(ready);assert.equal(ready.level,p.initialLevel);
            prompt(at(p.shieldWish.prompt),'For what do you wish?');
            const acquired=at(p.shieldWish.end);settled(acquired);
            const shield=acquired.inventory.find(o=>o.letter==='b');
            assert.equal(shield.type,p.resistant?ONAMES.SHIELD_OF_DRAIN_RESISTANCE:ONAMES.SMALL_SHIELD);
            assert.equal(shield.quantity,1);assert.equal(shield.proof,true);assert.equal(shield.cursed,false);
            prompt(at(p.wear.select),'What do you want to wear?');
            const worn=at(p.wear.end);settled(worn);assert.equal(worn.shield.id,shield.id);assert.ok(worn.shield.worn&W_ARMS);
            assert.equal(worn.drain,p.resistant);assert.equal(worn.fumbling,false);assert.equal(worn.gloves,null);
        })&&baseOK;
        // BEGIN MONGEN menu producer
        if(p.mongen)baseOK=check('producer','real wizard menu enables monster suppression',()=>{
            assert.ok(baseOK,'earlier producer failed');
            const m=p.mongen,before=at(m.before),committed=at(m.committed),after=at(m.end);
            settled(before);assert.equal(before.wizard,true);assert.equal(before.fuzzer,false);
            assert.equal(before.mongenEnabled,false);assert.equal(before.living,0);
            assert.ok(at(m.menu).phase.topRows.join('\n').includes('Set what options?'));
            prompt(at(m.search),'Search for:');assert.ok(at(m.search).phase.inRead>0);
            prompt(at(m.typed),'Search for: debug_mongen');assert.ok(at(m.typed).phase.inRead>0);
            assert.equal(at(m.selected).mongenEnabled,false);
            assert.equal(committed.mongenRaw,true);assert.equal(committed.mongenEnabled,true);
            assert.ok(Array.from({length:m.end-m.committed+1},(_,n)=>m.committed+n)
                .some(step=>screenLines(step).join('\n').includes("'debug_mongen' option toggled on.")));
            settled(after);assert.equal(after.mongenRaw,true);assert.equal(after.mongenEnabled,true);
            assert.equal(after.wizard,true);assert.equal(after.fuzzer,false);assert.equal(after.living,0);
            assert.equal(after.level,before.level);assert.deepEqual(after.inventory,before.inventory);
            assert.deepEqual(after.xy,before.xy);
        })&&baseOK;
        // END MONGEN menu producer
        for(const c of p.cycles){
            const b=at(c.fire.start),a=at(c.fire.end);
            // BEGIN MONGEN persistent producer
            if(p.mongen)baseOK=check('producer',`cycle${c.index}: actual suppression persists through real producers`,()=>{
                assert.ok(baseOK,'earlier producer failed');
                for(const step of [c.wish.start,c.quaff.start,c.quaff.end,c.trapWish.end,c.fire.start,c.fire.end]){
                    const state=at(step);assert.ok(state,'missing live flag snapshot');
                    assert.equal(state.wizard,true);assert.equal(state.fuzzer,false);
                    assert.equal(state.mongenRaw,true);assert.equal(state.mongenEnabled,true);
                }
            })&&baseOK;
            // END MONGEN persistent producer
            const acquisition=check('producer',`cycle${c.index}: actual wish, selection, consumption and heal`,()=>{
                assert.ok(baseOK,'earlier producer failed');settled(at(c.wish.start));
                prompt(at(c.wish.prompt),'For what do you wish?');
                const before=at(c.quaff.start),selection=at(c.quaff.select),after=at(c.quaff.end);
                settled(before);prompt(selection,'What do you want to drink?');settled(after);
                const potion=before.inventory.find(o=>o.letter===c.letter);
                assert.equal(potion.type,ONAMES.POT_FULL_HEALING);assert.equal(potion.quantity,1);
                assert.equal(potion.cursed,c.cursed);assert.equal(potion.blessed,false);
                assert.equal(selection.inventory.find(o=>o.id===potion.id).letter,c.letter);
                assert.ok(!after.inventory.some(o=>o.id===potion.id));
                assert.equal(after.max,before.max+(before.hp+400>before.max?(c.cursed?0:4):0));
                assert.equal(after.hp,after.max);assert.equal(after.level,before.level);
            });
            const dispatch=check('producer',`cycle${c.index}: unseen floor trap and unimpeded human dispatch`,()=>{
                assert.ok(acquisition);prompt(at(c.trapWish.prompt),'For what do you wish?');settled(b);settled(a);
                assert.deepEqual(b.trap,{type:FIRE_TRAP,seen:false});assert.equal(b.terrain,ROOM);assert.deepEqual(b.floor,[]);
                assert.equal(b.canReachFloor,true);assert.equal(b.flying,false);assert.equal(b.levitating,false);assert.equal(b.utrap,0);
                assert.equal(b.underwater,false);assert.equal(b.fumbling,false);assert.equal(b.polymorphed,false);assert.equal(b.fire,false);
                assert.equal(b.drain,p.resistant);assert.equal(b.weapon,null);assert.equal(b.armor,null);assert.equal(b.lycanthrope,-1);
                assert.equal(b.gloves,null);assert.ok(b.shield.worn&W_ARMS);assert.equal(b.shield.proof,true);
                assert.equal(b.living,0);assert.equal(b.nearby,0);assert.equal(b.hp,b.max);assert.ok(b.hp>0);
                assert.deepEqual(b.xy,at(p.cleanup).xy);assert.deepEqual(a.xy,b.xy);
                assert.ok(Array.from({length:c.fire.end-c.fire.start},(_,j)=>c.fire.start+1+j)
                    .some(step=>screenLines(step).join('\n').includes('A tower of flame erupts from the floor!')));
            });
            let reduction=null,sourceStatus='skipped: producer or RNG prerequisite failed';
            const calls=out?.slices.slice(c.fire.start+1,c.fire.end+1).flat()??[];
            const parsed=dispatch&&check('producer',`cycle${c.index}: attributable human damage/reduction RNG`,()=>{
                const hits=calls.map((v,i)=>/^d\(2,4\)=\d+/.test(v)?i:-1).filter(i=>i>=0);
                assert.equal(hits.length,2);assert.equal(hits[1],hits[0]+1);
                const damage=Number(/^d\(2,4\)=(\d+)/.exec(calls[hits[1]])[1]);
                const H=b.max,L=Math.max(b.level,1);assert.ok(H>=L);
                let r=0,bound=null;
                if(H>L){const draw=/^rn2\((\d+)\)=(\d+)/.exec(calls[hits[1]+1]);assert.ok(draw);
                    bound=Number(draw[1]);r=Number(draw[2]);assert.equal(bound,Math.min(H,damage+1));assert.ok(r>=0&&r<bound);}
                reduction={H,L,damage,bound,loss:r,reducedMaximum:H-r,crossing:H-r<L,
                    sliceStart:c.fire.start+1,localCallIndex:hits[0],calls:calls.slice(hits[0],hits[1]+(H>L?2:1))};
                if(reduction.crossing){assert.ok(L>1&&H>L&&H<=L+7);}
            });
            if(parsed){
                const cross=reduction.crossing,drains=cross&&!b.drain;
                let expectedMax=Math.max(reduction.reducedMaximum,reduction.L);
                if(drains){assert.equal(typeof b.hpLossForNextLevel,'number');
                    expectedMax=Math.min(expectedMax,Math.max(expectedMax-b.hpLossForNextLevel,Math.max(b.level-1,10)));}
                if(a.mortality>b.mortality)expectedMax=Math.max(expectedMax,Math.max(b.level-(drains?1:0),10));
                const levelOK=check('source',`cycle${c.index}: C conditional experience loss`,()=>assert.equal(a.level,b.level-(drains?1:0)));
                const maxOK=check('source',`cycle${c.index}: C maximum restoration and loss`,()=>assert.equal(a.max,expectedMax));
                sourceStatus=levelOK&&maxOK?'pass':'source-predicted failure';
            }
            events.push({cycle:c.index,acquisition,dispatch,parsed:!!parsed,reduction,sourceStatus,
                before:b,after:a,transitions:{wishPrompt:at(c.wish.prompt),potionReady:at(c.quaff.start),
                    selection:at(c.quaff.select),healed:at(c.quaff.end),trapPrompt:at(c.trapWish.prompt)}});
        }
        check('reach',p.requiresCrossing?'verified human floor crossing required':'no-cross control after valid dispatch',()=>{
            assert.ok(baseOK&&events.every(e=>e.acquisition&&e.dispatch&&e.parsed),'all real producers required');
            const crossings=events.filter(e=>e.reduction?.crossing);
            if(p.requiresCrossing)assert.ok(crossings.length>0);else assert.equal(crossings.length,0);
            if(index===2)assert.ok(events[0].before.max>=events[0].before.level+8);
        });
    }else{
        check('producer','retained actual minotaur fire dispatch',()=>{
            const b=at(p.fire.start),a=at(p.fire.end);settled(b);settled(a);
            assert.equal(b.form,PMNAMES.PM_MINOTAUR);assert.equal(b.polymorphed,true);assert.equal(b.fire,false);
            assert.equal(b.trap.type,FIRE_TRAP);assert.deepEqual(b.floor,[]);assert.equal(b.fumbling,true);
            assert.ok(a.mh<b.mh);assert.equal(a.hp,b.hp);assert.equal(a.max,b.max);assert.equal(a.level,b.level);
        });
        check('retained','all five original minotaur hashes unchanged',()=>assert.deepEqual(hashes(out),read('evidence/minotaur-hashes.json')['3']));
    }
    let plainHashes=null,deferredHashes=null;
    try{
        const plain=structuredClone(outputs(await runSegment({...part,storage:new InMemoryStorage()})));
        plainHashes=hashes(plain);check('neutrality','observed equals plain, all five streams',()=>assert.deepEqual(out,plain));
        const delayed=await deferred(part);deferredHashes=hashes(delayed);
        check('neutrality','deferred pending EOF consumes all keys and matches',()=>assert.deepEqual(out,delayed));
    }catch(e){checks.push({kind:'neutrality',name:'plain/deferred completion',pass:false,error:String(e.stack||e).slice(0,2000)});}
    const row={index,name:part.name,negative:p.negative,error,checks,
        producer:completion&&checks.filter(c=>c.kind==='producer').every(c=>c.pass),
        verifiedHumanCrossings:events.filter(e=>e.dispatch&&e.parsed&&e.reduction.crossing).map(e=>e.cycle),
        validHumanDispatches:events.filter(e=>e.dispatch).length,
        noCrossControl:p.human&&!p.requiresCrossing,
        sourceChecksSkipped:events.filter(e=>!e.parsed).length,
        events,setup:p.human?{cleanup:at(p.cleanup),levelReady:at(p.levelReady),shieldWish:at(p.shieldWish.prompt),
            shieldReady:at(p.shieldWish.end),wearPrompt:at(p.wear.select),worn:at(p.wear.end)}:{before:at(p.fire.start),after:at(p.fire.end)},
        final:at(part.moves.length),snapshotsSHA256:sha(JSON.stringify([...states.values()])),
        // BEGIN MONGEN menu evidence
        ...(p.mongen?{mongen:Object.fromEntries(Object.entries(p.mongen).map(([name,step])=>[name,at(step)]))}:{}),
        // END MONGEN menu evidence
        outputHashes:out?hashes(out):null,plainHashes,deferredHashes,
        boundaries:out?.screens.length??0,calls:out?.calls.length??0,frames:out?.frames.flat().length??0};
    save(`review/case-${index}.json`,row);rows.push(row);
    // BEGIN MONGEN complete unchanged controls
    if(index>=2){
        const previous=read(`evidence/prior-family/review/case-${index}.json`);
        const comparison={index,fullCompactRowExact:false,allFiveHashesExact:false};
        try{assert.deepEqual(row,previous);comparison.fullCompactRowExact=true;}
        catch(e){comparison.rowError=e.message.slice(0,1800);}
        try{assert.deepEqual(row.outputHashes,previous.outputHashes);comparison.allFiveHashesExact=true;}
        catch(e){comparison.hashError=e.message.slice(0,1800);}
        controlComparisons.push(comparison);
    }
    // END MONGEN complete unchanged controls
    console.log(JSON.stringify({index,producer:row.producer,humanDispatches:row.validHumanDispatches,
        crossings:row.verifiedHumanCrossings,checks:checks.length,passed:checks.filter(c=>c.pass).length}));
}
verifyPins();
save('review/summary.json',{cases:rows.length,producers:rows.filter(r=>r.producer).length,
    humanDispatches:rows.reduce((n,r)=>n+r.validHumanDispatches,0),
    humanCrossings:rows.map(r=>({index:r.index,cycles:r.verifiedHumanCrossings})),
    sourceChecksSkipped:rows.reduce((n,r)=>n+r.sourceChecksSkipped,0),
    checks:rows.flatMap(r=>r.checks).length,passed:rows.flatMap(r=>r.checks).filter(c=>c.pass).length,
    newCExecuted:false,runtimeChanged:false,nativeParityClaimed:false});
save('negative-hashes.json',rows.filter(r=>r.negative).map(r=>({index:r.index,producerValid:r.producer,outputHashes:r.outputHashes})));
// BEGIN MONGEN compact supplemental report
save('review/control-comparisons.json',controlComparisons);
save('review/qualified-crossings.json',rows.flatMap(row=>row.events.filter(e=>e.dispatch&&e.parsed&&e.reduction?.crossing)
    .map(e=>({index:row.index,name:row.name,completeProducer:row.producer,cycle:e.cycle,
        before:{step:e.before.step,hp:e.before.hp,max:e.before.max,level:e.before.level,
            drain:e.before.drain,hpLossForNextLevel:e.before.hpLossForNextLevel,mortality:e.before.mortality,
            living:e.before.living,nearby:e.before.nearby,shield:e.before.shield,
            mongen:e.before.mongenEnabled,phase:e.before.phase},
        reduction:e.reduction,after:{step:e.after.step,hp:e.after.hp,max:e.after.max,level:e.after.level,
            mortality:e.after.mortality,living:e.after.living,mongen:e.after.mongenEnabled},
        sourceStatus:e.sourceStatus}))));
// END MONGEN compact supplemental report
