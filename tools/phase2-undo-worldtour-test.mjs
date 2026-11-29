import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';

const packet=new URL('../',import.meta.url);
const sha=b=>createHash('sha256').update(b).digest('hex');
const hash=v=>sha(JSON.stringify(v));
const inputBytes=readFileSync(new URL('tools/phase2/undo-worldtour-inputs.json',packet));
assert.equal(sha(inputBytes),'4b2afbbea80abd12ed3e34f49544c0cb056a231fa8e8f6a9d094ebce5696258b','fixed original world-tour prefix');
const input=JSON.parse(inputBytes);
assert.equal(input.tuple.moves.length,200);
const {createSession}=await import('../phase2-adapter.mjs');
const gstate=await import('../js/gstate.js');
const {moves,...config}=input.tuple;
const results=[],points=[],observations=[],boundaries=[],exports=[];
let session,ordinal=-1,currentOrdinal=-1,lastLevel=null,consumed=0;
const report={sentinels:[],runtimeSHA256:sha(readFileSync(new URL('js/phase2_session.js',packet))),
    inputSHA256:sha(inputBytes),node:process.version,
    sourceKeyBudget:200,points:[],exports,results};
function differences(a,b,path='$',out=[]) {
    if(Object.is(a,b)||out.length>=12)return out;
    if(a&&b&&typeof a==='object'&&typeof b==='object') {
        for(const k of new Set([...Object.keys(a),...Object.keys(b)]))differences(a[k],b[k],path+'.'+k,out);
    } else {
        const diagnostic=v=>typeof v==='string'&&v.length>240?{length:v.length,sha256:sha(v),prefix:v.slice(0,120)}:v;
        out.push({path,actual:diagnostic(a),expected:diagnostic(b)});
    }
    return out;
}
function check(name,a,b) {
    const pass=isDeepStrictEqual(a,b);
    results.push({name,pass,...(pass?{}:{differences:differences(a,b)})});
}
function restoreObservation(name,o,expected) {
    check(name+' screen',o.screen,expected.screen);check(name+' phase',o.phase,expected.phase);
    check(name+' turn',o.turn,expected.turn);check(name+' no RNG',o.rng,[]);
    check(name+' no frames',o.animationFrames,[]);
}
function owners(parts,current) {
    const objects=new Map(),objectPart=new Map(),levels=[];
    for(const [part,record]of Object.entries(parts))for(const [id,o]of Object.entries(record.entities?.objects||{})) {
        assert(!objects.has(id),'globally unique object identity');objects.set(id,o);objectPart.set(id,part);
    }
    const timers=parts.global.entities.timers,queue=parts.global.scheduler.timerQueue??[],attached=new Map(),timerRows=[];
    assert.equal(new Set(queue).size,queue.length,'timer queue unique');
    assert.deepEqual([...queue].sort(),Object.keys(timers).sort(),'queue contains every timer');
    for(const id of queue) {
        const t=timers[id];let part;
        if(t.kind==='object') {
            const [prefix,tail]=t.target.$ref.split('#');part=prefix||'global';
            const objectId=tail.split('/').at(-1);
            assert.equal(objectPart.get(objectId),part,'timer reference owning part');
            attached.set(objectId,(attached.get(objectId)||0)+1);
        } else part=t.target.level;
        assert(parts[part],'timer owns an encoded part');
        timerRows.push({id,part,inactive:part!=='global'&&part!==current,record:t});
    }
    for(const [id,o]of objects) {
        assert.equal(o.timersAttached,attached.get(id)||0,id+' attached timer count');
        const part=objectPart.get(id),doc=parts[part],kind=o.placement.kind;
        let index;
        if(kind==='floor')index=doc.ordering.floorObjects??[];
        else if(kind==='buried')index=doc.ordering.buriedObjects??[];
        else if(kind==='hero-inventory')index=parts.global.hero.inventory;
        else if(kind==='contained') {
            const [prefix,tail]=o.placement.container.$ref.split('#');
            const containerPart=prefix||part;const containerId=tail.split('/').at(-1);
            assert.equal(objectPart.get(containerId),containerPart);index=objects.get(containerId).contents;
        } else if(kind==='monster-inventory') {
            const [prefix,tail]=o.placement.monster.$ref.split('#');
            index=parts[prefix||part].entities.monsters[tail.split('/').at(-1)].inventory;
        }
        if(index)assert.equal(index.filter(x=>x===id).length,1,id+' exact active ownership index');
    }
    for(const [id,doc]of Object.entries(parts))if(doc.format==='nethack-livesnap-level-1') {
        levels.push({id,inactive:id!==current,objects:Object.keys(doc.entities.objects).length,
            monsters:Object.keys(doc.entities.monsters).length,floorObjects:(doc.ordering.floorObjects??[]).length,
            buriedObjects:(doc.ordering.buriedObjects??[]).length,objectsSHA256:hash(doc.entities.objects),
            orderingSHA256:hash(doc.ordering),partSHA256:hash(doc)});
    }
    return {objectCount:objects.size,levels,timers:timerRows,timerQueueSHA256:hash(queue),
        inactiveObjects:levels.filter(l=>l.inactive).reduce((n,l)=>n+l.objects,0),
        inactiveTimers:timerRows.filter(t=>t.inactive).length};
}
function memorySentinels() {
    const g = gstate.game;
    const active = g.u.uz.dnum === 1 && g.u.uz.dlevel === 22;
    const stored = g.saved_levels?.get('1:22');
    const level = active ? g.level : stored?.kind === 'native level' ? stored.level : stored;
    if (!level) return { active, present: false };
    const counts = {}, sample = [];
    for (let y = 0; y < 21; y++) for (let x = 0; x < 80; x++) {
        const loc = level.locations[x][y], cell = loc.remembered_glyph;
        const kind = cell === undefined ? 'undefined' : cell === null ? 'null' : cell.glyph?.kind ?? 'other';
        counts[kind] = (counts[kind] || 0) + 1;
        if (y === 0 && x < 6) sample.push({ x, y, own: Object.hasOwn(loc, 'remembered_glyph'), kind,
            ...(cell?.glyph?.glyphnum === undefined ? {} : { glyphnum: cell.glyph.glyphnum }) });
    }
    return { active, present: true, format: active ? 'active' : stored.kind ?? 'saved legacy', counts, sample };
}

async function capture(label) {
    const before=memorySentinels();
    const record=await session.exportLivesnap();
    report.sentinels.push({label,before,after:memorySentinels()});
    const bytes=Buffer.byteLength(JSON.stringify(record));
    assert(bytes<input.publicSnapshotLimitBytes,'public record below 32 MiB');
    const parts=record.game.parts,current=record.game.manifest.currentLevel;
    const summary={label,bytes,current,partsSHA256:hash(parts),owners:owners(parts,current)};
    exports.push(summary);
    return {parts,summary};
}
async function history(action,target) {
    const distance=Math.abs(currentOrdinal-target.ordinal);
    assert(distance>0&&distance<=100,'retained history distance');
    const keys=action==='undo'?String(distance)+'\x1a':'#redo '+distance+'\r';
    let out;
    for(const key of keys)out=await session.step(key);
    restoreObservation(action+' point '+target.ordinal,out,target.observation);
    currentOrdinal=target.ordinal;
    const restored=await capture(action+'-'+target.ordinal);
    check(action+' complete public parts '+target.ordinal,restored.parts,target.parts);
    check(action+' exact public parts bytes '+target.ordinal,JSON.stringify(restored.parts),JSON.stringify(target.parts));
    return out;
}
async function continuation(label,from,to) {
    const observationsHash=createHash('sha256');
    for(let i=from.keyCount;i<to.keyCount;i++) {
        const o=await session.step(moves[i]);observationsHash.update(JSON.stringify(o));
        check(label+' original observation at key '+(i+1),o,observations[i+1]);
    }
    currentOrdinal=to.ordinal;
    const captured=await capture(label);
    report[label]={keys:to.keyCount-from.keyCount,observationsSHA256:observationsHash.digest('hex'),
        partsSHA256:captured.summary.partsSHA256};
    return captured;
}
const started=performance.now();
try {
    const launched=await createSession(config);session=launched.session;
    let o=launched.observation;observations.push(structuredClone(o));
    if(o.phase==='command'){ordinal=0;lastLevel=hash(gstate.game.u.uz);}
    for(let i=0;i<moves.length;i++) {
        o=await session.step(moves[i]);consumed=i+1;observations.push(structuredClone(o));
        if(o.phase==='command') {
            ordinal++;
            const nativeLevel=structuredClone(gstate.game.u.uz),key=hash(nativeLevel);
            const saved=session._history[session._historyIndex],count=saved.state.levels.size;
            boundaries.push({keyCount:consumed,ordinal,level:nativeLevel,retainedLevels:count,turn:o.turn});
            if(key!==lastLevel&&lastLevel!==null&&input.checkpoints.levelCounts.includes(count)&&!points.some(p=>p.levels===count)) {
                const captured=await capture('forward-'+count+'-levels');
                const point={keyCount:consumed,ordinal,levels:count,observation:structuredClone(o),parts:captured.parts};
                points.push(point);report.points.push({keyCount:consumed,ordinal,levels:count,
                    nativeLevel,turn:o.turn,observationSHA256:hash(o),partsSHA256:captured.summary.partsSHA256});
                console.log(JSON.stringify({checkpoint:report.points.at(-1),bytes:captured.summary.bytes,
                    inactiveObjects:captured.summary.owners.inactiveObjects,inactiveTimers:captured.summary.owners.inactiveTimers}));
            }
            lastLevel=key;
        }
        if(consumed%50===0)console.log(JSON.stringify({forwardKeys:consumed,seconds:(performance.now()-started)/1000,memory:process.memoryUsage().heapUsed}));
    }
    assert.equal(o.phase,'command','exact 200-key endpoint is a command boundary');
    assert.deepEqual(points.map(p=>p.levels),[3,5,7],'all three real travel checkpoints');
    check('seven retained levels at key 200',session._history[session._historyIndex].state.levels.size,7);
    check('inactive objects present at all held points',exports.every(e=>e.owners.inactiveObjects>0),true);
    check('actual inactive timer witness',exports.some(e=>e.owners.inactiveTimers>0),true);
    currentOrdinal=ordinal;
    await history('undo',points[0]);await history('redo',points[1]);await history('redo',points[2]);
    await history('undo',points[0]);await history('redo',points[1]);
    const afterRedo=await continuation('continuationAfterRedo',points[1],points[2]);
    await history('undo',points[1]);
    const afterUndo=await continuation('continuationAfterUndo',points[1],points[2]);
    check('both real continuations complete public parts',afterUndo.parts,afterRedo.parts);
    check('both real continuations exact public bytes',JSON.stringify(afterUndo.parts),JSON.stringify(afterRedo.parts));
    const branchDiff=differences(afterRedo.parts,points[2].parts);
    report.branchDifferenceFromForward=branchDiff;
    check('sole specified branch conduct difference',branchDiff,[{path:'$.global.hero.conduct.reserved1',
        actual:points[2].parts.global.hero.conduct.reserved1+1,expected:points[2].parts.global.hero.conduct.reserved1}]);
    check('both continuations observation traces equal',report.continuationAfterRedo.observationsSHA256,report.continuationAfterUndo.observationsSHA256);
} catch(error) {
    results.push({name:'execution or qualification',pass:false,error:error.stack,consumed});
} finally {
    await session?.close();
    Object.assign(report,{consumed,commandBoundaries:boundaries,checks:results.length,
        passed:results.filter(r=>r.pass).length,seconds:(performance.now()-started)/1000,
        memory:process.memoryUsage(),forwardObservationTraceSHA256:hash(observations)});
    console.log(JSON.stringify({consumed,checks:report.checks,passed:report.passed,
        seconds:report.seconds,failures:results.filter(r=>!r.pass)}));
}
process.exitCode=report.checks===report.passed?0:1;
