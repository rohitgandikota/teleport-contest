import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import '../js/jsmain.js';
import { game } from '../js/gstate.js';
import { prepareModules, parseMods } from '../js/extensions.js';
import { installGameExtensions, restoreExtensionReflections } from '../js/extension-host.js';
import { show_glyph_cell, flush_screen, docrt } from '../js/display.js';
import { cmap_names as CM } from '../js/drawing_data.js';
import { make_hallucinated } from '../js/potion.js';
import { remove_monster, place_monster, reset_mvitals } from '../js/makemon.js';
import { init_objects } from '../js/o_init.js';
import { reset_mons } from '../js/role.js';
import { init_dungeons, find_level } from '../js/dungeon.js';
import { mklev } from '../js/mklev.js';
import { goto_level } from '../js/do.js';
import { tamedog } from '../js/dog.js';
import { vision_recalc } from '../js/vision.js';
import { pushKeys, resetInputState } from '../js/input.js';
import { moveloop_core } from '../js/allmain.js';
import { MG_PET } from '../js/const.js';
import { setup, seed, clearMessages } from './half-damage-intrinsic-setup.mjs';

const results=[],details={};
const digest=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
const memory=()=>game.level.locations.map(column=>column.map(cell=>({typ:cell.typ,
    remembered:cell.remembered_glyph,seenv:cell.seenv,lit:cell.lit,waslit:cell.waslit})));
async function check(name,fn){try{await fn();results.push({name,pass:true});}
    catch(e){results.push({name,pass:false,error:e.stack});console.error(name+': '+e.message);}}
const entry=`export function install(api) {
    api.on('level_leave', async () => {
        api.state.set('leave', api.hero());
        await api.map.reflect(api.hero().x, api.hero().y, 34, 10);
    });
    api.on('level_travel', event => {
        api.state.set('arrive', {event,hero:api.hero()});
        event.from.dnum=999;
    });
    api.on('level_travel', event => api.state.set('arrive_copy',event));
}`;
await setup('Wizard','OPTIONS=!bones\n');
game.extensionChoices=prepareModules([{id:'glass',entry:'index.mjs',files:{'index.mjs':entry,
    'module.json':JSON.stringify({id:'glass',version:1,name:'Glass',description:'Reflection controls',
        defaultEnabled:true,entry:'index.mjs'})}}]);
let host=await installGameExtensions(),api=host.apis.get('glass');
const cell=()=>game.gbuf[10][34];
const background=()=>show_glyph_cell(34,10,'.',3,false,1,{kind:'cmap',cmap:CM.S_room});
let invisible, object;
await check('hero overlay is immediate, uses target attributes and leaves memory/RNG',async()=>{
    background();const before=digest(memory()),rng=structuredClone(game.coreCtx);
    assert.equal(await api.map.reflect(game.u.ux,game.u.uy,34,10),true);
    assert.equal(cell().disp_ch,'@');assert.equal(cell().disp_color,15);assert.equal(cell().disp_attr,1);
    assert.equal(digest(memory()),before);assert.deepEqual(game.coreCtx,rng);
});
await check('every target redraw reapplies overlay over its new native background',()=>{
    show_glyph_cell(34,10,'#',11,false,2,{kind:'cmap',cmap:CM.S_corr});
    assert.equal(cell().disp_ch,'@');assert.equal(cell().disp_color,15);assert.equal(cell().disp_attr,2);
    assert.equal(host.reflections.get('34,10').base[4].cmap,CM.S_corr);
});
await check('flush clears a departed source without newsym of target',async()=>{
    const before=digest(memory());game.u.ux--;
    await flush_screen(0);assert.equal(cell().disp_ch,'#');
    assert.equal(digest(memory()),before);game.u.ux++;
    await flush_screen(0);assert.equal(cell().disp_ch,'@');
});
await check('empty source records an overlay and returns false without memory write',async()=>{
    const before=digest(memory());assert.equal(await api.map.reflect(70,19,34,10),false);
    assert.equal(cell().disp_ch,'#');assert.equal(host.reflections.size,1);
    assert.equal(digest(memory()),before);
});
await check('off-map coordinates reject before replacing an existing overlay',async()=>{
    const before=host.reflections.get('34,10');
    await assert.rejects(api.map.reflect(0,1,34,10),TypeError);
    await assert.rejects(api.map.reflect(31,10,80,0),TypeError);
    await assert.rejects(api.map.unreflect(0,0),TypeError);
    assert.equal(host.reflections.get('34,10'),before);
});
await check('actual invisible tame monster supplies real species with no pet marker',async()=>{
    invisible=await api.des.monster({id:'goblin',x:29,y:9,invisible:true});
    assert.ok(invisible);const mon=game.level.monsters.find(m=>m.m_id===invisible.mid);
    await tamedog(mon,null,false);
    assert.ok(mon.minvis);assert.ok(mon.mtame);
    const before=digest(memory()),rng=structuredClone(game.coreCtx);
    assert.equal(await api.map.reflect(29,9,34,10),true);
    assert.equal(cell().disp_ch,'o');assert.equal(cell().disp_glyphflags & MG_PET,0);
    assert.equal(digest(memory()),before);assert.deepEqual(game.coreCtx,rng);
});
await check('real native monster relocation updates overlay on next flush',async()=>{
    const mon=game.level.monsters.find(m=>m.m_id===invisible.mid);
    remove_monster(mon.mx,mon.my);place_monster(mon,28,9);
    await flush_screen(0);assert.equal(cell().disp_ch,'#');
    await api.map.reflect(28,9,34,10);assert.equal(cell().disp_ch,'o');
});
await check('top floor object uses native pile order without identification',async()=>{
    object=await api.createObject({id:'potion of healing'},30,9);
    const live=game.level.objects.find(o=>o.o_id===object.oid);
    const known=[live.dknown,live.known,live.bknown];const before=digest(memory());
    assert.equal(await api.map.reflect(30,9,34,10),true);assert.equal(cell().disp_ch,'!');
    assert.deepEqual([live.dknown,live.known,live.bknown],known);
    assert.equal(digest(memory()),before);
    await api.createObject({id:'dagger'},30,9);
    await flush_screen(0);assert.equal(cell().disp_ch,')');
});
await check('hero wins over floor object and supports source equal to target',async()=>{
    await api.createObject({id:'dagger'},game.u.ux,game.u.uy);
    assert.equal(await api.map.reflect(game.u.ux,game.u.uy,34,10),true);assert.equal(cell().disp_ch,'@');
    const before=digest(memory());await api.map.reflect(31,10,31,10);
    assert.equal(game.gbuf[10][31].disp_ch,'@');assert.equal(digest(memory()),before);
    await api.map.unreflect(31,10);
});
await check('out-of-view target is painted without granting sight or memory',async()=>{
    const loc=game.level.at(75,19),before=digest(memory());
    assert.equal(await api.map.reflect(31,10,75,19),true);
    assert.equal(loc.disp_ch,'@');assert.equal(digest(memory()),before);
    await api.map.unreflect(75,19);
});
await check('hallucinated hero and monster consume only display RNG on each paint/flush',async()=>{
    clearMessages();await make_hallucinated(20,false);
    const core=structuredClone(game.coreCtx),display=structuredClone(game.dispCtx);
    await api.map.reflect(31,10,34,10);
    assert.notDeepEqual(game.dispCtx,display);assert.deepEqual(game.coreCtx,core);
    const after=structuredClone(game.dispCtx);await flush_screen(0);
    assert.notDeepEqual(game.dispCtx,after);assert.deepEqual(game.coreCtx,core);
    const beforeMonster=structuredClone(game.dispCtx);await api.map.reflect(28,9,34,10);
    assert.notDeepEqual(game.dispCtx,beforeMonster);assert.deepEqual(game.coreCtx,core);
    await make_hallucinated(0,false);
});
await check('unreflect removes registration and delegates ordinary redraw',async()=>{
    assert.equal(await api.map.unreflect(34,10),true);
    assert.equal(host.reflections.has('34,10'),false);assert.equal(cell().disp_ch,'.');
    assert.equal(await api.map.unreflect(34,10),true);
});
await check('same-level travel does not fire hooks or clear active overlay',async()=>{
    await api.map.reflect(31,10,34,10);const active=host.reflections.get('34,10');
    await goto_level({...game.u.uz},false,false,false);
    assert.equal(api.state.get('leave'),undefined);assert.equal(host.reflections.get('34,10'),active);
});
await check('real level transition runs leave on old level, clears afterward, then copied arrival',async()=>{
    clearMessages();game.nhDisplay.onEmptyQueue=()=>32;
    const from={...game.u.uz};await goto_level({dnum:from.dnum,dlevel:from.dlevel+1},false,false,false);
    assert.equal(api.state.get('leave').place,`dungeon:${from.dnum}:${from.dlevel}`);
    assert.equal(host.reflections.size,0);
    const arrived=api.state.get('arrive');assert.deepEqual(arrived.event.from,from);
    assert.equal(arrived.event.new_level,true);assert.equal(arrived.hero.place,api.hero().place);
    assert.deepEqual(arrived.event.to,{...game.u.uz,x:game.u.ux,y:game.u.uy});
    assert.deepEqual(api.state.get('arrive_copy'),arrived.event);
    details.travel=arrived;
});

await check('actual Quendor builder retains state and accepts reflection support',async()=>{
    await setup('Wizard','OPTIONS=!bones\n');
    const source=new URL('../phase2/extensions/quendor/',import.meta.url);
    const files=Object.fromEntries(fs.readdirSync(source,{recursive:true})
        .filter(n=>n.endsWith('.mjs')||n==='module.json').map(n=>[n,fs.readFileSync(new URL(n,source),'utf8')]));
    game.extensionChoices=prepareModules([{id:'quendor',entry:'index.mjs',files}]);
    assert.deepEqual(parseMods(game.extensionChoices,'quendor'),[]);
    host=await installGameExtensions();api=host.apis.get('quendor');
    init_objects();reset_mons();reset_mvitals();seed(2026);init_dungeons();
    game.u.uz={...find_level('colossal-cave').dlevel};seed(2026);await mklev();
    assert.equal(api.hero().level,'colossal-cave');
    details.builder=digest(host.states.get('quendor').snapshot());
});
await check('unchanged Quendor outside-box command creates actual hero reflections',async()=>{
    Object.assign(game.u,{ux:19,uy:10,dx:0,dy:0,utrap:0,utotype:0});
    game.multi=0;game.context.move=0;game.vision_full_recalc=1;vision_recalc(0);clearMessages();resetInputState();
    game.nhDisplay.onEmptyQueue=()=>{throw Error('unexpected Quendor prompt');};
    pushKeys('h');await moveloop_core();
    assert.equal(game.u.ux,18);const targets=api.state.get('mirror_targets');
    assert.ok(targets.some(p=>p.join(',')==='18,10,22,10'));
    assert.equal(host.reflections.size,targets.length);assert.equal(game.level.at(22,10).disp_ch,'@');
    details.outside={targets,state:digest(host.states.get('quendor').snapshot())};
});
await check('restore reconstructs transient coordinates without callbacks, paint, state or RNG',async()=>{
    const tuples=api.state.get('mirror_targets'),state=host.states.get('quendor').snapshot();
    const core=structuredClone(game.coreCtx),display=structuredClone(game.dispCtx);
    const before=digest(game.level.locations),gbuf=digest(game.gbuf);
    host.reflections.clear();restoreExtensionReflections();
    assert.equal(host.reflections.size,tuples.length);assert.deepEqual(host.states.get('quendor').snapshot(),state);
    assert.deepEqual(game.coreCtx,core);assert.deepEqual(game.dispCtx,display);
    assert.equal(digest(game.level.locations),before);assert.equal(digest(game.gbuf),gbuf);
    await docrt();await flush_screen(0);assert.equal(game.level.at(22,10).disp_ch,'@');
});
await check('free Quendor inventory refreshes reflections without moving Guardians',async()=>{
    const guardians=game.level.monsters.filter(m=>api.monster.current(m.m_id)).map(m=>[m.m_id,m.mx,m.my]);
    game.context.move=0;clearMessages();pushKeys('i');await moveloop_core();
    assert.equal(game.context.move,0);
    assert.deepEqual(game.level.monsters.filter(m=>api.monster.current(m.m_id)).map(m=>[m.m_id,m.mx,m.my]),guardians);
    assert.equal(game.level.at(22,10).disp_ch,'@');
});

console.log(JSON.stringify({checks:results.length,passed:results.filter(r=>r.pass).length,results,details},null,2));
process.exitCode=results.some(r=>!r.pass)?1:0;
