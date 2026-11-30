// API.md959-996 constructed native-owner controls, not C extension recordings.
import assert from 'node:assert/strict';
import { fixture, content, rng } from './stash-fixture.mjs';
import { game } from '../js/gstate.js';
import { GameMap } from '../js/game.js';
import { extension_stashes, retain_extension_stashes } from '../js/extension-stash.js';
import { mksobj, place_object, add_to_migration } from '../js/mkobj.js';
import { obj_extract_self } from '../js/invent.js';
import { retainSavedLevel } from '../js/livesnap_retained.js';
import { savelev, gamestate_encode, gamestate_decode } from '../js/save.js';
import { discard_migrations } from '../js/dog.js';
import { obj_delivery } from '../js/dokick.js';
import { ledger_no } from '../js/dungeon.js';
import { ONAMES } from '../js/objects_data.js';
import { OBJ_FLOOR, OBJ_BURIED, OBJ_INVENT, OBJ_MINVENT, OBJ_CONTAINED, OBJ_MIGRATING,
    MIGR_RANDOM, TIMER_OBJECT, TIMER_LEVEL, BURN_OBJECT, ROT_ORGANIC, LS_OBJECT, LS_MONSTER } from '../js/const.js';
const clone = value => gamestate_decode(gamestate_encode(value));
const rows = [];
async function check(name, action) {
    try { await action(); rows.push({ name, pass:true }); }
    catch (error) { rows.push({ name, pass:false, error:error.stack }); }
}
await check('real enabled definition resolves current floor without callbacks, RNG or state writes', async () => {
    const { box, state, host } = await fixture(), before=rng(), snapshot=host.states.get('quendor').snapshot();
    assert.equal(state.get('trophy_case'), box.o_id);
    assert.equal(extension_stashes()[0].box, box);
    assert.deepEqual(host.states.get('quendor').snapshot(), snapshot);
    assert.deepEqual(rng(), before);
});
await check('invalid values, non-container, carried, contained and wrong-level objects reject', async () => {
    const { box, state } = await fixture();
    for (const value of [null, 0, -1, 1.5, '1', Number.MAX_SAFE_INTEGER+1, box.o_id+100000]) {
        state.set('trophy_case', value); assert.deepEqual(extension_stashes(), []);
    }
    state.set('trophy_case', box.o_id);
    for (const where of [OBJ_INVENT, OBJ_MINVENT, OBJ_CONTAINED]) {
        box.where = where; assert.deepEqual(extension_stashes(), []);
    }
    box.where = OBJ_FLOOR;
    const type=box.otyp; box.otyp=ONAMES.DAGGER;
    assert.deepEqual(extension_stashes(), []); box.otyp=type;
    game.u.uz={dnum:0,dlevel:1}; assert.deepEqual(extension_stashes(), []);
    game.extensionHost=null; assert.deepEqual(extension_stashes(), []);
});
await check('buried root accepted; stale saved copy of current level ignored', async () => {
    const { box, address }=await fixture();
    const saved=savelev(ledger_no(address), false);
    game.saved_levels=new Map([[`${address.dnum}:${address.dlevel}`,retainSavedLevel(saved,address)]]);
    assert.equal(extension_stashes()[0].box,box);
    obj_extract_self(box); box.where=OBJ_BURIED; game.level.buriedobjs=[box];
    assert.equal(extension_stashes()[0].box,box);
    retain_extension_stashes(); assert.deepEqual(game.level.buriedobjs,[]);
    assert.equal(box.where,OBJ_MIGRATING); assert.equal(game.migrating_objs[0],box);
});
for (const representation of ['native','legacy']) await check(`${representation} inactive owners detach floor, clean recursive timers and preserve unrelated schedules`, async () => {
    const { box, address }=await fixture();
    const inner=await content(box,ONAMES.LARGE_BOX);
    const lamp=await content(inner,ONAMES.OIL_LAMP);
    const magic=await content(inner,ONAMES.MAGIC_LAMP);
    box.timed=1; inner.timed=1; lamp.timed=1; lamp.lamplit=1; lamp.age=11;
    magic.lamplit=1; magic.timed=0;
    const other=mksobj(ONAMES.DAGGER,false,false); await place_object(other,31,10);
    game.timer_base=[
        {tid:1,kind:TIMER_OBJECT,func_index:ROT_ORGANIC,arg:box,timeout:game.moves+13,needs_fixup:0},
        {tid:2,kind:TIMER_OBJECT,func_index:ROT_ORGANIC,arg:inner,timeout:game.moves+14,needs_fixup:0},
        {tid:3,kind:TIMER_OBJECT,func_index:BURN_OBJECT,arg:lamp,timeout:game.moves+40,needs_fixup:0},
    ];
    game.light_sources=[{type:LS_OBJECT,id:lamp.o_id,flags:0,range:2,x:31,y:10},
        {type:LS_OBJECT,id:magic.o_id,flags:0,range:2,x:31,y:10}];
    const record=savelev(ledger_no(address),false);
    const saved=representation==='native'?retainSavedLevel(record,address):record;
    game.saved_levels=new Map([[`${address.dnum}:${address.dlevel}`,saved]]);
    game.u.uz={dnum:0,dlevel:1};game.level=new GameMap();game.timer_base=[];game.light_sources=[];
    const found=extension_stashes()[0], b=found.box, nested=b.cobj[0];
    const l=nested.cobj.find(o=>o.otyp===ONAMES.OIL_LAMP), m=nested.cobj.find(o=>o.otyp===ONAMES.MAGIC_LAMP);
    // Inactive legacy fixups are numbers. Native envelopes can also hold real references.
    if(representation==='native') for(const t of found.owners.timer_base) {
        t.arg=[b,nested,l].find(o=>o.o_id===t.arg); t.needs_fixup=0;
    }
    const invalidKind={tid:8,kind:TIMER_LEVEL,func_index:ROT_ORGANIC,arg:l.o_id,timeout:99,needs_fixup:1};
    const noFixup={tid:9,kind:TIMER_OBJECT,func_index:ROT_ORGANIC,arg:l.o_id,timeout:100,needs_fixup:0};
    found.owners.timer_base.push(invalidKind,noFixup);
    const unrelatedLight={type:LS_MONSTER,id:l.o_id,flags:0,range:1};found.owners.light_sources.push(unrelatedLight);
    const liveTimer={tid:10,kind:TIMER_OBJECT,func_index:ROT_ORGANIC,arg:other,timeout:200};game.timer_base.push(liveTimer);
    const liveLight={type:LS_OBJECT,id:other.o_id,flags:0,range:1};game.light_sources.push(liveLight);
    game.xlock={box:b,picktyp:42}; b.no_charge=1;
    const before=rng(), moves=game.moves;
    retain_extension_stashes();
    assert.deepEqual(rng(),before);assert.equal(game.moves,moves);
    assert.deepEqual(found.owners.timer_base,[invalidKind,noFixup]);
    assert.deepEqual(found.owners.light_sources,[unrelatedLight]);
    assert.deepEqual(game.timer_base,[liveTimer]);
    assert.ok(game.light_sources.includes(liveLight));assert.ok(game.light_sources.some(s=>s.id===m.o_id&&s.type===LS_OBJECT));
    assert.equal(l.age,51);assert.equal(l.lamplit,0);assert.equal(m.lamplit,1);
    assert.deepEqual([b.timed,nested.timed,l.timed],[0,0,0]);
    assert.equal(b.no_charge,0);assert.equal(game.xlock.box,null);
    assert.equal(found.level.objects.includes(b),false);assert.notEqual(found.level.objAt.get('31,10'),b);
    assert.deepEqual([b.where,b.owornmask,b.ox,b.oy,b.omigr_from_dnum,b.omigr_from_dlevel],
        [OBJ_MIGRATING,MIGR_RANDOM,address.dnum,address.dlevel,address.dnum,address.dlevel]);
    assert.equal(nested.ocontainer,b);assert.equal(l.ocontainer,nested);
});
await check('migration disposal preserves resolved stash only and no endgame plane delivers it', async () => {
    const {box,address}=await fixture(); retain_extension_stashes();
    const junk=mksobj(ONAMES.LARGE_BOX,false,false);add_to_migration(junk);junk.ox=address.dnum;junk.oy=address.dlevel;
    game.saved_levels = new Map();const before=rng();discard_migrations();
    assert.deepEqual(game.migrating_objs,[box]);assert.deepEqual(rng(),before);
    for(let dlevel=1;dlevel<=game.dungeons[game.astral_level.dnum].num_dunlevs;dlevel++) {
        game.u.uz={dnum:game.astral_level.dnum,dlevel};
        await obj_delivery(false);await obj_delivery(true);assert.deepEqual(game.migrating_objs,[box]);
    }
    const copy=clone({migrating_objs:game.migrating_objs,states:game.extensionHost.states.get('quendor').snapshot()});
    game.migrating_objs=copy.migrating_objs;game.extensionHost.states.get('quendor').restore(copy.states);
    assert.equal(extension_stashes()[0].box,game.migrating_objs[0]);
});
console.log(JSON.stringify({kind:'spec-backed constructed retention controls',passed:rows.filter(r=>r.pass).length,total:rows.length,rows},null,2));
if(rows.some(r=>!r.pass))process.exitCode=1;
