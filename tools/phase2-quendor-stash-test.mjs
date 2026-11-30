// Source-derived walking route across the White House arrival exclusion.
// Uses supplied Quendor and public controls; not an original C recording.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { createSession, importLivesnap } from '../phase2-adapter.mjs';
import { game } from '../js/gstate.js';
import { getRngLog } from '../js/rng.js';
import { OBJ_MIGRATING, MIGR_RANDOM, In_endgame } from '../js/const.js';
const source = new URL('../phase2/extensions/quendor/', import.meta.url);
const files = Object.fromEntries(fs.readdirSync(source, { recursive:true })
    .filter(name => name.endsWith('.mjs') || name === 'module.json')
    .map(name => [name, fs.readFileSync(new URL(name, source), 'utf8')]));
const input = JSON.parse(fs.readFileSync(new URL('quendor-stash-inputs.json',import.meta.url)));
const digest = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const rows=[], checkpoints=[];
async function check(name,fn){try{await fn();rows.push({name,pass:true});}catch(e){rows.push({name,pass:false,error:e.message});}}
const currentStash = () => game.level.objects.find(o=>o.o_id===game.extensionHost?.apis.get('quendor').state.get('trophy_case'));
let session, observation;
try {
    ({session,observation}=await createSession({...input.config,jsModules:[{id:'quendor',entry:'index.mjs',files}]}));
    const hashes=[digest(observation)];
    for(const [i,key] of input.keys.entries()) {
        observation=await session.step(key);hashes.push(digest(observation));
        if([16,20,input.keys.length-1].includes(i))checkpoints.push({index:i,phase:observation.phase,level:{...game.u.uz},
            x:game.u.ux,y:game.u.uy,state:game.extensionHost?.apis.get('quendor').state.get('trophy_case')??null,
            floor:game.level.objectsAt(game.u.ux,game.u.uy).map(o=>({oid:o.o_id,known:o.cknown,contents:o.cobj?.length??0})),
            text:observation.screen.cells[0].map(c=>c.ch).join('')});
    }
    await check('ordinary keyboard reaches white-house trophy and records actual loot oid',()=>{
        assert.equal(observation.phase,'command');assert.equal(game.extensionHost.apis.get('quendor').hero().level,'white-house');
        assert.deepEqual([game.u.ux,game.u.uy],[36,13]);assert.ok(currentStash()?.cobj?.length);
    });
    if(!rows.at(-1).pass)throw Error('unqualified fixed producer; stop without adapting inputs');
    const oid=currentStash().o_id, address={...game.u.uz}, boundary=structuredClone(observation), before=[...getRngLog()];
    const record=await session.exportLivesnap();
    await check('save is RNG neutral',()=>assert.deepEqual(getRngLog(),before));
    const following=[];for(const key of input.continuation)following.push(await session.step(key));
    await session.step('\x1a');
    await check('undo retains native stash and module-state oid',()=>{
        assert.equal(currentStash().o_id,oid);assert.deepEqual(game.u.uz,address);
    });
    for(const key of '#redo\r')observation=await session.step(key);
    await check('redo restores full forward observation',()=>assert.deepEqual(observation,{...following.at(-1),rng:[],animationFrames:[]}));
    await session.close();session=null;
    ({session,observation}=await importLivesnap(record));
    await check('import restores complete observation and stash without RNG',()=>{
        assert.deepEqual(observation,{...boundary,rng:[],animationFrames:[]});assert.deepEqual(getRngLog(),[]);
        assert.equal(currentStash().o_id,oid);
    });
    const expected=structuredClone(record);expected.game.manifest.generation=String(BigInt(expected.game.manifest.generation)+1n);
    await check('portable stash reexport retains every field',async()=>assert.deepEqual(await session.exportLivesnap(),expected));
    for(const [i,key] of input.continuation.entries())
        await check(`post-import continuation ${i}`,async()=>assert.deepEqual(await session.step(key),following[i]));
    for(const key of input.endTravelKeys)observation=await session.step(key);
    await check('real Amulet and level teleport enter endgame',()=>{
        assert.ok(game.u.uhave.amulet);assert.ok(In_endgame(game.u.uz));assert.equal(observation.phase,'command');
    });
    await check('ordinary inactive stash survives endgame disposal at original destination',()=>{
        const box=game.migrating_objs.find(o=>o.o_id===oid);assert.ok(box);
        assert.deepEqual([box.where,box.owornmask,box.ox,box.oy,box.omigr_from_dnum,box.omigr_from_dlevel],
            [OBJ_MIGRATING,MIGR_RANDOM,address.dnum,address.dlevel,address.dnum,address.dlevel]);
        assert.ok(box.cobj.length);assert.equal(game.level.objects.some(o=>o.o_id===oid),false);
    });
    const endRecord=await session.exportLivesnap(), endBoundary=structuredClone(observation);
    await session.close();session=null;
    ({session,observation}=await importLivesnap(endRecord));
    await check('endgame portable import retains migrating stash and complete display',()=>{
        assert.ok(game.migrating_objs.some(o=>o.o_id===oid));
        assert.deepEqual(observation,{...endBoundary,rng:[],animationFrames:[]});
    });
    console.log(JSON.stringify({kind:'ordinary keyboard producer + public portability',hashes,checkpoints,rows,
        passed:rows.filter(r=>r.pass).length,total:rows.length},null,2));
}catch(error){rows.push({name:'batch exception',pass:false,error:error.stack});
    console.log(JSON.stringify({checkpoints,rows,passed:rows.filter(r=>r.pass).length,total:rows.length},null,2));
}finally{await session?.close();}
if(rows.some(r=>!r.pass))process.exitCode=1;
