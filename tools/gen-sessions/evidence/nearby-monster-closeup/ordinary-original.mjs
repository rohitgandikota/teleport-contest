// One ordinary source batch. The snapshot reads the live callback game only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as equal} from 'node:util';

const file = name => new URL(name, import.meta.url);
const read = name => JSON.parse(fs.readFileSync(file(name)));
const sha = name => createHash('sha256').update(fs.readFileSync(file(name))).digest('hex');
const save = (name, value) => fs.writeFileSync(file(name), JSON.stringify(value,null,2)+'\n',{flag:'wx'});
const lock=read('batch-lock.json');
for (const [name,digest] of Object.entries(lock.files)) assert.equal(sha(name),digest,name);
assert.equal(sha('source/SEAL.json'),'29a4d2388386e3b29d7af120bd3ff2860d6fa59dc08db329019ad8f030b4c831');
const sourceSeal=read('source/SEAL.json'), sourceManifest=read('source/MANIFEST.json');
assert.equal(sha('source/MANIFEST.json'),sourceSeal.manifestSHA256);
for (const [name,pin] of Object.entries(sourceManifest)) {
    if (typeof pin==='string') assert.equal(sha('source/'+name),pin,name);
    else assert.equal(fs.readlinkSync(file('source/'+name)),pin.symlink,name);
}
const runtime=read('runtime.json');
assert.equal(sha('runtime.json'),'306ff0a01b3415b754b36dc5116721cfaab6d639cc241d6342455f8017e0a019');
assert.equal(Object.keys(runtime).length,280);
for (const [name,digest] of Object.entries(runtime)) assert.equal(sha(name),digest,name);
const recipe=read('recipe.json'), predictions=read('predictions.json'), input=read('input-lock.json');
assert.deepEqual(recipe.segments.map(p=>input.fields.map(field=>({field,present:Object.hasOwn(p,field),
    ...(Object.hasOwn(p,field)?{value:p[field]}:{})}))),input.tuples);
assert.deepEqual(recipe.segments.map(p=>Array.from(p.moves,c=>c.charCodeAt(0))),input.keys);
assert.deepEqual(input.negativeIndexes,[2,4]);
assert.equal(recipe.segments.length,5);
save('preflight.json',{passed:true,beforeGameImports:true,sourceMembers:sourceSeal.members,
    runtimeFiles:280,runtimeSHA256:sha('runtime.json'),batchLockSHA256:sha('batch-lock.json'),
    recipeSHA256:sha('recipe.json'),keys:input.keys.map(k=>k.length),exactFiveFields:true,exactKeys:true});

const {runSegment}=await import('./js/jsmain.js');
const {InMemoryStorage}=await import('./js/storage.js');
const {ONAMES}=await import('./js/objects_data.js');
const {PMNAMES}=await import('./js/monst_data.js');
const {W_AMUL,W_TOOL,IN_SIGHT}=await import('./js/const.js');
const {decodeScreen,renderCell}=await import('./frozen/screen-decode.mjs');
const {outputs,hashes,hash,deferred}=await import('./tools/half-damage-reader-observe.mjs');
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

const rows=[];
for(const [index,part] of recipe.segments.entries()) {
    const observed=await ordinary(part,true),plain=await ordinary(part,false);
    let delayed;
    try { delayed={output:await deferred(part),error:null}; }
    catch(e) { delayed={output:null,error:{name:e.name,message:e.message,stack:e.stack}}; }
    const row=analyze(index,observed,plain,delayed);
    save(`case-${index}.json`,row); rows.push(row);
    console.log(JSON.stringify({index,producerQualified:row.producerQualified,
        passed:row.checks.filter(c=>c.pass).length,total:row.checks.length,
        failures:row.checks.filter(c=>!c.pass).map(c=>c.name),skipped:row.skipped.length}));
}
for(const [name,digest] of Object.entries(runtime)) assert.equal(sha(name),digest,name);
const all=rows.flatMap(r=>r.checks.map(c=>({index:r.index,...c})));
const count=kind=>({passed:all.filter(c=>c.kind===kind&&c.pass).length,total:all.filter(c=>c.kind===kind).length});
save('negative-rows.json',rows.filter(r=>r.negative));
save('negative-hashes.json',rows.filter(r=>r.negative).map(r=>({index:r.index,name:r.name,hashes:r.hashes})));
save('case-hashes.json',rows.map(r=>({index:r.index,caseSHA256:sha(`case-${r.index}.json`),statesSHA256:r.statesSHA256,hashes:r.hashes})));
const summary={cases:rows.length,qualifiedCases:rows.filter(r=>r.producerQualified).length,
    producer:count('producer'),sourceAssertions:count('source'),neutrality:count('neutrality'),
    passed:all.filter(c=>c.pass).length,total:all.length,failures:all.filter(c=>!c.pass),
    skipped:rows.reduce((n,r)=>n+r.skipped.length,0),runtimeSHA256:sha('runtime.json'),
    runtimeUnchanged:true,gameplayBatches:1,nativeExecutions:0,candidateEdits:0};
save('checks.json',summary);console.log(JSON.stringify(summary));
process.exitCode=summary.failures.length||summary.qualifiedCases!==5?1:0;
