// One locked ordinary source observation. No game helper is called by snapshot.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';

const file = name => new URL(name, import.meta.url);
const read = name => JSON.parse(fs.readFileSync(file(name), 'utf8'));
const sha = name => createHash('sha256').update(fs.readFileSync(file(name))).digest('hex');
const save = (name, value) => fs.writeFileSync(file(name), JSON.stringify(value, null, 2)+'\n', {flag:'wx'});
const lock = read('batch-lock.json');
for (const [name, digest] of Object.entries(lock.files)) assert.equal(sha(name), digest, name);
const manifest = read('proposal-manifest.json');
assert.equal(sha('proposal-manifest.json'), read('proposal-seal.json').manifestSHA256);
for (const [name, digest] of Object.entries(manifest))
    assert.equal(sha('../turn-burden-source-audit/'+name), digest, 'source26/'+name);
const runtime = read('runtime.json');
assert.equal(Object.keys(runtime).length, 280);
for (const [name, digest] of Object.entries(runtime)) assert.equal(sha(name), digest, name);
const recipe = read('recipe.json'), predictions = read('predictions.json');
const original = read('proposal-lock.json');
assert.deepEqual(recipe.segments.map(part => original.fields.map(field => ({field,
    present:Object.hasOwn(part, field), ...(Object.hasOwn(part, field)?{value:part[field]}:{})}))), original.tuples);
assert.deepEqual(recipe.segments.map(part => Array.from(part.moves, c => c.charCodeAt(0))), original.keys);
assert.deepEqual(original.negativeIndexes, [2,3]);
assert.equal(predictions.length, 4);
save('preflight.json', {passed:true, beforeGameImports:true, sourceMembers:Object.keys(manifest).length,
    runtimeFiles:280, runtimeSHA256:sha('runtime.json'), batchLockSHA256:sha('batch-lock.json'),
    recipeSHA256:sha('recipe.json'), keys:recipe.segments.map(p=>p.moves.length), fields:original.fields,
    negativeIndexes:original.negativeIndexes});

const {runSegment} = await import('./js/jsmain.js');
const {InMemoryStorage} = await import('./js/storage.js');
const {ONAMES, OCLASSES} = await import('./js/objects_data.js');
const {A_STR,A_CON,W_ARMG,OBJ_INVENT,ROOM,CORR,STAIRS,NORMAL_SPEED} = await import('./js/const.js');
const {decodeScreen,renderCell} = await import('./frozen/screen-decode.mjs');
const {outputs,hashes,hash,deferred} = await import('./tools/half-damage-reader-observe.mjs');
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

const rows=[];
for (let index=0;index<recipe.segments.length;index++) {
    const part=recipe.segments[index];
    const observed=await ordinary(part,true);
    const plain=await ordinary(part,false);
    let delayed;
    try { delayed={output:await deferred(part),error:null}; }
    catch(e) { delayed={output:null,error:{name:e.name,message:e.message,stack:e.stack}}; }
    const row=analyze(index,observed,plain,delayed);
    rows.push(row);
    save('case-'+index+'.json',row);
    console.log(JSON.stringify({index,producerQualified:row.producerQualified,
        passed:row.checks.filter(c=>c.pass).length,total:row.checks.length,
        skipped:row.skipped.length,hashes:row.hashes}));
}
for (const [name, digest] of Object.entries(runtime)) assert.equal(sha(name),digest,name);
const checks=rows.flatMap(r=>r.checks.map(c=>({index:r.index,...c})));
const counts=kind=>({passed:checks.filter(c=>c.kind===kind&&c.pass).length,total:checks.filter(c=>c.kind===kind).length});
const result={runtimeSHA256:sha('runtime.json'),source:'ordinary JS, C-derived predicates; no native execution',
    cases:rows.length,qualifiedCases:rows.filter(r=>r.producerQualified).length,
    producer:counts('producer'),sourceAssertions:counts('source'),neutrality:counts('neutrality'),
    passed:checks.filter(c=>c.pass).length,total:checks.length,skippedHPAssertions:rows.reduce((n,r)=>n+r.skipped.length,0),
    failures:checks.filter(c=>!c.pass),negativeIndexes:original.negativeIndexes,
    negativeHashes:rows.filter(r=>r.negative).map(r=>({index:r.index,producerQualified:r.producerQualified,hashes:r.hashes})),
    runtimeUnchanged:true};
save('negative-rows.json',rows.filter(r=>r.negative));
save('negative-hashes.json',result.negativeHashes);
save('checks.json',result);
console.log(JSON.stringify(result));
process.exitCode=result.failures.length?1:0;
