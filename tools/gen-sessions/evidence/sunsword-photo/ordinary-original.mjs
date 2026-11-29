// One source-only ordinary family. No injected state or runtime instrumentation.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as equal} from 'node:util';
const url=n=>new URL(n,import.meta.url),read=n=>JSON.parse(fs.readFileSync(url(n)));
const sha=n=>createHash('sha256').update(fs.readFileSync(url(n))).digest('hex');
const save=(n,v)=>fs.writeFileSync(url(n),JSON.stringify(v,null,2)+'\n',{flag:'wx'});
const lock=read('batch-lock.json');
for(const [n,h] of Object.entries(lock.files))assert.equal(sha(n),h,n);
const seal=read('source/SEAL.json'),manifest=read('source/MANIFEST.json');
assert.equal(sha('source/SEAL.json'),lock.sourceSealSHA256);
assert.equal(sha('source/MANIFEST.json'),seal.manifestSHA256);
for(const [n,p] of Object.entries(manifest.files))assert.equal(sha('source/'+n),p.sha256,n);
const originalSeal=read('original/SEAL.json'),originalManifest=read('original/MANIFEST.json');
assert.equal(sha('original/SEAL.json'),lock.originalOrdinarySealSHA256);
assert.equal(sha('original/MANIFEST.json'),originalSeal.manifestSHA256);
for(const [n,p] of Object.entries(originalManifest.files))
    if(p.kind!=='directory-link')assert.equal(sha('original/'+n),p.sha256,n);
for(const p of [...read('source/source-ranges.json'),...read('source-pins.json')])
    assert.equal(sha('../../../'+p.path),p.fileSHA256,p.path);
for(const directory of ['previous','menu-source']){
    const s=read(directory+'/SEAL.json'),m=read(directory+'/MANIFEST.json');
    assert.equal(sha(directory+'/SEAL.json'),lock.historySeals[directory]);
    assert.equal(sha(directory+'/MANIFEST.json'),s.manifestSHA256);
    const members=directory==='menu-source'?m:m.files;
    assert.equal(Object.keys(members).length,s.members);
    for(const [n,p] of Object.entries(members))
        if(p.kind!=='directory-link')assert.equal(sha(directory+'/'+n),p.sha256,n);
}
for(const p of read('previous/source-pins.json'))
    assert.equal(sha('../../../'+p.path),p.fileSHA256,p.path);
const derivation=read('input-derivation.json'),previousRecipe=read('previous/recipe.json'),
    menuInput=read('menu-input.json');
assert.equal(sha('menu-input.json'),sha('menu-source/menu-input.json'));
assert.equal(menuInput.start,52);assert.equal(menuInput.keys,34);
for(const [i,s] of read('recipe.json').segments.entries()){
    const base=previousRecipe.segments[i];
    for(const field of derivation.unchangedFields)assert.deepEqual(s[field],base[field]);
    assert.deepEqual(Object.keys(s),Object.keys(base));
    assert.equal(s.moves,base.moves.slice(0,52)+menuInput.insertion+base.moves.slice(52));
}
const runtime=read('runtime.json'),recipe=read('recipe.json'),plans=read('predictions.json'),input=read('input-lock.json');
assert.equal(sha('runtime.json'),'5843e938523d44e94ef7c917661b56f54ebe97ee4dcfc84c93e0a956f3002270');
assert.equal(Object.keys(runtime).length,280);
for(const [n,h] of Object.entries(runtime))assert.equal(sha(n),h,n);
assert.deepEqual(recipe.segments.map(s=>input.fields.map(field=>({field,present:Object.hasOwn(s,field),
    ...(Object.hasOwn(s,field)?{value:s[field]}:{})}))),input.tuples);
assert.deepEqual(recipe.segments.map(s=>Array.from(s.moves,c=>c.charCodeAt(0))),input.keys);
assert.deepEqual(input.negativeIndexes,[1,2]);assert.equal(recipe.segments.length,3);
assert.equal(sha('recipe.json'),input.recipeSHA256);assert.equal(sha('predictions.json'),input.predictionsSHA256);
for(const s of recipe.segments)assert.ok(s.moves.startsWith(input.sharedPrefix));
save('preflight.json',{passed:true,beforeGameplayImports:true,sourceMembers:seal.members,
    sourceSealSHA256:lock.sourceSealSHA256,runtimeSHA256:sha('runtime.json'),runtimeFiles:280,
    exactFiveFields:true,exactKeys:true,keys:input.keys.map(k=>k.length),nativeExecutions:0});
const {runSegment}=await import('./js/jsmain.js');
const {InMemoryStorage}=await import('./js/storage.js');
const {ONAMES}=await import('./js/objects_data.js');
const {PMNAMES}=await import('./js/monst_data.js');
const {ART_SUNSWORD,artifact_records}=await import('./js/artilist_data.js');
const {IN_SIGHT}=await import('./js/const.js');
const {outputs,hashes,hash,deferred}=await import('./tools/half-damage-reader-observe.mjs');
const {decodeScreen,renderCell}=await import('./frozen/screen-decode.mjs');
const object=o=>Object.fromEntries(['o_id','otyp','oartifact','invlet','quan','spe','blessed','cursed',
    'age','ox','oy','owornmask','where','owt','dknown','known'].map(k=>[k,o[k]??null]));
// BEGIN LOCKED PASSIVE OBSERVER
function snapshot(g,step){
    const u=g.u;
    return {step,turn:g.moves,xy:[u.ux,u.uy],level:{...u.uz},hp:u.uhp,hpmax:u.uhpmax,
        mortality:u.umortality??0,form:u.umonnum,baseForm:u.umonster,ulevel:u.ulevel,
        ulevelmax:u.ulevelmax,uexp:u.uexp,urexp:u.urexp,uen:u.uen,uenmax:u.uenmax,
        role:g.urole?.mnum??null,alignment:u.ualign?.type??null,showexp:!!g.flags?.showexp,
        gameover:!!(g.program_state?.gameover||g.program_state_gameover),hunger:u.uhunger,
        intrinsic:{...u.intrinsic},extrinsic:{...u.uprops},blocked:{...u.blocked},
        swallowed:!!u.uswallow,buried:!!u.uburied,underwater:!!u.underwater,
        inWater:!!u.uinwater,trapped:u.utrap??0,multi:g.multi??0,
        inventory:(g.invent||[]).map(object),direction:[u.dx,u.dy,u.dz],
        messageRules:(g.plinemsg_types||[]).map(r=>({type:r.msgtype,pattern:r.pattern,
            compiled:!!r.regex?.re,error:r.regex?.err??null})),
        discovery:Object.fromEntries([['c',ONAMES.POT_GAIN_ENERGY],['d',ONAMES.POT_FULL_HEALING]]
            .map(([letter,type])=>[letter,{type,known:!!g.objects?.[type]?.oc_name_known,
                encountered:!!g.objects?.[type]?.oc_encountered}])),
        potionFlags:{unknown:g.potion_unkn??null,nothing:g.potion_nothing??null},
        bhitpos:g.bhitpos?{...g.bhitpos}:null,notonhead:g.notonhead??null,
        targetVitals:structuredClone(g.mvitals?.[PMNAMES.PM_BLUE_JELLY]??{}),
        lifelist:structuredClone(g.context?.lifelist??{}),
        lightSources:(g.light_sources||[]).map(l=>({type:l.type,id:l.id??null,x:l.x,y:l.y,range:l.range})),
        monsters:(g.level.monsters||[]).map(m=>({id:m.m_id,species:m.mnum,xy:[m.mx,m.my],
            hp:m.mhp,hpmax:m.mhpmax,level:m.m_lev,sleeping:!!m.msleeping,peaceful:!!m.mpeaceful,
            tame:!!m.mtame,invisible:!!m.minvis,hidden:!!m.mundetected,buried:!!m.mburied,
            appearance:m.m_ap_type??0,wormno:m.wormno??0,mtemplit:m.mtemplit??0,
            occupancy:g.level.monAt?.get(`${m.mx},${m.my}`)?.m_id??null,
            viz:g.viz_array?.[m.my]?.[m.mx]??0,lit:g.level.locations?.[m.mx]?.[m.my]?.lit??null,
            inventory:(m.minvent||[]).map(object),data:m.data?{ac:m.data.ac,speed:m.data.mmove,
                mflags1:m.data.mflags1,attacks:structuredClone(m.data.mattk)}:null}))};
}
async function ordinary(part,observe){
    const states=[],previous=Object.getOwnPropertyDescriptor(globalThis,'__step_snapshot');
    let output=null,error=null;
    try{
        if(observe)globalThis.__step_snapshot={step:'*',cb(g,step){
            if(g.u&&g.level)states.push(snapshot(g,step));
        }};
        output=structuredClone(outputs(await runSegment({...part,storage:new InMemoryStorage()})));
    }catch(e){error={name:e.name,message:e.message,stack:e.stack};}
    finally{
        if(previous)Object.defineProperty(globalThis,'__step_snapshot',previous);
        else delete globalThis.__step_snapshot;
    }
    assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis,'__step_snapshot'),previous);
    return {states,output,error};
}
// END LOCKED PASSIVE OBSERVER
// BEGIN LOCKED GENERATION OBSERVATIONS
// Only this probe's snapshot is extended. No game function or field is changed.
const photoSnapshot=snapshot;
snapshot=(g,step)=>({...photoSnapshot(g,step),generation:{
    wizard:!!g.wizard,enabled:!!g.iflags?.debug_mongen,
    present:Object.hasOwn(g.iflags||{},'debug_mongen'),raw:g.iflags?.debug_mongen??null,
    rndmongen:!!g.level?.flags?.rndmongen,demigod:!!g.u?.uevent?.udemigod}});
// END LOCKED GENERATION OBSERVATIONS
const inv=(s,letter)=>s?.inventory.find(o=>o.invlet===letter);
const live=s=>(s?.monsters||[]).filter(m=>m.hp>0);
const target=s=>live(s).find(m=>m.species===PMNAMES.PM_BLUE_JELLY);
const photo=s=>s?.targetVitals.photographed||0;
const count=s=>s?.lifelist.total_photographed||0;
const quantity=(s,letter)=>inv(s,letter)?.quan||0;
const dirs={h:[-1,0],y:[-1,-1],k:[0,-1],u:[1,-1],l:[1,0],n:[1,1],j:[0,1],b:[-1,1]};
function healthy(s){
    const h=s.intrinsic,e=s.extrinsic;
    return s.hp>0&&!s.mortality&&!s.gameover&&s.form===s.baseForm&&s.hunger>0
        &&!h.HHallucination&&!e.HALLUC&&!h.HConfusion&&!h.HStun&&!h.HBlinded&&!e.BLINDED
        &&!s.swallowed&&!s.buried&&!s.underwater&&!s.inWater&&!s.trapped&&s.multi>=0;
}
function targetOK(s,p){
    const t=target(s),q=p.target;
    return t&&live(s).length===1&&t.species===q.species&&t.level===q.level
        &&t.data?.ac===q.ac&&t.data?.speed===q.speed&&equal(t.data?.attacks,q.attacks)
        &&(t.data.mflags1&q.mindlessMask)!==0&&(t.data.mflags1&q.eyelessMask)!==0
        &&!t.inventory.length&&t.peaceful&&!t.tame&&!t.invisible&&!t.hidden&&!t.buried
        &&!t.appearance&&!t.wormno&&t.occupancy===t.id&&!!(t.viz&IN_SIGHT)
        &&Math.max(Math.abs(t.xy[0]-s.xy[0]),Math.abs(t.xy[1]-s.xy[1]))===1;
}
const flashText=t=>t.includes('The flash of light shines on the blue jelly.')
    ||t.includes('The blue jelly is illuminated.');
// BEGIN LOCKED ASSERTIONS
function analyze(index,observed,plain,delayed){
    const p=plans[index],part=recipe.segments[index],states=observed.states,
        byStep=new Map(states.map(s=>[s.step,s])),at=n=>byStep.get(n),
        before=at(p.beforeCreation),entry=at(p.entry),end=at(p.end),checks=[];
    const check=(kind,name,pass,detail)=>checks.push({kind,name,pass:!!pass,
        ...(detail===undefined?{}:{detail})});
    const texts=(observed.output?.screens||[]).map(s=>decodeScreen(s)
        .map(row=>row.map(renderCell).join('').trimEnd()).join('\n'));
    const window=(a,b)=>texts.slice(a,b+1).join('\n');
    check('producer','all input boundaries and ordered RNG slices',observed.output
        &&observed.output.screens.length===part.moves.length+1
        &&equal(observed.output.slices.flat(),observed.output.calls));
    check('producer','no observed/plain/deferred error',!observed.error&&!plain.error&&!delayed.error,
        {observed:observed.error,plain:plain.error,deferred:delayed.error});
    check('producer','all observed steps healthy, human and unimpaired',states.length>0&&states.every(healthy),
        states.filter(s=>!healthy(s)).map(s=>({step:s.step,hp:s.hp,mortality:s.mortality,gameover:s.gameover})));
    check('producer','actual Tourist level30 and locked initial XP',before
        &&(before.role==='PM_TOURIST'||before.role===PMNAMES.PM_TOURIST)
        &&before.ulevel===30&&before.ulevelmax===30&&before.uexp===p.initialXP
        &&before.uenmax>=30&&before.showexp&&equal(before.level,{dnum:0,dlevel:1}));
    check('producer','real camera a twenty charges',inv(before,'a')?.otyp===ONAMES.EXPENSIVE_CAMERA
        &&inv(before,'a').quan===1&&inv(before,'a').spe===20&&!inv(before,'a').cursed);
    check('producer','actual Sunsword b and BLINDING_RAY property',inv(before,'b')?.otyp===ONAMES.LONG_SWORD
        &&inv(before,'b').oartifact===ART_SUNSWORD&&ART_SUNSWORD===20
        &&inv(before,'b').quan===1&&artifact_records[ART_SUNSWORD].inv_prop==='BLINDING_RAY');
    check('producer','real blessed energy c and healing d stacks',inv(before,'c')?.otyp===ONAMES.POT_GAIN_ENERGY
        &&inv(before,'c').blessed&&!inv(before,'c').cursed&&quantity(before,'c')===24
        &&inv(before,'d')?.otyp===ONAMES.POT_FULL_HEALING&&inv(before,'d').blessed
        &&!inv(before,'d').cursed&&quantity(before,'d')===8);
    check('producer','actual genocide star removed all initial monsters',states.some(s=>s.inventory.some(
        o=>o.otyp===ONAMES.SCR_GENOCIDE&&o.invlet==='e'&&o.blessed))
        &&texts.some(t=>/Eliminated \d+ monsters?\./.test(t))&&live(before).length===0
        &&before&&!before.inventory.some(o=>o.otyp===ONAMES.SCR_GENOCIDE));
    check('producer','clean species photo history before creation',before&&!photo(before)
        &&!(before.targetVitals.seen_close||0));
    check('producer','actual sleeping peaceful adjacent level6 jelly',targetOK(entry,p)&&target(entry).sleeping);
    const active=states.filter(s=>s.step>=p.entry);
    check('producer','sole target remains alive stationary visible and peaceful',active.length>0
        &&active.every(s=>targetOK(s,p)&&equal(s.xy,entry.xy)&&equal(s.level,entry.level)
            &&target(s).id===target(entry).id&&equal(target(s).xy,target(entry).xy)
            &&target(s).hp===target(entry).hp&&s.ulevel===30));
    const phases=p.phases.map(phase=>{
        for(const [n,q] of phase.quaffs.entries()){
            const a=at(q.before),b=at(q.after);
            check('producer',`phase${phase.index} real quaff${n} consumes one ${q.letter}`,
                a&&b&&quantity(b,q.letter)===quantity(a,q.letter)-1&&b.turn>a.turn);
            check('producer',`phase${phase.index} quaff${n} source effect`,a&&b&&(q.letter==='d'
                ?b.hp===b.hpmax&&b.hpmax>=a.hpmax
                :b.uenmax-a.uenmax>=3&&b.uenmax-a.uenmax<=18
                 &&b.uen>=Math.min(a.uen+9,b.uenmax)));
        }
        const a=at(phase.actionBefore),selected=at(phase.directionPrompt),b=at(phase.after),t=target(a);
        const delta=t&&a?[t.xy[0]-a.xy[0],t.xy[1]-a.xy[1]]:null;
        const aims=phase.direction!==null&&equal(delta,dirs[phase.direction]);
        const feedback=window(phase.directionConsumed,phase.after);
        check('producer',`phase${phase.index} actual direction prompt`,texts[phase.directionPrompt]?.includes('In what direction?'));
        check('producer',`phase${phase.index} real power available`,a&&a.uen>=25);
        if(index!==1){
            const ready=a&&inv(a,'b')?.age<=a.turn;
            check('producer',`phase${phase.index} actual artifact cost before direction`,a&&selected
                &&(ready?inv(selected,'b')?.age>selected.turn&&selected.uen===a.uen
                    :inv(selected,'b')?.age===inv(a,'b').age&&selected.uen===a.uen-25));
        }
        check('producer',`phase${phase.index} action time and camera charge`,a&&b&&equal(a.xy,b.xy)
            &&(index===2?b.turn===a.turn:b.turn>a.turn)
            &&inv(b,'a')?.spe===(index===1?19-phase.index:20));
        if(index===2)check('producer',`phase${phase.index} real direction cancellation`,
            feedback.includes('Never mind.')&&!flashText(feedback)&&b&&inv(b,'b')?.age===b.turn);
        if(aims)check('producer',`phase${phase.index} independently proved target hit`,b&&t
            &&flashText(feedback)&&equal(b.bhitpos,{x:t.xy[0],y:t.xy[1]})&&!b.notonhead
            &&inv(b,index===1?'a':'b')?.ox===b.xy[0]&&inv(b,index===1?'a':'b')?.oy===b.xy[1]);
        return {...phase,aimsAtTarget:aims,hitFeedback:flashText(feedback),
            turns:a&&b?[a.turn,b.turn]:null,power:a&&selected&&b?[a.uen,selected.uen,b.uen]:null,
            age:a&&selected&&b?[inv(a,'b')?.age,inv(selected,'b')?.age,inv(b,'b')?.age]:null,
            feedback:[...new Set(texts.slice(phase.actionBefore,phase.after+1).map(t=>t.split('\n').slice(0,2).join('\n')))]};
    });
    check('producer','fixed sweep contains exactly one actual target direction',index===2
        ?phases.every(q=>!q.aimsAtTarget&&!q.hitFeedback):phases.filter(q=>q.aimsAtTarget).length===1);
    check('producer','all32 real potions consumed',end&&quantity(end,'c')===0&&quantity(end,'d')===0);
    const qualified=checks.every(c=>c.pass),expected=p.CSourcePrediction;
    for(const [name,actual,wanted] of [
        ['C non-camera does not photograph',photo(end),expected.photographed],
        ['C photograph counter',count(end)-count(before),expected.photoIncrement],
        ['C experience delta',end?.uexp-before?.uexp,expected.xpIncrement],
        ['C score delta',end?.urexp-before?.urexp,expected.scoreIncrement],
        ['C level unchanged',end?.ulevel,expected.level],
        ['C camera charges',inv(end,'a')?.spe,expected.cameraCharges],
        ['C adjacent seen-close flag',end?.targetVitals.seen_close||0,expected.seenClose]]){
        check('source',name,equal(actual,wanted),{actual:actual??null,expected:wanted,producerQualified:qualified});
    }
    check('neutrality','observed equals plain all5 streams',observed.output&&plain.output&&equal(observed.output,plain.output));
    check('neutrality','plain equals deferred pending EOF all5 streams',plain.output&&delayed.output&&equal(plain.output,delayed.output));
    const selectedSteps=new Set([0,...Object.values(p.stages),p.beforeCreation,p.entry,p.end,
        ...p.phases.flatMap(q=>[q.before,q.actionBefore,q.directionPrompt,q.after,...q.quaffs.map(x=>x.after)])]);
    const transitions=active.filter((s,i)=>!i||s.uexp!==active[i-1].uexp||photo(s)!==photo(active[i-1]));
    return {index,name:part.name,negative:p.negative,producerQualified:qualified,checks,
        hashes:observed.output?hashes(observed.output):null,plainHashes:plain.output?hashes(plain.output):null,
        deferredHashes:delayed.output?hashes(delayed.output):null,
        observedStates:states.length,statesSHA256:hash(states),
        checkpoints:states.filter(s=>selectedSteps.has(s.step)),photoXPTransitions:transitions,
        setup:before??null,entry:entry??null,end:end??null,phases,
        health:{minHP:states.length?Math.min(...states.map(s=>s.hp)):null,failures:states.filter(s=>!healthy(s)).map(s=>s.step)},
        boundaries:observed.output?.screens.length??0,calls:observed.output?.calls.length??0,
        frames:observed.output?.frames.reduce((n,a)=>n+a.length,0)??0,
        finalStatus:texts.at(-1)?.split('\n').slice(-3)??[],
        separateLightCleanupDiagnostic:{maxNullObjectSources:Math.max(0,...states.map(s=>s.lightSources.filter(l=>l.id===null).length)),
            finalSources:end?.lightSources??[],finalMonsterTemporaryLight:target(end)?.mtemplit??null,
            assertedClosed:false,nativeVisualEffectUnverified:true},nativeExecutions:0};
}
// END LOCKED ASSERTIONS
// BEGIN LOCKED MESSAGE PREREQUISITES
function addMessageChecks(row,observed){
    const states=observed.states,p=plans[row.index],byStep=new Map(states.map(s=>[s.step,s])),
        at=n=>byStep.get(n),check=(name,pass,detail)=>row.checks.push({kind:'prerequisite',name,
            pass:!!pass,...(detail===undefined?{}:{detail})});
    const wanted=[{type:2,pattern:'^You are blasted by',compiled:true,error:0},
        {type:2,pattern:'^You feel drained',compiled:true,error:0}];
    check('actual two configured hide rules remain active',states.length>0
        &&states.every(s=>equal(s.messageRules,wanted)));
    const texts=(observed.output?.screens||[]).map(s=>decodeScreen(s)
        .map(r=>r.map(renderCell).join('').trimEnd()).join('\n'));
    check('only authorized touch and cost feedback absent',texts.length>0
        &&texts.every(t=>!t.includes('You are blasted by')&&!t.includes('You feel drained')));
    const first=p.phases[0].quaffs;
    row.discoveryEvidence=[];
    for(const q of [first[0],first[1]]){
        const a=at(q.before),b=at(q.after),letter=q.letter;
        check(`first ${letter} visible potion type actually unknown`,a&&inv(a,letter)?.dknown
            &&a.discovery[letter].known===false);
        check(`first ${letter} effect identifies type`,b&&b.discovery[letter].known===true
            &&b.discovery[letter].encountered===true
            &&b.potionFlags.unknown===0&&b.potionFlags.nothing===0);
        check(`first ${letter} grants10 score and0 XP`,a&&b
            &&b.urexp-a.urexp===10&&b.uexp===a.uexp);
        row.discoveryEvidence.push({letter,before:a?{step:a.step,discovery:a.discovery[letter],
            dknown:inv(a,letter)?.dknown,uexp:a.uexp,urexp:a.urexp}:null,
            after:b?{step:b.step,discovery:b.discovery[letter],flags:b.potionFlags,
                uexp:b.uexp,urexp:b.urexp}:null});
    }
    const later=p.phases.flatMap(q=>q.quaffs).filter(q=>q!==first[0]&&q!==first[1]);
    check('later known-type quaffs grant no extra score or XP',later.every(q=>{
        const a=at(q.before),b=at(q.after);
        return a&&b&&a.discovery[q.letter].known&&b.discovery[q.letter].known
            &&a.urexp===b.urexp&&a.uexp===b.uexp;
    }));
    const entry=at(p.entry),ready=at(p.phases[0].actionBefore);
    check('identification20 precedes rays independently of photo',entry&&ready
        &&ready.urexp-entry.urexp===20&&ready.uexp===entry.uexp
        &&photo(ready)===0&&count(ready)===count(entry));
    row.hiddenEffects=p.phases.map(q=>{
        const a=at(q.actionBefore),b=at(q.directionPrompt);
        return {phase:q.index,before:a?{hp:a.hp,power:a.uen,turn:a.turn,age:inv(a,'b')?.age}:null,
            atDirection:b?{hp:b.hp,power:b.uen,turn:b.turn,age:inv(b,'b')?.age}:null};
    });
    if(row.index!==1)check('hidden touch retains source-bounded HP effect',row.hiddenEffects.every(e=>{
        if(!e.before||!e.atDirection)return false;
        const damage=e.before.hp-e.atDirection.hp;
        return damage===0||(damage>=4&&damage<=16);
    }));
    row.originalProducerQualified=row.producerQualified;
    row.messagePrerequisitesQualified=row.checks.filter(c=>c.kind==='prerequisite').every(c=>c.pass);
    row.producerQualified&&=row.messagePrerequisitesQualified;
}
// END LOCKED MESSAGE PREREQUISITES
// BEGIN LOCKED MENU PREREQUISITES
function addMenuChecks(row,observed){
    const p=plans[row.index],states=observed.states,byStep=new Map(states.map(s=>[s.step,s])),
        at=n=>byStep.get(n),start=at(menuInput.start),end=at(menuInput.end),
        check=(name,pass)=>row.checks.push({kind:'menu',name,pass:!!pass});
    const menuTexts=(observed.output?.screens||[]).slice(menuInput.start,menuInput.end+1)
        .map((screen,n)=>({step:menuInput.start+n,lines:decodeScreen(screen)
            .map(r=>r.map(renderCell).join('').trimEnd())}));
    const contains=text=>menuTexts.some(s=>s.lines.some(line=>line.includes(text)));
    check('actual full options menu and named search',
        contains('Booleans (selecting will toggle value):')&&contains('Search for:')
        &&contains('debug_mongen'));
    check('actual wizard menu false through search then true at commit',start&&end
        &&start.generation.wizard&&start.generation.enabled===false
        &&at(menuInput.searchAcceptedBoundary)?.generation.enabled===false
        &&at(menuInput.commitBoundary)?.generation.enabled===true&&end.generation.enabled===true
        &&contains("'debug_mongen' option toggled on."));
    const menuStates=states.filter(s=>s.step>=menuInput.start&&s.step<=menuInput.end);
    check('real level30 menu takes no world turns',start&&end&&start.ulevel===30
        &&menuStates.length===menuInput.keys+1
        &&menuStates.every(s=>s.turn===start.turn&&s.ulevel===30));
    check('real Ctrl-G temporarily permits creation then restores suppression',
        at(p.beforeCreation)?.generation.enabled===true
        &&at(p.beforeCreation+1)?.generation.enabled===false
        &&at(p.entry)?.generation.enabled===true&&targetOK(at(p.entry),p));
    const active=states.filter(s=>s.step>=p.entry);
    check('suppression remains active throughout the complete unchanged target window',
        active.length>0&&active.every(s=>s.generation.enabled&&s.generation.wizard
            &&s.generation.rndmongen));
    const checkpoints=[menuInput.start,menuInput.commandEnterIndex+1,
        menuInput.searchKeyIndex+1,menuInput.searchAcceptedBoundary,menuInput.commitBoundary,
        menuInput.end,p.beforeCreation,p.beforeCreation+1,p.entry];
    row.menuProof={input:menuInput,states:checkpoints.map(step=>{
        const s=at(step);return s?{step,turn:s.turn,ulevel:s.ulevel,generation:s.generation}:null;
    }),snippets:menuTexts.map(s=>({step:s.step,lines:s.lines.map((text,y)=>({y,text}))
        .filter(r=>/Booleans \(selecting|Search for:|debug_mongen|Set what options/.test(r.text))}))
        .filter(s=>s.lines.length)};
    row.menuPrerequisitesQualified=row.checks.filter(c=>c.kind==='menu').every(c=>c.pass);
    row.producerQualified&&=row.menuPrerequisitesQualified;
}
// END LOCKED MENU PREREQUISITES
const rows=[];
for(const [index,part] of recipe.segments.entries()){
    const observed=await ordinary(part,true),plain=await ordinary(part,false);
    let delayed;
    try{delayed={output:await deferred(part),error:null};}
    catch(e){delayed={output:null,error:{name:e.name,message:e.message,stack:e.stack}};}
    const row=analyze(index,observed,plain,delayed);addMessageChecks(row,observed);addMenuChecks(row,observed);save(`case-${index}.json`,row);rows.push(row);
    console.log(JSON.stringify({index,qualified:row.producerQualified,passed:row.checks.filter(c=>c.pass).length,
        total:row.checks.length,failures:row.checks.filter(c=>!c.pass).map(c=>({kind:c.kind,name:c.name,detail:c.detail}))}));
}
for(const [n,h] of Object.entries(runtime))assert.equal(sha(n),h,n);
const all=rows.flatMap(r=>r.checks.map(c=>({index:r.index,...c}))),countKind=k=>({
    passed:all.filter(c=>c.kind===k&&c.pass).length,total:all.filter(c=>c.kind===k).length});
save('negative-hashes.json',rows.filter(r=>r.negative).map(r=>({index:r.index,name:r.name,hashes:r.hashes})));
save('case-hashes.json',rows.map(r=>({index:r.index,name:r.name,caseSHA256:sha(`case-${r.index}.json`),
    statesSHA256:r.statesSHA256,hashes:r.hashes,negative:r.negative})));
const summary={cases:3,qualifiedCases:rows.filter(r=>r.producerQualified).length,producer:countKind('producer'),
    source:countKind('source'),neutrality:countKind('neutrality'),prerequisite:countKind('prerequisite'),menu:countKind('menu'),passed:all.filter(c=>c.pass).length,
    total:all.length,failures:all.filter(c=>!c.pass),runtimeSHA256:sha('runtime.json'),
    originalAssertionBodyUnchanged:true,gameplayBatches:1,observedPlainDeferredRuns:9,
    nativeExecutions:0,runtimeEdits:0,negativeIndexes:[1,2],negativeHashes:10,
    sourceClaimsRequireQualifiedProducer:true};
save('checks.json',summary);console.log(JSON.stringify(summary));
process.exitCode=summary.failures.length||summary.qualifiedCases!==3?1:0;
