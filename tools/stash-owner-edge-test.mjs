// Parent review: legacy records need no per-square Map; dormant lights stay dark.
import assert from 'node:assert/strict';
import { fixture, content, rng } from './stash-fixture.mjs';
import { game } from '../js/gstate.js';
import { GameMap } from '../js/game.js';
import { savelev } from '../js/save.js';
import { ledger_no } from '../js/dungeon.js';
import { retainSavedLevel } from '../js/livesnap_retained.js';
import { extension_stashes, retain_extension_stashes } from '../js/extension-stash.js';
import { do_light_sources } from '../js/light.js';
import { ONAMES } from '../js/objects_data.js';
import { TIMER_OBJECT, BURN_OBJECT, LS_OBJECT, OBJ_MIGRATING } from '../js/const.js';
const rows=[];
async function check(name,fn){try{await fn();rows.push({name,pass:true});}catch(e){rows.push({name,pass:false,error:e.message});}}
async function inactive(legacy){
    const {box,address}=await fixture();
    const lamp=await content(box,ONAMES.OIL_LAMP), magic=await content(box,ONAMES.MAGIC_LAMP);
    lamp.age=20;lamp.lamplit=1;lamp.timed=1;magic.lamplit=1;
    game.timer_base=[{tid:1,kind:TIMER_OBJECT,func_index:BURN_OBJECT,arg:lamp,timeout:game.moves+31,needs_fixup:0}];
    game.light_sources=[{type:LS_OBJECT,id:lamp.o_id,range:2,flags:0,x:31,y:10},
        {type:LS_OBJECT,id:magic.o_id,range:3,flags:1,x:31,y:10}];
    const record=savelev(ledger_no(address),false);
    if(legacy)delete record.objAt;
    const saved=legacy?record:retainSavedLevel(record,address);
    game.saved_levels=new Map([[`${address.dnum}:${address.dlevel}`,saved]]);
    game.level=new GameMap();game.u.uz={dnum:0,dlevel:1};game.timer_base=[];game.light_sources=[];
    game.vision_full_recalc=0;
    return extension_stashes()[0];
}
await check('legacy record without objAt resolves and detaches while removing numeric object timer fixup',async()=>{
    const found=await inactive(true);assert.equal(found.level.objAt,undefined);
    const lamp=found.box.cobj.find(o=>o.otyp===ONAMES.OIL_LAMP);
    assert.equal(found.owners.timer_base[0].arg,lamp.o_id);assert.equal(found.owners.timer_base[0].needs_fixup,1);
    const before=rng();retain_extension_stashes();assert.deepEqual(rng(),before);
    assert.equal(found.box.where,OBJ_MIGRATING);assert.equal(found.level.objects.includes(found.box),false);
    assert.deepEqual(found.owners.timer_base,[]);assert.deepEqual(found.owners.light_sources,[]);
    assert.equal(lamp.timed,0);assert.equal(lamp.lamplit,0);assert.equal(lamp.age,51);
    assert.equal(found.level.objAt,undefined);
});
await check('inactive contained magic lamp keeps its light but neither requests a vision update nor lights current map',async()=>{
    const found=await inactive(false), before=rng();
    const lamp=found.box.cobj.find(o=>o.otyp===ONAMES.MAGIC_LAMP);
    const light=found.owners.light_sources.find(l=>l.id===lamp.o_id);
    const vision=game.vision_full_recalc, map=structuredClone(game.level.locations);
    retain_extension_stashes();assert.equal(game.light_sources[0],light);
    assert.equal(lamp.lamplit,1);assert.equal(game.vision_full_recalc,vision);
    const rows=Array.from({length:21},()=>Array(80).fill(0));
    do_light_sources(rows,false);assert.ok(rows.every(row=>row.every(v=>v===0)));
    assert.deepEqual(game.level.locations,map);assert.deepEqual(rng(),before);
});
console.log(JSON.stringify({passed:rows.filter(r=>r.pass).length,total:rows.length,rows},null,2));
if(rows.some(r=>!r.pass))process.exitCode=1;
