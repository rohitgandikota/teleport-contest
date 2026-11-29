import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import '../js/jsmain.js';
import { game } from '../js/gstate.js';
import { prepareModules, parseMods } from '../js/extensions.js';
import { installGameExtensions, extensionDungeonData } from '../js/extension-host.js';
import { init_objects } from '../js/o_init.js';
import { reset_mons } from '../js/role.js';
import { reset_mvitals } from '../js/makemon.js';
import { init_dungeons, find_level } from '../js/dungeon.js';
import { dungeon as nativeDungeons } from '../js/dungeon_data.js';
import { mklev } from '../js/mklev.js';
import { getRngLog } from '../js/rng.js';
import { ROOM } from '../js/const.js';
import { ONAMES } from '../js/objects_data.js';
import { show_glyph_cell } from '../js/display.js';
import { cmap_names } from '../js/drawing_data.js';
import { do_screen_description } from '../js/pager.js';
import { selection_getpoint } from '../js/selvar.js';
import { gamestate_encode, gamestate_decode } from '../js/save.js';
import { setup, seed } from './half-damage-intrinsic-setup.mjs';

const source = new URL('../phase2/extensions/quendor/', import.meta.url);
const files = Object.fromEntries(fs.readdirSync(source, { recursive: true })
    .filter(name => name.endsWith('.mjs') || name === 'module.json')
    .map(name => [name, fs.readFileSync(new URL(name, source), 'utf8')]));
const choices = () => {
    const choices = prepareModules([{ id: 'quendor', entry: 'index.mjs', files }]);
    assert.deepEqual(parseMods(choices, 'quendor'), []);
    return choices;
};
const digest = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
let checks = 0;
const failures = [], levels = [];
async function check(name, action) {
    checks++;
    try { await action(); } catch (error) { failures.push({ name, error: error.stack }); console.error(name + ': ' + error.message); }
}
await setup('Wizard', 'OPTIONS=!bones\n');
game.extensionChoices = choices();
let host, api;
await check('real supplied module loads/installs before table resets without RNG', async () => {
    const before = structuredClone(game.coreCtx);
    host = await installGameExtensions(); api = host.apis.get('quendor');
    assert.deepEqual(game.coreCtx, before);
    assert.equal(host.registry.modules[0].namespace, 'quendor');
    assert.deepEqual([host.types.objects.length, host.types.monsters.length, host.types.artifacts.length], [6,5,1]);
    assert.equal(host.builders.size, 5);
    assert.equal(api.state.get('schema_version'), 5);
    assert.equal(host.hooks.has('end_turn'), true);
});
await check('Sokoban rewrite is exact and leaves every other input entry identical', () => {
    const rewrite = extensionDungeonData(nativeDungeons), branch = host.registry.definitions[0].definition;
    for (let i = 0; i < nativeDungeons.length; i++) {
        if (nativeDungeons[i].name !== 'Sokoban') assert.equal(rewrite[i], nativeDungeons[i]);
        else assert.deepEqual(rewrite[i], { name: 'Sokoban', base:5, alignment:'neutral',
            flags:['mazelike'], entry:-1, levels:branch.levels.map((level,i)=>({name:level.id,base:5-i})) });
    }
});
init_objects(); reset_mons(); reset_mvitals(); seed(2026); init_dungeons();
await check('native dungeon placement puts all five IDs in reverse floor order and sets top role', () => {
    const branch = game.dungeons[game.sokoban_dnum];
    assert.equal(branch.num_dunlevs, 5); assert.equal(branch.entry_lev, 5);
    for (const [i, level] of host.registry.definitions[0].definition.levels.entries()) {
        assert.deepEqual(find_level(level.id).dlevel, {dnum:game.sokoban_dnum,dlevel:5-i});
        assert.equal(find_level(level.id).rndlevs, 0);
    }
    assert.deepEqual(game.sokoend_level, {dnum:game.sokoban_dnum,dlevel:1});
});
await check('off-branch real module end_turn callbacks execute without mutation or RNG', async () => {
    const before=structuredClone(game.coreCtx), u=api.hero();
    assert.equal(u.level,null); assert.equal(u.zone,null);
    await host.dispatch('end_turn', {moved:false});
    assert.deepEqual(game.coreCtx,before); assert.deepEqual(api.hero(),u);
});
for (const [index, level] of host.registry.definitions[0].definition.levels.entries()) {
    await check(`actual native mklev/load_special executes supplied ${level.id} builder`, async () => {
        game.u.uz = { ...find_level(level.id).dlevel };
        seed(2026 + index);
        await mklev();
        assert.equal(host.building,false); assert.equal(game.coder,null);
        assert.equal(api.hero().level,level.id); assert.equal(api.hero().zone,null);
        assert.ok(game.level.mapDescriptions.length > 0);
        assert.ok(game.stairs);
        assert.equal(game.level.flags.rndmongen,1);
        assert.equal(game.level.flags.is_maze_lev,1);
        assert.equal(!!game.level.flags.sokoban_rules,index===1);
        const rng=getRngLog();
        assert.match(rng[0],/^rn2\(3\)=/); assert.match(rng[1],/^rn2\(2\)=/);
        if (index === 0) {
            const guides=game.level.objects.filter(obj=>host.types.objects.find(type=>type.index===obj.otyp)?.id==='quendor:visitor_guide');
            assert.equal(guides.length,1);
            assert.ok(game.level.monsters.some(mon=>mon.data.pmidx===host.types.monsters.find(t=>t.id==='quendor:stone_guardian').index));
            assert.equal(api.state.get('mirror_a'),4);
            assert.equal(api.state.get('lever_roles').length,4);
        }
        if (index === 2) assert.ok(game.level.monsters.some(mon=>mon.minvis && mon.perminvis
            && host.types.monsters.find(type=>type.index===mon.data.pmidx)?.id==='quendor:grue'));
        if (index === 3) assert.ok(game.level.monsters.some(mon=>mon.minvent.some(obj=>obj.otyp===ONAMES.AXE)));
        if (index === 4) assert.ok(game.level.objects.some(obj=>obj.cobj?.length>0
            && host.types.objects.some(type=>type.index===obj.otyp)));
        levels.push({ id:level.id, objects:game.level.objects.length, monsters:game.level.monsters.length,
            descriptions:game.level.mapDescriptions.length, rngCalls:rng.length,
            mapSHA256:digest(game.level.locations), stateSHA256:digest(host.states.get('quendor').snapshot()) });
    });
}
await check('runtime builders restore coder and coordinates and keep live level flags', async () => {
    const before={coder:game.coder,xstart:game.xstart,ystart:game.ystart,xsize:game.xsize,ysize:game.ysize};
    const flags=structuredClone(game.level.flags);
    game.level.at(70,19).typ=ROOM;
    await api.des.trap({type:'arrow',x:70,y:19,seen:true});
    assert.ok(game.level.traps.some(trap=>trap.tx===70&&trap.ty===19));
    for(const [key,value] of Object.entries(before)) assert.equal(game[key],value);
    assert.deepEqual(game.level.flags,flags);
});
await check('nested container callback gets only a copied view and retains actual ownership', async () => {
    let seen, child;
    const box=await api.des.object({id:'large box',x:72,y:19,contents:async view=>{
        seen=view; view.quantity=200; child=await api.des.object({id:'dagger',quantity:2});
    }});
    const live=game.level.objects.find(obj=>obj.o_id===box.oid);
    assert.equal(live.quan,1);assert.equal(seen.quantity,200);
    assert.equal(live.cobj.length,1);assert.equal(live.cobj[0].o_id,child.oid);
    assert.equal(child.quantity,2);assert.equal(live.cobj[0].ocontainer,live);
});
await check('monster inventory callback gets copied view and native wearing runs', async () => {
    let seen, armor;
    const mon=await api.des.monster({id:'human',x:74,y:19,peaceful:true,inventory:async view=>{
        seen=view;view.peaceful=false;armor=await api.des.object({id:'leather armor',spe:0,buc:'uncursed'});
    }});
    const live=game.level.monsters.find(m=>m.m_id===mon.mid);
    assert.equal(seen.mid,mon.mid);assert.equal(live.mpeaceful,1);
    assert.equal(live.minvent.length,1);assert.equal(live.minvent[0].o_id,armor.oid);
    assert.ok(live.minvent[0].owornmask);
});
await check('copied hero and monster queries spend no RNG', () => {
    const before=structuredClone(game.coreCtx);
    const h=api.hero(-3);assert.equal(h.carries,false);h.inventory.push({bad:true});
    for(const mon of game.level.monsters){const view=api.monsterAt(mon.mx,mon.my);
        if(view){const x=mon.mx;view.x=2;assert.equal(mon.mx,x);}}
    api.monsters();assert.deepEqual(game.coreCtx,before);
});
await check('landmark draws background only and farlook uses its declared text', async () => {
    const x=70,y=18,loc=game.level.at(x,y);loc.typ=ROOM;loc.seenv=255;
    await api.des.map_description({x,y,text:'a marker on the floor',glyph:'!',color:'yellow'});
    show_glyph_cell(x,y,'.',7,false,0,{kind:'cmap',cmap:cmap_names.S_room});
    assert.equal(loc.disp_ch,'!');assert.equal(loc.disp_color,11);
    assert.match(do_screen_description({x,y},true).out_str,/a marker on the floor/);
    show_glyph_cell(x,y,'I',7,false,0,{kind:'invis'});assert.equal(loc.disp_ch,'I');
    await assert.rejects(api.des.map_description({x,y,text:'duplicate'}),/duplicate/);
});
await check('plain background farlook, trap priority and unseen squares retain their contracts', async () => {
    const x=71,y=18,loc=game.level.at(x,y);loc.typ=ROOM;loc.seenv=255;
    await api.des.map_description({x,y,text:'a plain floor marker'});
    show_glyph_cell(x,y,'.',7,false,0,{kind:'cmap',cmap:cmap_names.S_room});
    assert.equal(loc.disp_ch,'.');
    assert.equal(do_screen_description({x,y},true).firstmatch,'a plain floor marker');
    show_glyph_cell(x,y,'^',3,false,0,{kind:'cmap',cmap:cmap_names.S_arrow_trap});
    assert.equal(loc.disp_ch,'^');
    // Farlook substitutes text for any cmap, including a visible trap.
    assert.equal(do_screen_description({x,y},true).firstmatch,'a plain floor marker');
    const unseen=game.level.at(70,18);unseen.seenv=0;
    show_glyph_cell(70,18,' ',7,false,0,{kind:'cmap',cmap:cmap_names.S_stone});
    assert.equal(unseen.disp_ch,' ');
});
await check('runtime selection is synchronous, absolute and restores the previous coder origin', async () => {
    const before={coder:game.coder,xstart:game.xstart,ystart:game.ystart,xsize:game.xsize,ysize:game.ysize};
    const rng=structuredClone(game.coreCtx), flags=structuredClone(game.level.flags);
    const area=api.selection.area(70,17,71,17);
    assert.equal(area instanceof Promise,false);
    assert.equal(selection_getpoint(70,17,area),1);
    assert.equal(selection_getpoint(71,17,area),1);
    assert.equal(selection_getpoint(72,17,area),0);
    await api.des.region(area,'unlit');
    assert.equal(game.level.at(70,17).lit,false);
    for(const [key,value] of Object.entries(before))assert.equal(game[key],value);
    assert.deepEqual(game.level.flags,flags);assert.deepEqual(game.coreCtx,rng);
});
await check('native level codec retains independent landmark values', () => {
    const descriptions=structuredClone(game.level.mapDescriptions);
    const saved=gamestate_decode(gamestate_encode(game.level));
    assert.deepEqual(saved.mapDescriptions,descriptions);
    saved.mapDescriptions[0].text='saved copy only';
    assert.deepEqual(game.level.mapDescriptions,descriptions);
});
await check('no modules leaves native dungeon inputs and table counts unchanged', async () => {
    const rng=structuredClone(game.coreCtx);
    game.extensionChoices=[];
    const empty=await installGameExtensions();
    assert.deepEqual(game.coreCtx,rng);
    assert.equal(extensionDungeonData(nativeDungeons),nativeDungeons);
    assert.equal(empty.builders.size,0);assert.equal(empty.registry.modules.length,0);
    assert.deepEqual(empty.types,{objects:[],monsters:[],artifacts:[]});
    init_objects();reset_mons();reset_mvitals();seed(3030);init_dungeons();
    assert.equal(game.dungeons[game.sokoban_dnum].num_dunlevs,4);
});
await check('independent in-memory module installs and builds a one-level native replacement', async () => {
    const module={id:'workshop',entry:'entry.mjs',files:{
        'module.json':JSON.stringify({id:'workshop',version:1,name:'Workshop',
            description:'A generic one-level construction control.',defaultEnabled:true,entry:'entry.mjs',replaces:'sokoban'}),
        'entry.mjs':`export const definition={id:'workshop',nativeRole:'sokoban',displayName:'Workshop',
            direction:'up',levels:[{id:'workshop-floor',completionState:'workshop_done',build:async api=>{
                await api.des.level_init({style:'solidfill',fg:' ',lit:0});
                await api.des.level_flags('mazelevel','nomongen','noflip');
                await api.des.map({x:10,y:5,map:'-----\\n|...|\\n-----'});
                await api.des.region(api.selection.area(1,1,3,1),'lit');
                await api.des.stair('down',1,1);
                await api.des.object({id:'dagger',x:2,y:1});
                await api.des.map_description({x:2,y:1,text:'a workshop bench'});
                api.state.set('built',true);
            }}]};
            export function install(api){api.state.set('installed',true);}`,
    }};
    game.extensionChoices=prepareModules([module]);
    const generic=await installGameExtensions();
    assert.equal(generic.apis.get('workshop').state.get('installed'),true);
    init_objects();reset_mons();reset_mvitals();seed(3031);init_dungeons();
    assert.equal(game.dungeons[game.sokoban_dnum].num_dunlevs,1);
    game.u.uz={...find_level('workshop-floor').dlevel};await mklev();
    assert.equal(generic.apis.get('workshop').hero().level,'workshop-floor');
    assert.equal(generic.apis.get('workshop').state.get('built'),true);
    assert.ok(game.level.objects.some(obj=>obj.otyp===ONAMES.DAGGER&&obj.ox===12&&obj.oy===6));
    assert.deepEqual(game.level.mapDescriptions,[{position:[12,6],text:'a workshop bench'}]);
});
console.log(JSON.stringify({checks,passed:checks-failures.length,failures,levels,
    kind:'constructed native startup/table/builders, supplied module bytes unchanged'}));
if(failures.length)process.exitCode=1;
