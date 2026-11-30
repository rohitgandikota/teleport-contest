// Spec-backed module, ordinary keyboard traversal. This is not supplied Quendor or C evidence.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { createSession, importLivesnap } from '../phase2-adapter.mjs';
import { game } from '../js/gstate.js';
import { OBJ_MIGRATING, In_endgame, MIGR_RANDOM } from '../js/const.js';
import { getRngLog } from '../js/rng.js';
const input=JSON.parse(fs.readFileSync(new URL('stash-portability-inputs.json',import.meta.url)));
const files={'index.mjs':fs.readFileSync(new URL('stash-portability-module.mjs',import.meta.url),'utf8'),
    'module.json':JSON.stringify({id:'stash',version:1,name:'Stash fixture',description:'Documented stash ownership controls',
        defaultEnabled:true,entry:'index.mjs',replaces:'sokoban'})};
const config={...input.config,jsModules:[{id:'stash',entry:'index.mjs',files}]};
const hash=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
const rows=[],observations=[];
let session,observation;
async function check(name,fn){try{await fn();rows.push({name,pass:true});}catch(e){rows.push({name,pass:false,error:e.message});}}
async function keys(chars){for(const k of chars){observation=await session.step(k);observations.push(hash(observation));}}
const state=()=>game.extensionHost.apis.get('stash').state;
const stash=()=>game.level.objects.find(o=>o.o_id===state().get('stash_oid'));
try{
    ({session,observation}=await createSession(config));observations.push(hash(observation));
    await keys(input.enter);
    await check('ordinary menu entry builds declared floor stash once',()=>{
        assert.equal(observation.phase,'command');assert.equal(state().get('builds'),1);
        assert.equal(stash().cobj[0].quan,731);
    });
    if(!rows.at(-1).pass)throw Error('unqualified fixture entry');
    const oid=stash().o_id,address={...game.u.uz},boundary=structuredClone(observation),rng=[...getRngLog()];
    const record=await session.exportLivesnap();
    await check('export has no RNG effects',()=>assert.deepEqual(getRngLog(),rng));
    const forward=await session.step('.');
    const undone=await session.step('\x1a');
    await check('undo preserves native stash oid, contents and complete prior observation',()=>{
        assert.equal(stash().o_id,oid);assert.equal(stash().cobj[0].quan,731);assert.equal(state().get('builds'),1);
        assert.deepEqual(undone,{...boundary,rng:[],animationFrames:[]});
    });
    await keys('#redo\r');
    await check('redo complete forward observation',()=>assert.deepEqual(observation,{...forward,rng:[],animationFrames:[]}));
    await session.close();session=null;
    ({session,observation}=await importLivesnap(record));
    await check('public import restores stash and exact observation without build/RNG',()=>{
        assert.equal(state().get('builds'),1);assert.equal(stash().o_id,oid);assert.deepEqual(getRngLog(),[]);
        assert.deepEqual(observation,{...boundary,rng:[],animationFrames:[]});
    });
    const expected=structuredClone(record);expected.game.manifest.generation=String(BigInt(expected.game.manifest.generation)+1n);
    await check('whole public record reexport exact',async()=>assert.deepEqual(await session.exportLivesnap(),expected));
    await check('post-import continuation exact',async()=>assert.deepEqual(await session.step('.'),forward));
    await keys(input.leave);
    await check('ordinary level travel stores native stash on inactive level',()=>{
        assert.equal(observation.phase,'command');assert.notEqual(game.u.uz.dnum,address.dnum);
        const saved=game.saved_levels.get(`${address.dnum}:${address.dlevel}`);
        assert.equal(saved.kind,'native level');assert.ok(saved.level.objects.some(o=>o.o_id===oid));
    });
    await keys(input.endgame);
    await check('endgame retains actual inactive stash through cant_go_back',()=>{
        assert.equal(observation.phase,'command');assert.ok(In_endgame(game.u.uz));
        const box=game.migrating_objs.find(o=>o.o_id===oid);assert.ok(box);
        assert.equal(box.cobj[0].quan,731);assert.equal(box.timed,0);
        assert.deepEqual([box.where,box.owornmask,box.ox,box.oy,box.omigr_from_dnum,box.omigr_from_dlevel],
            [OBJ_MIGRATING,MIGR_RANDOM,address.dnum,address.dlevel,address.dnum,address.dlevel]);
    });
    const endRecord=await session.exportLivesnap(),endObservation=structuredClone(observation);
    await session.close();session=null;
    ({session,observation}=await importLivesnap(endRecord));
    await check('portable endgame import retains migrating stash and exact observation',()=>{
        assert.ok(game.migrating_objs.some(o=>o.o_id===oid));assert.equal(state().get('builds'),1);
        assert.deepEqual(observation,{...endObservation,rng:[],animationFrames:[]});
    });
}catch(e){rows.push({name:'batch exception',pass:false,error:e.message});}
finally{await session?.close();}
console.log(JSON.stringify({kind:'spec-backed fixture with ordinary keyboard traversal',passed:rows.filter(r=>r.pass).length,
    total:rows.length,rows,observationHashes:observations},null,2));
if(rows.some(r=>!r.pass))process.exitCode=1;
