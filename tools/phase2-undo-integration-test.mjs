import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {serialize} from 'node:v8';

// phase2/UNDO.md: independent forward observations and exact history checks.
// Run from any working directory. Output is JSON on stdout; no files are written.
const root = new URL('../', import.meta.url);
if (process.argv.length !== 2)
    throw new Error('This test accepts no arguments.');
const hash=v=>createHash('sha256').update(typeof v==='string'||Buffer.isBuffer(v)?v:serialize(v)).digest('hex');
const inputBytes = readFileSync(new URL('tools/phase2/undo-integration-inputs.json', root));
const inputSHA256 = createHash('sha256').update(inputBytes).digest('hex');
assert.equal(inputSHA256, '51fc137589fd16c848e099b3a00a1800c11d665d485ccc5fb631ba890eedba84', 'fixed input bytes');
const input = JSON.parse(inputBytes);
const runtimeFilesSHA256 = Object.fromEntries(["phase2-adapter.mjs", "js/phase2_session.js", "js/livesnap_session.js", "js/livesnap.js", "js/cmd.js", "js/insight.js", "js/allmain.js", "js/do.js", "js/extensions.js", "js/extension-host.js", "js/extension-travel.js"]
    .map(file => [file, createHash('sha256').update(readFileSync(new URL(file, root))).digest('hex')]));
// Exact detached comparison data; resolver functions retain their identity.
// No field, map entry, undefined value or array element is removed.
function exactCopy(value, seen=new Map()) {
    if(value===null||typeof value!=='object')return value;
    if(seen.has(value))return seen.get(value);
    if(ArrayBuffer.isView(value))return value.slice();
    const out=value instanceof Map?new Map():value instanceof Set?new Set():Array.isArray(value)?[]:Object.create(Object.getPrototypeOf(value));
    seen.set(value,out);
    if(value instanceof Map)for(const [k,v]of value)out.set(exactCopy(k,seen),exactCopy(v,seen));
    else if(value instanceof Set)for(const v of value)out.add(exactCopy(v,seen));
    else for(const key of Reflect.ownKeys(value))out[key]=exactCopy(value[key],seen);
    return out;
}
const {createSession}=await import('../phase2-adapter.mjs');
const gstate=await import('../js/gstate.js');
const checks=[],groups=[];
let group;
function diff(a,b,path='$',out=[]) {
    if(Object.is(a,b)||out.length>=6)return out;
    if(a&&b&&typeof a==='object'&&typeof b==='object'&&!(a instanceof Map)&&!(b instanceof Map)) {
        for(const k of new Set([...Object.keys(a),...Object.keys(b)]))diff(a[k],b[k],path+'.'+k,out);
    } else out.push({path,actual:a,expected:b});
    return out;
}
function check(name,a,b) {
    const pass=isDeepStrictEqual(a,b);
    checks.push({group:group.name,name,pass,...(pass?{}:{differences:diff(a,b)})});
}
const text=o=>o.screen.cells.map(r=>r.map(c=>c.ch).join('')).join('\n');
const compact=o=>({hash:hash(o),phase:o.phase,turn:o.turn,rng:o.rng.length,frames:o.animationFrames.length,
    top:o.screen.cells[0].map(c=>c.ch).join('').trimEnd()});
function restored(label,a,b) {
    check(label+' screen',a.screen,b.screen);check(label+' turn',a.turn,b.turn);check(label+' phase',a.phase,b.phase);
    check(label+' RNG empty',a.rng,[]);check(label+' frames empty',a.animationFrames,[]);
}
async function family(name,fn) {
    group={name,observations:[],heldHistoryChecks:0};groups.push(group);
    try{await fn();}catch(e){checks.push({group:name,name:'execution/qualification',pass:false,error:e.stack});}
}
async function launch(config,fn) {
    const {session,observation}=await createSession(config);
    const held=new Map();
    function protect() {
        for(const [point,copy] of held) {
            group.heldHistoryChecks++;
            if(!isDeepStrictEqual(point,copy))check('previous history point remains immutable',point,copy);
        }
        for(const point of session._history)if(!held.has(point))held.set(point,exactCopy(point));
    }
    const type=async keys=>{
        const observations=[];
        for(const key of keys) {
            const o=await session.step(key);observations.push(o);group.observations.push(compact(o));protect();
            if(o.phase==='terminal')break;
        }
        return observations;
    };
    try{protect();return await fn(session,observation,type);}
    finally{try{protect();}finally{await session.close();}}
}
const last=a=>a.at(-1);
async function roundtrip(c) {
    let expected;
    await launch(c.config,async(s,start,type)=>{
        const prefix=await type(c.prefix), origin=last(prefix)||start;
        assert.equal(origin.phase,'command','qualified prefix boundary');
        if(c.hallucinating)check('real hallucination timeout',gstate.game.u.uprops.HALLUC>0,true);
        const moves=[];
        for(const keys of c.moves){const o=await type(keys);assert.equal(last(o).phase,'command','complete move');moves.push(o);}
        expected={start,prefix,origin,moves};
        if(c.counted)check('counted search advances five turns',last(moves[0]).turn-origin.turn,5);
        if(c.hallucinating)check('hallucinated forward output draws RNG',moves.flat().some(o=>o.rng.length>0),true);
    });
    await launch(c.config,async(s,start,type)=>{
        check('independent startup',start,expected.start);
        check('independent producer prefix',await type(c.prefix),expected.prefix);
        for(const [i,keys]of c.moves.entries())check('independent forward move '+i,await type(keys),expected.moves[i]);
        restored('counted undo',last(await type(c.moves.length+'\x1a')),expected.origin);
        restored('counted redo',last(await type('#redo '+c.moves.length+'\r')),last(expected.moves.at(-1)));
        restored('second counted undo',last(await type(c.moves.length+'\x1a')),expected.origin);
        for(const [i,keys]of c.moves.entries())check('replayed complete move '+i,await type(keys),expected.moves[i]);
        check('one branch mark',gstate.game.u.uconduct.reserved1,1);
        restored('redo after branch is no-op',last(await type('#redo\r')),last(expected.moves.at(-1)));
    });
}
for(const c of input.roundtrips)await family(c.name,()=>roundtrip(c));

await family('undo option off/on and saved history',async()=>{
    let beforeOn,final,forward;
    await launch(input.base,async(s,start,type)=>{
        forward=await type(input.optionToggle);check('actual undo option off',gstate.game.iflags.undo,false);
        assert.equal(last(forward).phase,'command');
        const noop=last(await type('#undo\r'));restored('off bare undo',noop,last(forward));
        const invalid=last(await type('#undo 2\r'));
        check('off counted form is unknown',text(invalid).includes('#undo 2: unknown extended command.'),true);
        await type('.');beforeOn=last(await type('.'));
        final=last(await type(input.optionToggle));check('actual undo option on',gstate.game.iflags.undo,true);
        restored('undo enabling move',last(await type('\x1a')),beforeOn);check('saved option restored off',gstate.game.iflags.undo,false);
        restored('off redo does nothing',last(await type('#redo\r')),beforeOn);
    });
});

for(const c of input.cancellations)await family('cancel '+c.name,async()=>{
    let tip,after;
    await launch(c.config,async(s,start,type)=>{
        await type('.');tip=last(await type(c.keys));assert.equal(tip.phase,'command','cancel completes');
        after=last(await type('.'));
        restored('tip cancel joins prior move',last(await type('\x1a')),tip);
        restored('redo after tip cancellation',last(await type(c.redo)),after);
    });
    await launch(c.config,async(s,start,type)=>{
        const old=last(await type('.'));await type('.');
        restored('undo into tail',last(await type('\x1a')),old);
        restored('cancel preserves old boundary',last(await type(c.keys)),old);
        check('cancel restores conduct mark',gstate.game.u.uconduct.reserved1||0,0);
        const redone=last(await type(c.redo));check('redo tail still advances',redone.turn,old.turn+1);
    });
    await launch(c.config,async(s,start,type)=>{
        const root=last(await type(c.keys));await type('.');
        restored('initial cancel becomes root',last(await type('\x1a')),root);
    });
});

for(const c of input.hooks)await family('root hook '+c.name,async()=>{
    await launch(c.config,async(s,start,type)=>{
        const root=last(await type('#'));
        const api=gstate.game.extensionHost.apis.get('history-hook');
        check('root # called exactly once',api.state.get('seen'),['#']);
        if(c.veto) {
            check('veto prevents prompt',root.phase,'command');
            restored('vetoed root is a move',last(await type('\x1a')),start);
            check('undo restores module state',gstate.game.extensionHost.apis.get('history-hook').state.get('seen'),undefined);
        } else {
            check('root admits native prompt',root.phase,'prompt');
            restored('no-op undo restores before root hook',last(await type('undo\r')),start);
            check('root state rolled back on history action',gstate.game.extensionHost.apis.get('history-hook').state.get('seen'),undefined);
            await type('.');await type('\x1a');await type('#\x1b');
            check('canceled branch restores root hook state',gstate.game.extensionHost.apis.get('history-hook').state.get('seen'),undefined);
        }
    });
});

await family('conduct present/past and redo',async()=>{
    await launch(input.conduct,async(s,start,type)=>{
        await type('.');await type('\x1a');const branch=last(await type('\x12'));
        check('branch conduct',gstate.game.u.uconduct.reserved1,1);
        await type('\x1a');check('undo drops conduct',gstate.game.u.uconduct.reserved1||0,0);
        restored('redo restores branch display',last(await type('#redo\r')),branch);
        check('redo restores conduct',gstate.game.u.uconduct.reserved1,1);
        const present=await type('#conduct\r \x1b');
        check('present conduct text',present.some(o=>text(o).includes('You have used undo once.')),true);
        const past=await type('#quit\ry        ');
        check('past conduct text',past.some(o=>text(o).includes('You used undo once.')),true);
        check('actual end game reached',last(past).phase,'terminal');
        group.conductLines=[...present,...past].flatMap(o=>text(o).split('\n').filter(l=>l.includes('used undo'))).map(l=>l.trim());
    });
});

const report={runtimeFilesSHA256,inputSHA256,
    checks:checks.length,passed:checks.filter(c=>c.pass).length,results:checks,groups};
console.log(JSON.stringify(report));
process.exitCode=report.checks===report.passed?0:1;
