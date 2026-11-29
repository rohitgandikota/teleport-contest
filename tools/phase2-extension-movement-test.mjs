import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import '../js/jsmain.js';
import { game } from '../js/gstate.js';
import { GameMap } from '../js/game.js';
import { prepareModules, parseMods } from '../js/extensions.js';
import { installGameExtensions } from '../js/extension-host.js';
import { extension_water_support_at } from '../js/extension-queries.js';
import { mksobj, place_object, add_to_container } from '../js/mkobj.js';
import { obj_extract_self, weight } from '../js/invent.js';
import { bury_an_obj } from '../js/dig.js';
import { mpickobj } from '../js/steal.js';
import { punish } from '../js/read.js';
import { begin_burn } from '../js/timeout.js';
import { init_objects } from '../js/o_init.js';
import { reset_mons } from '../js/role.js';
import { reset_mvitals } from '../js/makemon.js';
import { create_gas_cloud, mon_in_region } from '../js/region.js';
import { init_dungeons, find_level } from '../js/dungeon.js';
import { mklev } from '../js/mklev.js';
import { pooleffects, set_uinwater } from '../js/hack.js';
import { docrt, flush_screen } from '../js/display.js';
import { vision_reset, vision_recalc } from '../js/vision.js';
import { getRngLog } from '../js/rng.js';
import { ONAMES } from '../js/objects_data.js';
import { ROOM, STONE, POOL, DOOR, D_CLOSED, TT_WEB } from '../js/const.js';
import { setup, clearMessages, messages, seed } from './half-damage-intrinsic-setup.mjs';

const hash = v => crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
const results = [], details = {};
async function check(name, fn) {
    try { await fn(); results.push({name, pass:true}); }
    catch (e) { results.push({name, pass:false, error:e.stack}); }
}
const fixture = { id:'motion', entry:'index.mjs', files:{
    'module.json':JSON.stringify({id:'motion',version:1,name:'Motion',description:'Native movement controls',
        entry:'index.mjs',defaultEnabled:true}),
    'index.mjs':`export const definition={id:'motion',nativeRole:'sokoban',direction:'up',displayName:'Motion',
        levels:[{id:'float-test',completionState:'complete',floatState:'raft_position',
            build(api){api.des.level_init({style:'solidfill',fg:'.',lit:1});}}]};
        export function install(api){}`,
}};
let api, host, run;
async function fresh(module=fixture) {
    run=await setup('Wizard','OPTIONS=!bones\n');
    game.level=new GameMap();game.level.monAt=new Map();
    for(let x=1;x<80;x++)for(let y=0;y<21;y++)
        Object.assign(game.level.at(x,y),{typ:ROOM,lit:true,waslit:true,seenv:255});
    game.stairs=null;game.updest={};game.dndest={};game.lregions=[];game.exclusion_zones=[];
    game.extensionChoices=prepareModules([module]);assert.deepEqual(parseMods(game.extensionChoices,module.id),[]);
    host=await installGameExtensions();api=host.apis.get(module.id);
    vision_reset();await docrt();await flush_screen(1);clearMessages();
    run._pendingAnimFrames=[];seed();
}
const live = view => game.level.monsters.find(m=>m.m_id===view.mid);
const obj = view => game.level.objects.find(o=>o.o_id===view.oid);
const draws = () => getRngLog().filter(s=>/^(rn2|rnd|rn1|d)\(/.test(s));
const nativeState = () => ({rng:structuredClone(game.coreCtx),turn:game.moves});
const placement = () => ({objects:game.level.objects.map(o=>[o.o_id,o.where,o.ox,o.oy,o.quan,o.nexthere?.o_id]),
    monsters:game.level.monsters.map(m=>[m.m_id,m.mx,m.my,m.mhp,m.mstate]),
    map:[...game.level.monAt].map(([key,m])=>[key,m.m_id]),...nativeState()});

await check('whole stack moves without merging; floor chains and identity follow native placement',async()=>{
    await fresh();const a=obj(await api.createObject({id:'dagger',quantity:3},30,10));
    const b=obj(await api.createObject({id:'dagger',quantity:2},33,10));
    const c=obj(await api.createObject({id:'potion of healing'},30,10));
    const before=nativeState();assert.equal(await api.moveObject(a.o_id,33,10),true);
    assert.deepEqual(game.level.objects,[a,c,b]);assert.deepEqual(game.level.objectsAt(30,10),[c]);
    assert.deepEqual(game.level.objectsAt(33,10),[a,b]);assert.equal(a.quan,3);assert.equal(b.quan,2);
    assert.deepEqual(nativeState(),before);assert.equal(a.where,b.where);
});
await check('same-square movement deliberately reorders native pile and global chain',async()=>{
    await fresh();const a=obj(await api.createObject({id:'dagger'},30,10));
    const b=obj(await api.createObject({id:'apple'},30,10));const before=nativeState();
    assert.equal(await api.moveObject(a.o_id,30,10),true);
    assert.deepEqual(game.level.objects,[a,b]);assert.deepEqual(game.level.objectsAt(30,10),[a,b]);
    assert.deepEqual(nativeState(),before);
});
await check('ACCESSIBLE includes closed doors but rejects rock, water and invalid coordinates atomically',async()=>{
    await fresh();const a=obj(await api.createObject({id:'dagger'},30,10));
    game.level.at(33,10).typ=STONE;game.level.at(34,10).typ=POOL;
    for(const [x,y] of [[33,10],[34,10],[0,10],[80,10],[32,-1],[32,21],[32.5,10]]){
        const before=placement();assert.equal(await api.moveObject(a.o_id,x,y),false);assert.deepEqual(placement(),before);
    }
    Object.assign(game.level.at(33,10),{typ:DOOR,doormask:D_CLOSED});
    assert.equal(await api.moveObject(a.o_id,33,10),true);
});
await check('floor container moves with nested contents and unchanged ownership and weight',async()=>{
    await fresh();const box=obj(await api.createObject({id:'large box'},30,10));
    const sack=mksobj(ONAMES.SACK,false,false),coin=mksobj(ONAMES.GOLD_PIECE,false,false);
    coin.quan=17;add_to_container(sack,coin);add_to_container(box,sack);box.owt=weight(box);
    const before=nativeState(),mass=box.owt;
    assert.equal(await api.moveObject(box.o_id,33,10),true);
    assert.deepEqual(box.cobj,[sack]);assert.deepEqual(sack.cobj,[coin]);
    assert.equal(coin.ocontainer,sack);assert.equal(sack.ocontainer,box);assert.equal(box.owt,mass);
    assert.deepEqual(nativeState(),before);
});
await check('inventory, contained, buried, monster-held and absent objects refuse unchanged',async()=>{
    await fresh();const carried=await api.createObject({id:'dagger'});
    const box=obj(await api.createObject({id:'large box'},30,10));
    const child=mksobj(ONAMES.APPLE,false,false);add_to_container(box,child);
    const buried=obj(await api.createObject({id:'dagger'},30,10));await bury_an_obj(buried,{value:false});
    const mon=live(await api.des.monster({id:'human',x:28,y:8,peaceful:true}));
    const held=mksobj(ONAMES.DAGGER,false,false);mpickobj(mon,held);
    for(const oid of [carried.oid,child.o_id,buried.o_id,held.o_id,99999999]){
        const before=placement();assert.equal(await api.moveObject(oid,33,10),false);assert.deepEqual(placement(),before);
    }
    assert.equal(child.ocontainer,box);assert.ok(mon.minvent.includes(held));assert.ok(game.level.buriedobjs.includes(buried));
});
await check('boulder and real punishment ball and chain cannot be moved',async()=>{
    await fresh();const b=await api.createObject({id:'boulder'},30,10);await punish(null);
    for(const oid of [b.oid,game.u.uball.o_id,game.u.uchain.o_id]){
        const before=placement();assert.equal(await api.moveObject(oid,33,10),false);assert.deepEqual(placement(),before);
    }
});
await check('lit floor light keeps object identity, burn timer and quantity through movement',async()=>{
    await fresh();const lamp=obj(await api.createObject({id:'oil lamp'},30,10));lamp.age=100;
    await begin_burn(lamp,false);const timers=game.timer_base.slice(),before=nativeState();
    assert.equal(await api.moveObject(lamp.o_id,33,10),true);
    assert.equal(lamp.lamplit,1);assert.deepEqual(game.timer_base,timers);
    assert.deepEqual(nativeState(),before);assert.equal(lamp.ox,33);
});
await check('native fixed-crysknife placement RNG is retained, not suppressed for API wording',async()=>{
    await fresh();const knife=mksobj(ONAMES.CRYSKNIFE,false,false);knife.oerodeproof=1;
    seed();await place_object(knife,30,10);assert.equal(knife.otyp,ONAMES.CRYSKNIFE);
    seed();assert.equal(await api.moveObject(knife.o_id,33,10),true);
    assert.equal(draws().filter(s=>s.startsWith('rn2(10)=')).length,1);
    details.crysknife={draws:draws(),finalType:knife.otyp,limit:'native place_object conflicts with general zero-RNG wording'};
});

await check('shove uses native relocation: clears tracks and preserves sleeping paralysis',async()=>{
    await fresh();const mon=live(await api.des.monster({id:'human',x:28,y:8,peaceful:true,asleep:true}));
    mon.mtrack=[{x:27,y:8},{x:26,y:8},{x:25,y:8},{x:24,y:8}];mon.mfrozen=3;mon.mcanmove=0;
    const before=nativeState();assert.equal(await api.shove(mon.m_id,34,10),true);
    assert.equal(game.level.monAt.has('28,8'),false);assert.equal(game.level.monAt.get('34,10'),mon);
    assert.deepEqual(mon.mtrack,[]);assert.equal(mon.msleeping,1);
    assert.equal(mon.mfrozen,3);assert.equal(mon.mcanmove,0);
    assert.deepEqual([mon.mux,mon.muy],[game.u.ux,game.u.uy]);assert.deepEqual(nativeState(),before);
});
await check('shove refusal guards preserve full placement and RNG',async()=>{
    await fresh();const mon=live(await api.des.monster({id:'human',x:28,y:8,peaceful:true}));
    await api.des.monster({id:'human',x:33,y:10,peaceful:true});game.level.at(34,10).typ=STONE;
    for(const [x,y] of [[28,8],[31,10],[33,10],[34,10],[0,10],[80,10],[32,21],[32.5,10]]){
        const before=placement();assert.equal(await api.shove(mon.m_id,x,y),false);assert.deepEqual(placement(),before);
    }
    for(const key of ['wormno','mtrapped']){
        mon[key]=1;const before=placement();assert.equal(await api.shove(mon.m_id,35,10),false);
        assert.deepEqual(placement(),before);mon[key]=0;
    }
    for(const key of ['usteed','ustuck']){
        game.u[key]=mon;const before=placement();assert.equal(await api.shove(mon.m_id,35,10),false);
        assert.deepEqual(placement(),before);game.u[key]=null;
    }
    mon.mhp=0;assert.equal(await api.shove(mon.m_id,35,10),false);
    assert.equal(await api.shove(99999999,35,10),false);
});
await check('native relocation updates gas-region membership without applying arrival damage',async()=>{
    await fresh();const mon=live(await api.des.monster({id:'human',x:28,y:8,peaceful:true}));
    const cloud=await create_gas_cloud(34,10,1,2);assert.equal(mon_in_region(cloud,mon),false);
    const hp=mon.mhp;seed();assert.equal(await api.shove(mon.m_id,34,10),true);
    assert.equal(mon_in_region(cloud,mon),true);assert.equal(mon.mhp,hp);
    assert.equal(await api.shove(mon.m_id,35,10),true);assert.equal(mon_in_region(cloud,mon),false);
});
await check('blind monster perception uses native set_apparxy RNG after shove',async()=>{
    await fresh();const mon=live(await api.des.monster({id:'human',x:28,y:8,peaceful:true}));
    mon.mcansee=0;mon.mux=0;mon.muy=0;seed();const turn=game.moves;
    assert.equal(await api.shove(mon.m_id,34,10),true);assert.equal(game.moves,turn);
    assert.match(draws()[0],/^rn2\(3\)=/);assert.ok(draws().length>=1);
    details.perception={draws:draws(),apparent:[mon.mux,mon.muy]};
});
await check('shove retains eel goodpos RNG rather than bypassing native placement admission',async()=>{
    await fresh();game.level.at(28,8).typ=POOL;
    const mon=live(await api.des.monster({id:'giant eel',x:28,y:8,peaceful:true}));seed();
    const moved=await api.shove(mon.m_id,34,10);
    assert.match(draws()[0],/^rn2\(13\)=/);details.eel={moved,draws:draws()};
});

await check('hurtle normalizes direction and preserves exact native intermediate animation frames',async()=>{
    await fresh();const before=nativeState();await api.hurtle(5,0,3);
    assert.deepEqual([game.u.ux,game.u.uy],[34,10]);assert.equal(game.multi,-3);
    assert.equal(game.multi_reason,'moving through the air');assert.equal(game.nomovemsg,'');
    assert.deepEqual(nativeState(),before);assert.equal(run._pendingAnimFrames.length,2);
    details.flight={frames:run._pendingAnimFrames.map(hash),hero:[game.u.ux,game.u.uy]};
});
await check('hurtle zero direction and zero distance make no movement or animation',async()=>{
    await fresh();const before=placement();await api.hurtle(0,0,4);await api.hurtle(1,0,0);
    assert.deepEqual(placement(),before);assert.equal(game.multi,0);assert.equal(run._pendingAnimFrames.length,0);
});
await check('native anchored and punishment refusals keep the hero in place',async()=>{
    await fresh();game.u.utrap=2;game.u.utraptype=TT_WEB;await api.hurtle(1,0,3);
    assert.match(messages(),/anchored by the web/);assert.equal(game.u.ux,31);assert.equal(game.multi,0);
    game.u.utrap=0;clearMessages();await punish(null);clearMessages();await api.hurtle(1,0,3);
    assert.match(messages(),/tug from the iron ball/);assert.equal(game.u.ux,31);assert.equal(game.multi,0);
});
await check('native wall collision damages before moving and consumes the exact range-bound draw',async()=>{
    await fresh();game.level.at(32,10).typ=STONE;const hp=game.u.uhp;seed();await api.hurtle(1,0,3);
    assert.equal(game.u.ux,31);assert.ok(game.u.uhp<hp);assert.match(messages(),/Ouch!/);
    assert.ok(draws().some(s=>s.startsWith('rnd(5)=')));assert.equal(run._pendingAnimFrames.length,0);
});
await check('native monster collision wakes the sleeper and stops without occupying its square',async()=>{
    await fresh();const mon=live(await api.des.monster({id:'human',x:32,y:10,peaceful:true,asleep:true}));
    await api.hurtle(1,0,3);assert.equal(game.u.ux,31);assert.equal(mon.msleeping,0);
    assert.equal(mon.mpeaceful,0);assert.equal(game.level.monAt.get('32,10'),mon);
    assert.match(messages(),/bump into/);
});
await check('floating support is actual module state on its registered current level',async()=>{
    await fresh();init_dungeons();game.u.uz={...find_level('float-test').dlevel};
    api.state.set('raft_position',[32,10]);assert.equal(extension_water_support_at(32,10),true);
    for(const value of [null,[32,10,0],['32',10],[32,10.5],[0,10],[32,11]]){
        api.state.set('raft_position',value);assert.equal(extension_water_support_at(32,10),false);
    }
    api.state.set('raft_position',[32,10]);game.u.uz={dnum:0,dlevel:1};
    assert.equal(extension_water_support_at(32,10),false);
});
await check('forced landing on support skips drowning and water narration without spending RNG',async()=>{
    await fresh();init_dungeons();game.u.uz={...find_level('float-test').dlevel};
    api.state.set('raft_position',[32,10]);game.level.at(32,10).typ=POOL;
    const before=nativeState(),hp=game.u.uhp;await api.hurtle(1,0,1);
    assert.equal(game.u.ux,32);assert.equal(!!game.u.uinwater,false);assert.equal(game.u.uhp,hp);
    assert.deepEqual(nativeState(),before);assert.doesNotMatch(messages(),/water|pool|drown/);
});
await check('pooleffects clears actual underwater state on support and keeps carried paper dry',async()=>{
    await fresh();init_dungeons();game.u.uz={...find_level('float-test').dlevel};
    const scroll=await api.createObject({id:'scroll of identify'}),paper=game.invent.find(o=>o.o_id===scroll.oid);
    game.level.at(31,10).typ=POOL;api.state.set('raft_position',[31,10]);
    await set_uinwater(1);clearMessages();const before=nativeState(),otype=paper.otyp;
    assert.equal(await pooleffects(true),false);assert.equal(game.u.uinwater,0);assert.equal(paper.otyp,otype);
    assert.deepEqual(nativeState(),before);assert.doesNotMatch(messages(),/drown|soak|water|pool/);
});

// Constructed native positions with the supplied module unmodified. These
// are not official input continuations and do not bypass undo in that claim.
async function guardianLevel() {
    const source=new URL('../phase2/extensions/quendor/',import.meta.url);
    const files=Object.fromEntries(fs.readdirSync(source,{recursive:true})
        .filter(n=>n.endsWith('.mjs')||n==='module.json').map(n=>[n,fs.readFileSync(new URL(n,source),'utf8')]));
    await fresh({id:'quendor',entry:'index.mjs',files});init_objects();reset_mons();reset_mvitals();
    seed(2026);init_dungeons();game.u.uz={...find_level('colossal-cave').dlevel};seed(2026);await mklev();
    const guardian=game.level.monsters.filter(m=>api.monster.current(m.m_id)).sort((a,b)=>a.my-b.my)[0];
    assert.ok(guardian);return guardian;
}
await check('unchanged Guardian clears a real floor stack only on a timed end_turn',async()=>{
    const guardian=await guardianLevel();const item=obj(await api.createObject({id:'dagger',quantity:3},guardian.mx,guardian.my));
    const from=[item.ox,item.oy],turn=game.moves;clearMessages();seed();
    await host.dispatch('end_turn',{timeSpent:false});assert.deepEqual([item.ox,item.oy],from);
    await host.dispatch('end_turn',{timeSpent:true});assert.ok(item.ox<from[0]);
    assert.equal(item.quan,3);assert.equal(game.moves,turn);assert.match(messages(),/flinging a stray object/);
    details.guardianObject={constructed:true,from,to:[item.ox,item.oy],draws:draws()};
});
await check('unchanged Guardian relocates an ordinary native intruder through shove',async()=>{
    const guardian=await guardianLevel();const intruder=live(await api.des.monster({id:'human',x:guardian.mx,y:guardian.my-1,peaceful:true}));
    const from=[intruder.mx,intruder.my],hp=intruder.mhp,turn=game.moves;clearMessages();seed();
    await host.dispatch('end_turn',{timeSpent:true});assert.ok(intruder.mx<from[0]);
    assert.equal(intruder.mhp,hp);assert.equal(game.moves,turn);assert.match(messages(),/flings it out of the gallery/);
    details.guardianMonster={constructed:true,from,to:[intruder.mx,intruder.my],draws:draws()};
});
await check('unchanged supplied Guardian end_turn throws through the real hurtle owner',async()=>{
    const guardian=await guardianLevel();Object.assign(game.u,{ux:guardian.mx-1,uy:guardian.my,ux0:guardian.mx-1,uy0:guardian.my});
    vision_reset();await docrt();await flush_screen(1);clearMessages();run._pendingAnimFrames=[];
    const from=[game.u.ux,game.u.uy],turn=game.moves;seed(2026);
    await host.dispatch('end_turn',{timeSpent:true});
    assert.equal(api.state.get('guardian_flight'),true);assert.ok(game.u.ux<from[0]);
    assert.equal(game.moves,turn);assert.ok(run._pendingAnimFrames.length>0);
    assert.ok(draws().some(s=>s.startsWith('rn2(8)=')));
    details.guardian={constructed:true,from,to:[game.u.ux,game.u.uy],frames:run._pendingAnimFrames.length,
        frameHash:hash(run._pendingAnimFrames),draws:draws(),messages:messages()};
});

console.log(JSON.stringify({checks:results.length,passed:results.filter(r=>r.pass).length,results,details},null,2));
process.exitCode=results.some(r=>!r.pass)?1:0;
