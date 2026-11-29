import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {setImmediate} from 'node:timers/promises';

const root = new URL('./', import.meta.url);
const read = name => JSON.parse(readFileSync(new URL(name, root)));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const hash = value => sha(JSON.stringify(value));
const save = (name, value) => writeFileSync(new URL(name, root), JSON.stringify(value,null,2)+'\n', {flag:'wx'});
const lock = read('source/input-lock.json');
const {verifyRuntime} = await import('./preflight.mjs');
const recipe = read('recipe.json'), plans = read('predictions.json');

// Dynamic gameplay imports begin only after all metadata/source/input checks.
const {runSegment,NethackGame} = await import('./js/jsmain.js');
const {InMemoryStorage} = await import('./js/storage.js');
const {GameDisplay} = await import('./js/game_display.js');
const {moveloop_core} = await import('./js/allmain.js');
const state = await import('./js/gstate.js');
const {ONAMES} = await import('./js/objects_data.js');
const {PMNAMES,MFLAGS} = await import('./js/monst_data.js');
const {Upolyd,MON_DETACH,UNENCUMBERED,NORMAL_SPEED,W_ARMH} = await import('./js/const.js');
const {Fast,Very_fast} = await import('./js/attrib.js');
const {Antimagic,Reflecting,Regeneration,Slow_digestion} = await import('./js/youprop.js');
const {decodeScreen,renderCell} = await import('./frozen/screen-decode.mjs');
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
    console.log(JSON.stringify({case:index,name:part.name,producer:rows.at(-1).producer,
        checks:checks.filter(c=>c.pass).length,total:checks.length,wait:rows.at(-1).waitSummary.elapsed,
        count:removed?.count,finalCount:last?.count,mortality:rows.at(-1).actualMortality}));
}
verifyRuntime();
save('reports/supplemental-observations.json',supplemental);
save('reports/candidate-observation.json',rows);
save('reports/candidate-negative-hashes.json',lock.negativeControls.map(n=>({...n,hashes:n.scope==='whole'?rows[n.index].hashes:rows[n.index].protectedPrefixHashes})));
const all=rows.flatMap(r=>r.checks);
const count=kind=>({passed:all.filter(c=>c.kind===kind&&c.pass).length,total:all.filter(c=>c.kind===kind).length});
const report={cases:rows.length,producers:rows.filter(r=>r.producer).length,producerChecks:count('producer'),
    sourceChecks:count('source'),neutrality:count('neutrality'),passed:all.filter(c=>c.pass).length,total:all.length,
    negativeControls:lock.negativeControls,negativeHashes:10,nativeRuns:0,runtimeEdits:0,
    failures:rows.map(r=>({index:r.index,failed:r.checks.filter(c=>!c.pass).map(c=>({kind:c.kind,name:c.name,error:c.error}))}))};
save('reports/original64-diagnostic.json',report);console.log(JSON.stringify(report));
if(all.some(c=>!c.pass))process.exitCode=1;
