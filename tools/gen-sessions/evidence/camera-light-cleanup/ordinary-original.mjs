// One locked source batch. Every snapshot reads only the live callback game.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as equal} from 'node:util';
const file=name=>new URL(name,import.meta.url);
const read=name=>JSON.parse(fs.readFileSync(file(name)));
const sha=name=>createHash('sha256').update(fs.readFileSync(file(name))).digest('hex');
const save=(name,value)=>fs.writeFileSync(file(name),JSON.stringify(value,null,2)+'\n',{flag:'wx'});
const batch=read('batch-lock.json');
for(const [name,digest] of Object.entries(batch.files)) assert.equal(sha(name),digest,name);
const sourceSeal=read('source/SEAL.json');
assert.equal(sha('source/SEAL.json'),batch.sourceSealSHA256);
assert.equal(sha('source/MANIFEST.json'),sourceSeal.manifestSHA256);
const runtime=read('runtime.json');
assert.equal(sha('runtime.json'),'5843e938523d44e94ef7c917661b56f54ebe97ee4dcfc84c93e0a956f3002270');
for(const [name,digest] of Object.entries(runtime)) assert.equal(sha(name),digest,name);
const recipe=read('recipe.json'),predictions=read('predictions.json'),input=read('input-lock.json');
assert.deepEqual(recipe.segments.map(s=>input.fields.map(field=>({field,present:Object.hasOwn(s,field),
    ...(Object.hasOwn(s,field)?{value:s[field]}:{})}))),input.tuples);
assert.deepEqual(recipe.segments.map(s=>Array.from(s.moves,c=>c.charCodeAt(0))),input.keys);
assert.deepEqual(input.negativeIndexes,[1,2]);
save('preflight.json',{passed:true,beforeGameImports:true,sourceSealSHA256:sha('source/SEAL.json'),
    runtimeSHA256:sha('runtime.json'),recipeSHA256:sha('recipe.json'),inputLockSHA256:sha('input-lock.json'),
    fields:input.fields,keys:input.keys.map(k=>k.length),cases:3});
const {runSegment}=await import('./js/jsmain.js');
const {InMemoryStorage}=await import('./js/storage.js');
const {ONAMES}=await import('./js/objects_data.js');
const {W_TOOL,LS_OBJECT,IN_SIGHT,COULD_SEE,TEMP_LIT,POOL}=await import('./js/const.js');
const {decodeScreen,renderCell}=await import('./frozen/screen-decode.mjs');
const {outputs,hashes,hash,deferred}=await import('./tools/half-damage-reader-observe.mjs');
const directions={h:[-1,0],y:[-1,-1],k:[0,-1],u:[1,-1],l:[1,0],n:[1,1],j:[0,1],b:[-1,1]};
const obj=o=>o?Object.fromEntries(['o_id','otyp','quan','where','invlet','owornmask','spe','blessed','cursed','lamplit','unpaid','oartifact']
    .map(k=>[k,o[k]??null])):null;

function snapshot(g,step) {
    const u=g.u,cells=[],tempLitCells=[];
    const cell=(x,y)=>{
        const loc=g.level.locations?.[x]?.[y];
        return loc?{x,y,typ:loc.typ,lit:loc.lit??null,waslit:loc.waslit??null,doormask:loc.doormask??null,
            viz:g.viz_array?.[y]?.[x]??0}:null;
    };
    for(const [direction,[dx,dy]] of Object.entries(directions)) for(let distance=1;distance<=5;distance++) {
        const c=cell(u.ux+dx*distance,u.uy+dy*distance);
        if(c) cells.push({direction,distance,...c});
    }
    for(let y=0;y<(g.viz_array?.length||0);y++) for(let x=1;x<g.viz_array[y].length;x++)
        if(g.viz_array[y][x]&TEMP_LIT) tempLitCells.push(cell(x,y));
    return {step,turn:g.moves,xy:[u.ux,u.uy],hp:u.uhp,hpmax:u.uhpmax,mortality:u.umortality??0,
        form:u.umonnum,baseForm:u.umonster,ulevel:u.ulevel,uexp:u.uexp,level:{...u.uz},
        nvRange:u.nv_range??null,xrayRange:u.xray_range??null,inventory:(g.invent||[]).map(obj),
        blindfold:obj(u.ublindf),intrinsic:{...u.intrinsic},extrinsic:{...u.uprops},blocked:{...u.blocked},
        flags:{swallowed:!!u.uswallow,buried:!!u.uburied,inWater:!!u.uinwater,underwater:!!u.underwater,
            mounted:!!u.usteed,trapped:u.utrap??0,multi:g.multi??0,gameover:!!(g.program_state?.gameover||g.program_state_gameover)},
        direction:[u.dx??0,u.dy??0,u.dz??0],bhitpos:g.bhitpos?{...g.bhitpos}:null,notonhead:g.notonhead??null,
        lightSourcesPresent:Object.hasOwn(g,'light_sources'),
        lights:(g.light_sources||[]).map(s=>({...s,cell:cell(s.x,s.y)})),cells,tempLitCells,
        visionFullRecalc:g.vision_full_recalc??null,message:g._toplines||'',toplin:g._toplin??null,winStop:g._win_stop??null,
        monsters:(g.level.monsters||[]).filter(m=>m.mhp>0).map(m=>({id:m.m_id,species:m.mnum,xy:[m.mx,m.my],
            hp:m.mhp,hpmax:m.mhpmax,level:m.m_lev,sleeping:!!m.msleeping,peaceful:!!m.mpeaceful,tame:!!m.mtame,
            invisible:!!m.minvis,hidden:!!m.mundetected,buried:!!m.mburied,appearance:m.m_ap_type??0,wormno:m.wormno??0,
            mtemplit:m.mtemplit??null,mcansee:m.mcansee??null,inventory:(m.minvent||[]).map(obj),
            occupancy:g.level.monAt?.get(`${m.mx},${m.my}`)?.m_id??null,cell:cell(m.mx,m.my),
            data:m.data?{ac:m.data.ac,mmove:m.data.mmove,mflags1:m.data.mflags1,mattk:structuredClone(m.data.mattk)}:null}))};
}

async function ordinary(part,observed) {
    const states=[],previous=Object.getOwnPropertyDescriptor(globalThis,'__step_snapshot');
    let output=null,error=null;
    try {
        if(observed) globalThis.__step_snapshot={step:'*',cb(g,step){if(g.u&&g.level)states.push(snapshot(g,step));}};
        output=structuredClone(outputs(await runSegment({...part,storage:new InMemoryStorage()})));
    } catch(e) {error={name:e.name,message:e.message,stack:e.stack};}
    finally {
        if(previous)Object.defineProperty(globalThis,'__step_snapshot',previous);
        else delete globalThis.__step_snapshot;
    }
    assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis,'__step_snapshot'),previous);
    return {states,output,error};
}
const camera=s=>s?.inventory.find(o=>o.otyp===ONAMES.EXPENSIVE_CAMERA);
const target=s=>s?.monsters.find(m=>m.species===56);
const flashes=s=>(s?.lights||[]).filter(ls=>ls.type===LS_OBJECT&&!ls.id);
const extraVisible=s=>(s?.cells||[]).filter(c=>c.distance>1&&!c.lit&&c.typ>=POOL&&(c.viz&IN_SIGHT));
function healthy(s) {
    if(!s)return false;
    const h=s.intrinsic,e=s.extrinsic,f=s.flags;
    return s.form===s.baseForm&&s.ulevel===1&&s.hp>0&&!s.mortality&&s.nvRange===1&&s.xrayRange===-1
        &&!h.HHallucination&&!e.HALLUC&&!h.HConfusion&&!e.CONFUSION&&!h.HStun&&!e.STUNNED
        &&!h.HDetect_monsters&&!e.DETECT_MONSTERS&&!h.HTelepat&&!e.TELEPAT
        &&!h.HBlinded&&!s.blocked.BLINDED&&!f.swallowed&&!f.buried&&!f.inWater&&!f.underwater
        &&!f.mounted&&!f.trapped&&f.multi>=0&&!f.gameover;
}
function equipment(s,p) {
    if(!s)return false;
    const c=camera(s),b=s.inventory.find(o=>o.otyp===ONAMES.BLINDFOLD);
    return s.inventory.length===2&&c?.invlet==='a'&&c.quan===1&&!c.cursed&&!c.lamplit&&!c.unpaid
        &&b?.invlet==='b'&&b.quan===1&&!b.cursed&&!b.lamplit&&!b.unpaid
        &&!!(b.owornmask&W_TOOL)===p.blind&&(s.blindfold?.o_id===b.o_id)===p.blind;
}
function targetOK(s,p) {
    const t=target(s),q=p.target;
    return !!t&&s.monsters.length===1&&t.level===q.actualLevel&&t.data?.ac===q.dataAC&&t.data?.mmove===q.mmove
        &&!!(t.data.mflags1&q.mindlessMask)&&!!(t.data.mflags1&q.eyelessMask)
        &&equal(t.data.mattk,[[0,3,0,6],[0,0,0,0],[0,0,0,0],[0,0,0,0],[0,0,0,0],[0,0,0,0]])
        &&t.sleeping&&t.peaceful&&!t.tame&&!t.invisible&&!t.hidden&&!t.buried&&!t.appearance&&!t.wormno
        &&!t.inventory.length&&t.occupancy===t.id&&Math.max(Math.abs(t.xy[0]-s.xy[0]),Math.abs(t.xy[1]-s.xy[1]))===1;
}

function analyze(index,observed,plain,delayed) {
    const p=predictions[index],part=recipe.segments[index],states=observed.states,map=new Map(states.map(s=>[s.step,s])),at=k=>map.get(k);
    const wishes=at(p.steps.wishesEnd),cleanup=at(p.steps.cleanupEnd),beforeDark=at(p.steps.beforeDark),
        dark=at(p.steps.darkEnd),entry=at(p.steps.entry),end=at(p.steps.end);
    const texts=(observed.output?.screens||[]).map(s=>decodeScreen(s).map(r=>r.map(renderCell).join('').trimEnd()).join('\n'));
    const checks=[],skipped=[];
    const check=(kind,name,pass,detail)=>checks.push({kind,name,pass:!!pass,...(detail===undefined?{}:{detail})});
    check('producer','all keys and ordered RNG slices',observed.output?.screens.length===part.moves.length+1
        &&equal(observed.output?.slices.flat(),observed.output?.calls));
    check('producer','no observed/plain/deferred error',!observed.error&&!plain.error&&!delayed.error,
        {observed:observed.error,plain:plain.error,deferred:delayed.error});
    check('producer','four actual wished objects and original inventory letters',wishes?.inventory.length===4
        &&camera(wishes)?.invlet==='a'&&camera(wishes)?.spe===20&&!camera(wishes)?.cursed
        &&wishes.inventory.some(o=>o.otyp===ONAMES.BLINDFOLD&&o.invlet==='b'&&!o.cursed)
        &&wishes.inventory.some(o=>o.otyp===ONAMES.SCR_LIGHT&&o.invlet==='c'&&o.cursed&&!o.blessed)
        &&wishes.inventory.some(o=>o.otyp===ONAMES.SCR_GENOCIDE&&o.invlet==='d'&&o.blessed&&!o.cursed));
    check('producer','actual genocide star removes starting monsters',cleanup?.monsters.length===0
        &&!cleanup.inventory.some(o=>o.otyp===ONAMES.SCR_GENOCIDE)
        &&texts.slice(0,p.steps.cleanupEnd+1).some(t=>/Eliminated \d+ monsters?\./.test(t)));
    check('producer','actual cursed light scroll consumed while sighted',beforeDark?.inventory.some(o=>o.otyp===ONAMES.SCR_LIGHT&&o.cursed)
        &&!dark?.inventory.some(o=>o.otyp===ONAMES.SCR_LIGHT)&&!beforeDark?.blindfold
        &&texts.slice(p.steps.beforeDark,p.steps.darkEnd+1).some(t=>t.includes('You are surrounded by darkness!')));
    check('producer','actual adjacent cells and target become unlit',beforeDark?.cells.some(c=>c.distance===1&&(c.viz&COULD_SEE)&&c.lit)
        &&dark?.cells.filter(c=>c.distance===1&&(c.viz&COULD_SEE)).every(c=>!c.lit)&&target(dark)?.cell?.lit===0);
    check('producer','no preexisting mobile or artifact light',entry?.lights.length===0&&entry.tempLitCells.length===0
        &&entry.inventory.every(o=>!o.lamplit&&!o.oartifact));
    check('producer','actual camera and blindfold branch at entry',equipment(entry,p)&&camera(entry)?.spe===20);
    check('producer','healthy human ordinary vision and stable adjacent blue jelly',healthy(entry)&&targetOK(entry,p),entry?.monsters);
    const actionWindow=states.filter(s=>s.step>=p.steps.entry);
    check('producer','qualified target and hero remain stationary without interference',actionWindow.length>0&&actionWindow.every(s=>
        healthy(s)&&equipment(s,p)&&targetOK(s,p)&&equal(s.xy,entry.xy)&&equal(s.level,entry.level)
        &&s.hp===entry.hp&&s.hpmax===entry.hpmax&&target(s).id===target(entry).id
        &&equal(target(s).xy,target(entry).xy)&&target(s).hp===target(entry).hp));
    const phases=p.phases.map(q=>{
        const a=at(q.before),b=at(q.after),[dx,dy]=directions[q.direction]||[0,0];
        const phaseStates=states.filter(s=>s.step>q.before&&s.step<=q.after);
        const hit=!!a&&equal([target(a)?.xy[0]-a.xy[0],target(a)?.xy[1]-a.xy[1]],[dx,dy]);
        check('producer',`phase${q.index} camera charge and actual turn`,!!a&&!!b&&camera(a)?.spe===q.expectedCameraSpe+1
            &&camera(b)?.spe===q.expectedCameraSpe&&b.turn>a.turn&&equal(a.xy,b.xy));
        check('producer',`phase${q.index} actual branch direction`,!!b&&(p.vertical
            ?equal(b.direction,[0,0,q.direction==='>'?1:-1]):equal(b.direction,[dx,dy,0])));
        if(p.vertical)check('producer',`phase${q.index} vertical path leaves ray endpoint unchanged`,equal(a?.bhitpos,b?.bhitpos));
        else {
            check('producer',`phase${q.index} unlit first traversed cell`,a?.cells.some(c=>c.direction===q.direction&&c.distance===1&&!c.lit));
            if(hit)check('producer',`phase${q.index} ray endpoint reaches actual target head`,b?.bhitpos?.x===target(a)?.xy[0]
                &&b?.bhitpos?.y===target(a)?.xy[1]&&!b?.notonhead);
        }
        return {...q,aimsAtTarget:hit,turns:[a?.turn??null,b?.turn??null],charges:[camera(a)?.spe??null,camera(b)?.spe??null],
            completedNullLights:flashes(b).length,completedMtemplit:b?.monsters.filter(m=>m.mtemplit).length??null,
            completedTempLit:b?.tempLitCells.length??null,completedExtraVisible:extraVisible(b),
            nullLightSnapshots:phaseStates.filter(s=>flashes(s).length).map(s=>({step:s.step,count:flashes(s).length})),
            pendingIlluminationSnapshots:phaseStates.filter(s=>texts[s.step]?.includes('--More--')&&texts[s.step]?.includes('is illuminated.')
                &&flashes(s).length&&target(s)?.mtemplit).map(s=>s.step)};
    });
    check('producer','one fixed horizontal direction hits the target or all vertical',p.vertical||phases.filter(q=>q.aimsAtTarget).length===1);
    if(index===0) {
        check('producer','actual null-ID zero-range object lights on unlit cells',actionWindow.some(s=>flashes(s).length)
            &&actionWindow.every(s=>flashes(s).every(ls=>ls.range===0&&ls.id===null&&!ls.cell?.lit)));
        check('producer','actual target mtemplit during the illuminated ray',actionWindow.some(s=>target(s)?.mtemplit===1));
    }
    check('producer','all eight applications reach final charge12',camera(end)?.spe===12);
    const qualified=checks.every(c=>c.pass),expected=p.CSourcePrediction;
    for(const q of phases) {
        const assertions=[['C completed ray has zero null-ID lights',q.completedNullLights,expected.completedPhaseNullObjectLights],
            ['C completed action clears mtemplit',q.completedMtemplit,expected.completedPhaseMtemplit],
            ['C completed action has no temporary lighting',q.completedTempLit,expected.completedPhaseTempLit],
            ['C unlit cells outside night vision are unseen',q.completedExtraVisible.length,expected.completedPhaseUnlitVisibleBeyondNightRange]];
        for(const [name,actual,want] of assertions) {
            if(qualified)check('source',`phase${q.index} ${name}`,equal(actual,want),{actual,expected:want});
            else skipped.push({name:`phase${q.index} ${name}`,actual,expected:want,reason:'Locked producer did not qualify.'});
        }
    }
    check('neutrality','observed equals plain all five streams',!!observed.output&&equal(observed.output,plain.output));
    check('neutrality','plain equals deferred EOF all five streams',!!plain.output&&equal(plain.output,delayed.output));
    const stateRuns=[];
    for(const s of states) {
        const {step,...value}=s,last=stateRuns.at(-1);
        if(last&&step===last.last+1&&equal(last.value,value))last.last=step;
        else stateRuns.push({first:step,last:step,value});
    }
    return {index,name:part.name,negative:p.negative,producerQualified:qualified,checks,skipped,phases,
        stateRuns,statesSHA256:hash(states),observedStates:states.length,
        hashes:observed.output?hashes(observed.output):null,plainHashes:plain.output?hashes(plain.output):null,
        deferredHashes:delayed.output?hashes(delayed.output):null,
        boundaries:observed.output?.screens.length??0,calls:observed.output?.calls.length??0,
        frames:observed.output?.frames.reduce((n,a)=>n+a.length,0)??0,
        feedback:[...new Set(texts.slice(p.steps.entry).map(t=>t.split('\n').slice(0,2).join('\n')))],
        firstUnmetProducer:checks.find(c=>c.kind==='producer'&&!c.pass)??null,
        entry:entry??null,end:end??null,sourceVisibleDefect:'Not established without original C comparison.',
        animationStateHookAvailable:false,cleanupFlushCondition:'Separate unchanged diagnostic, not evaluated as a causal fix.',nativeExecutions:0};
}

const rows=[];
for(const [index,part] of recipe.segments.entries()) {
    const observed=await ordinary(part,true),plain=await ordinary(part,false);
    let delayed;
    try{delayed={output:await deferred(part),error:null};}
    catch(e){delayed={output:null,error:{name:e.name,message:e.message,stack:e.stack}};}
    const row=analyze(index,observed,plain,delayed);rows.push(row);save(`case-${index}.json`,row);
    console.log(JSON.stringify({index,producerQualified:row.producerQualified,passed:row.checks.filter(c=>c.pass).length,
        total:row.checks.length,firstUnmetProducer:row.firstUnmetProducer?.name??null,skipped:row.skipped.length}));
}
for(const [name,digest] of Object.entries(runtime))assert.equal(sha(name),digest,name);
const all=rows.flatMap(r=>r.checks.map(c=>({index:r.index,...c})));
const count=kind=>({passed:all.filter(c=>c.kind===kind&&c.pass).length,total:all.filter(c=>c.kind===kind).length});
save('negative-rows.json',rows.filter(r=>r.negative));
save('negative-hashes.json',rows.filter(r=>r.negative).map(r=>({index:r.index,name:r.name,hashes:r.hashes})));
save('case-hashes.json',rows.map(r=>({index:r.index,caseSHA256:sha(`case-${r.index}.json`),statesSHA256:r.statesSHA256,hashes:r.hashes})));
const summary={cases:3,qualifiedCases:rows.filter(r=>r.producerQualified).length,producer:count('producer'),
    sourceAssertions:count('source'),neutrality:count('neutrality'),passed:all.filter(c=>c.pass).length,total:all.length,
    failures:all.filter(c=>!c.pass),skipped:rows.reduce((n,r)=>n+r.skipped.length,0),runtimeSHA256:sha('runtime.json'),
    runtimeUnchanged:true,gameplayBatches:1,nativeExecutions:0,runtimeEdits:0};
save('checks.json',summary);console.log(JSON.stringify(summary));
process.exitCode=summary.failures.length||summary.qualifiedCases!==3?1:0;
