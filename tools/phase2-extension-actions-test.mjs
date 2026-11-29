import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import '../js/jsmain.js';
import { game } from '../js/gstate.js';
import { prepareModules, parseMods } from '../js/extensions.js';
import { installGameExtensions } from '../js/extension-host.js';
import { moveloop_core } from '../js/allmain.js';
import { pushKeys, resetInputState } from '../js/input.js';
import { nh_callback } from '../js/nhlua.js';
import { init_objects } from '../js/o_init.js';
import { reset_mons } from '../js/role.js';
import { reset_mvitals, remove_monster, place_monster } from '../js/makemon.js';
import { init_dungeons, find_level } from '../js/dungeon.js';
import { mklev } from '../js/mklev.js';
import { vision_recalc, TEMP_LIT } from '../js/vision.js';
import { map_invisible, unmap_object } from '../js/display.js';
import { set_levltyp } from '../js/mkmaze.js';
import { NUMMONS } from '../js/monst_data.js';
import { getRngLog } from '../js/rng.js';
import { make_blinded } from '../js/potion.js';
import { ROOM, POOL, STONE, VWALL, CROSSWALL,
    ALTAR, TREE, THRONE, FOUNTAIN, SINK, STAIRS,
    D_LOCKED, D_TRAPPED, GLYPH_INVIS_OFF, GLYPH_UNEXPLORED_OFF, GLYPH_CMAP_STONE_OFF,
    MON_OFF_MAP_BITS, MON_STILL_ARRIVING, MON_OBLITERATE } from '../js/const.js';
import { setup, seed, clearMessages, messages } from './half-damage-intrinsic-setup.mjs';

const digest = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const results = [], details = {};
async function check(name, action) {
    try { await action(); results.push({name, pass:true}); }
    catch (error) { results.push({name, pass:false, error:error.stack}); console.error(name+': '+error.message); }
}
const entry = `export function install(api) {
    function record(event, value) {
        api.state.set('events', [...(api.state.get('events') || []), {event, value}]);
    }
    api.on('cmd_before', event => {
        record('command', event.commandName);
        if (event.commandName === api.state.get('veto')) return false;
        if (event.commandName === api.state.get('handled')) return 'handled';
    });
    api.on('hero_step', event => {
        record('step', event);
        if (api.state.get('cancelStep')) return false;
        event.from.x = 79;
    });
    api.on('hero_step', event => record('step-copy', event));
    api.on('hero_bump', event => record('bump', event));
    api.on('end_turn', event => record('end', {...event, hero:api.hero()}));
}`;
const module = {id:'actions',entry:'index.mjs',files:{'index.mjs':entry,
    'module.json':JSON.stringify({id:'actions',version:1,name:'Actions',
        description:'Constructed native action controls',defaultEnabled:true,entry:'index.mjs'})}};
let run = await setup('Wizard', 'OPTIONS=!bones\n');
game.extensionChoices=prepareModules([module]);
let host=await installGameExtensions(), api=host.apis.get('actions');
const events = () => api.state.get('events') || [];
const ended = () => events().filter(e=>e.event==='end');
function reset() {
    resetInputState(); clearMessages(); api.state.set('events', []);
    for (const key of ['veto','handled','cancelStep']) api.state.set(key,null);
    game.multi=0; game.occupation=null; game._cmd_prefix_pending=false;
    game.context.move=game.context.run=game.context.mv=game.domove_attempting=0;
    game.context.travel=0; game.context.forcefight=0; game.nhcb={};
    Object.assign(game.u,{ux:31,uy:10,dx:0,dy:0,utrap:0,utotype:0});
    for(let x=27;x<=35;x++)for(let y=6;y<=14;y++){
        set_levltyp(x,y,ROOM);game.level.at(x,y).doormask=0;
    }
    game.nhDisplay.onEmptyQueue=()=>{throw Error('unexpected input past locked keys');};
    vision_recalc(0); seed();
}
async function command(keys) { pushKeys(keys); await moveloop_core(); }

await check('free command reaches end_turn with copied current hero',async()=>{
    reset();await command('i');assert.equal(ended().length,1);
    assert.equal(ended()[0].value.timeSpent,false);assert.equal(events()[0].value,'inventory');
});
await check('native tutorial callback refuses before extension admission',async()=>{
    reset();nh_callback('cmd_before','tutorial_cmd_before');await command('S');
    assert.equal(events().some(e=>e.event==='command'),false);assert.equal(ended().length,1);
    assert.equal(ended()[0].value.timeSpent,false);
});
await check('cmd_before veto is free and never executes search RNG',async()=>{
    reset();api.state.set('veto','search');const before=structuredClone(game.coreCtx);
    await command('s');assert.deepEqual(game.coreCtx,before);assert.equal(game.context.move,0);
    assert.deepEqual(events().map(e=>e.event),['command','end']);
});
await check('handled movement spends a turn without native movement',async()=>{
    reset();api.state.set('handled','moveeast');const before=structuredClone(game.coreCtx);
    await command('l');assert.equal(game.u.ux,31);assert.equal(game.context.move,1);
    assert.deepEqual(game.coreCtx,before);assert.equal(ended()[0].value.timeSpent,true);
    assert.equal(events().some(e=>e.event==='step'),false);
});
await check('handled named command records real repeat identity',async()=>{
    reset();api.state.set('handled','search');await command('#search\n');
    assert.deepEqual(events().filter(e=>e.event==='command').map(e=>e.value),['#','search']);
    api.state.set('events',[]);game.context.move=0;await command('\x01');
    assert.deepEqual(events().filter(e=>e.event==='command').map(e=>e.value),['repeat','search']);
    assert.equal(game.context.move,1);
});
await check('handled prefix is one timed command without pending direction',async()=>{
    reset();api.state.set('handled','run');await command('G');
    assert.equal(game._cmd_prefix_pending,false);assert.equal(game.context.move,1);
    assert.equal(ended().length,1);
});
await check('handled named prefix records identity without awaiting direction',async()=>{
    reset();api.state.set('handled','run');await command('#run\n');
    assert.equal(game._cmd_prefix_pending,false);assert.equal(game.context.move,1);
    assert.equal(ended().length,1);
    assert.deepEqual(events().filter(e=>e.event==='command').map(e=>e.value),['#','run']);
});
await check('admitted hero step precedes position commit and copied listeners',async()=>{
    reset();await command('l');
    const step=events().find(e=>e.event==='step').value;
    assert.deepEqual(step,{from:{x:31,y:10},to:{x:32,y:10},level:null});
    assert.deepEqual(events().find(e=>e.event==='step-copy').value,step);
    assert.equal(ended()[0].value.hero.x,32);assert.equal(ended()[0].value.timeSpent,true);
});
await check('hero_step cancellation is free and preserves source square',async()=>{
    reset();api.state.set('cancelStep',true);await command('l');
    assert.equal(game.u.ux,31);assert.equal(game.multi,0);assert.equal(game.context.move,0);
    assert.equal(events().some(e=>e.event==='step-copy'),false);
});
await check('blocked wall calls bump, never step, before free end_turn',async()=>{
    reset();set_levltyp(32,10,STONE);await command('l');
    assert.deepEqual(events().map(e=>e.event),['command','bump','end']);
    assert.equal(ended()[0].value.timeSpent,false);
});
await check('prefix admission spans passes but end_turn runs only after direction',async()=>{
    reset();await command('m');assert.equal(ended().length,0);await command('l');
    assert.deepEqual(events().filter(e=>e.event==='command').map(e=>e.value),['reqmenu','moveeast']);
    assert.equal(ended().length,1);assert.equal(game.u.ux,32);
});
await check('counted movement admits once and ends each of three steps',async()=>{
    reset();await command('3l');await moveloop_core();await moveloop_core();
    assert.equal(game.u.ux,34);assert.equal(ended().length,3);
    assert.equal(events().filter(e=>e.event==='command').length,1);
    assert.equal(events().filter(e=>e.event==='step').length,3);
});
await check('counted wait starts occupation, whose continuations skip end_turn',async()=>{
    reset();await command('3.');assert.equal(ended().length,1);assert.ok(game.occupation);
    await moveloop_core();await moveloop_core();assert.equal(ended().length,1);
    assert.equal(game.occupation,null);
});
await check('helpless pass runs no command but reaches timed end_turn',async()=>{
    reset();game.multi=-2;await moveloop_core();
    assert.deepEqual(events().map(e=>e.event),['end']);assert.equal(ended()[0].value.timeSpent,true);
});
await check('gameover skips extension callbacks',async()=>{
    reset();game.program_state.gameover=true;await moveloop_core();
    assert.deepEqual(events(),[]);game.program_state.gameover=false;
});
await check('native free command works with absent extension host',async()=>{
    reset();game.extensionHost=null;await command('i');assert.equal(game.context.move,0);
    assert.deepEqual(events(),[]);game.extensionHost=host;
});

await check('getmap copies native door flags and numeric remembered glyph',async()=>{
    reset();await api.des.door('locked',33,10);game.level.at(33,10).doormask|=D_TRAPPED;
    map_invisible(33,10);const view=api.map.getmap(33,10);
    assert.equal(view.glyph,GLYPH_INVIS_OFF);assert.equal(view.mapchr,'+');
    assert.equal(view.flags.locked,true);assert.equal(view.flags.trapped,true);
    view.flags.locked=false;assert.ok(game.level.at(33,10).doormask&D_LOCKED);
});
await check('getmap native union aliases, map characters and absent stairway',()=>{
    const loc=game.level.at(34,10);loc.looted=7;loc.altarmask=8;
    for(const [typ,flags] of [[ALTAR,{shrine:true}],[TREE,{looted:true,swarm:true}],
        [THRONE,{looted:true}],[FOUNTAIN,{looted:true,warned:true}],
        [SINK,{pudding:true,dishwasher:true,ring:true}],[STAIRS,{}]]){
        loc.typ=typ;assert.deepEqual(api.map.getmap(34,10).flags,flags);
    }
    loc.typ=CROSSWALL;assert.equal(api.map.getmap(34,10).mapchr,'-');
    loc.remembered_glyph=undefined;assert.equal(api.map.getmap(34,10).glyph,GLYPH_UNEXPLORED_OFF);
});
await check('getmap distinguishes native forgotten stone from unexplored memory',()=>{
    reset();
    const loc=game.level.at(34,10);
    loc.seenv=0;
    game.level.flags.hero_memory=true;
    map_invisible(34,10);
    unmap_object(34,10);
    assert.equal(loc.remembered_glyph,null);
    assert.equal(api.map.getmap(34,10).glyph,GLYPH_CMAP_STONE_OFF);
});
await check('map off-grid rejects before mutation and consumes no RNG',async()=>{
    const before=structuredClone(game.coreCtx), loc=digest(game.level.locations);
    assert.throws(()=>api.map.getmap(0,10),TypeError);
    assert.throws(()=>api.map.isLit(80,10),TypeError);
    await assert.rejects(api.map.canSee(1,21),TypeError);
    await assert.rejects(api.map.setStructure(31,10,'lava'),TypeError);
    assert.deepEqual(game.coreCtx,before);assert.equal(digest(game.level.locations),loc);
});
await check('canSee updates vision while isLit reads light without recalculation',async()=>{
    reset();assert.equal(await api.map.canSee(32,10),true);
    game.level.at(33,10).lit=false;game.viz_array[10][33]|=TEMP_LIT;
    game.vision_full_recalc=1;assert.equal(api.map.isLit(33,10),true);assert.equal(game.vision_full_recalc,1);
    await make_blinded(4,false);assert.equal(await api.map.canSee(32,10),false);
    await make_blinded(0,false);vision_recalc(0);
});
await check('structure order preserves hero/object blockers; open door exception',async()=>{
    reset();assert.equal(await api.map.setStructure(31,10,'closed door'),false);
    assert.equal(await api.map.setStructure(31,10,'open door'),true);
    const obj=await api.createObject({id:'dagger'},33,10);
    assert.ok(obj);assert.equal(await api.map.setStructure(33,10,'closed door'),false);
    assert.equal(await api.map.setStructure(33,10,'open door'),true);
});
await check('structure updates door orientation, vision and redraw with zero RNG',async()=>{
    reset();set_levltyp(32,9,VWALL);set_levltyp(34,9,VWALL);
    const rng=structuredClone(game.coreCtx);
    assert.equal(await api.map.setStructure(33,9,'locked door'),true);
    assert.equal(game.level.at(33,9).horizontal,true);
    assert.equal(api.map.getmap(33,9).flags.locked,true);
    assert.equal(await api.map.setStructure(33,9,'locked door'),false);
    assert.equal(await api.map.setStructure(33,9,'vertical wall'),true);
    assert.equal(game.level.at(33,9).horizontal,false);assert.deepEqual(game.coreCtx,rng);
});
await check('pool refuses occupied conversion before open-door exception',async()=>{
    reset();set_levltyp(31,10,POOL);
    assert.equal(await api.map.setStructure(31,10,'open door'),false);
    set_levltyp(31,10,ROOM);
});

let ordinaryMon;
await check('step uses real monster allocation and preserves sleep/track/frozen state',async()=>{
    reset();ordinaryMon=await api.des.monster({id:'human',x:29,y:8,peaceful:true,asleep:true});
    const live=game.level.monsters.find(m=>m.m_id===ordinaryMon.mid);
    const before={track:structuredClone(live.mtrack),sleep:live.msleeping,frozen:live.mfrozen};
    const rng=structuredClone(game.coreCtx);
    assert.equal(await api.step(live.m_id,31,8),true);assert.deepEqual([live.mx,live.my],[30,8]);
    assert.deepEqual({track:live.mtrack,sleep:live.msleeping,frozen:live.mfrozen},before);
    assert.equal(game.level.monAt.has('29,8'),false);assert.equal(game.level.monAt.get('30,8'),live);
    assert.deepEqual(game.coreCtx,rng);assert.equal(api.monster.current(live.m_id),null);
});
await check('step rejects held actor and prevents diagonal doorway entry',async()=>{
    const live=game.level.monsters.find(m=>m.m_id===ordinaryMon.mid);
    game.u.ustuck=live;assert.equal(await api.step(live.m_id,32,8),false);game.u.ustuck=null;
    remove_monster(live.mx,live.my);place_monster(live,29,8);
    await api.des.door('open',30,9);
    assert.equal(await api.step(live.m_id,30,9),true);assert.deepEqual([live.mx,live.my],[30,8]);
    await assert.rejects(api.step(live.m_id,0,1),TypeError);
});
await check('native placement clears off-map bits but retains arrival and terrain flags',()=>{
    const live=game.level.monsters.find(m=>m.m_id===ordinaryMon.mid);
    const retained=MON_STILL_ARRIVING|MON_OBLITERATE|0x70000000;
    remove_monster(live.mx,live.my);
    live.mstate=retained|MON_OFF_MAP_BITS;
    const before=structuredClone(game.coreCtx);
    place_monster(live,30,8);
    assert.equal(live.mstate,retained);
    assert.equal(game.level.monAt.get('30,8'),live);
    assert.deepEqual(game.coreCtx,before);
    live.mstate=0;
});
await check('step retains native eel goodpos RNG conflict as explicit diagnostic',async()=>{
    clearMessages();
    set_levltyp(28,7,POOL);
    const eel=await api.des.monster({id:'giant eel',x:28,y:7,peaceful:true});
    assert.ok(eel);seed();await api.step(eel.mid,30,7);
    const draws=getRngLog();assert.ok(draws.some(line=>/^rn2\(13\)=/.test(line)));
    details.eelGoodposDiagnostic={calls:draws.length,sha256:digest(draws),contract:'native goodpos draws; API zero-RNG wording unresolved'};
});

// Real supplied callbacks, builders and native commands. Only hero placement
// and command setup are constructed; no module body or callback is replaced.
await check('unchanged supplied Quendor installs and builds through native mklev',async()=>{
    run=await setup('Wizard','OPTIONS=!bones\n');
    const source=new URL('../phase2/extensions/quendor/',import.meta.url);
    const files=Object.fromEntries(fs.readdirSync(source,{recursive:true})
        .filter(n=>n.endsWith('.mjs')||n==='module.json').map(n=>[n,fs.readFileSync(new URL(n,source),'utf8')]));
    game.extensionChoices=prepareModules([{id:'quendor',entry:'index.mjs',files}]);
    assert.deepEqual(parseMods(game.extensionChoices,'quendor'),[]);
    host=await installGameExtensions();api=host.apis.get('quendor');
    init_objects();reset_mons();reset_mvitals();seed(2026);init_dungeons();
    game.u.uz={...find_level('colossal-cave').dlevel};seed(2026);await mklev();
    assert.equal(api.hero().level,'colossal-cave');
    assert.equal(api.state.get('mirror_a'),4);
    details.build={state:digest(host.states.get('quendor').snapshot()),rngCalls:getRngLog().length};
});
await check('owned current lookup copies HP and respects declaration ownership',()=>{
    const live=game.level.monsters.find(m=>m.data.pmidx>=NUMMONS);
    assert.ok(live);const view=api.monster.current(live.m_id);assert.ok(view);
    assert.equal(view.hp,live.mhp);view.hp=1;assert.notEqual(live.mhp,1);
    details.guardians=game.level.monsters.filter(m=>api.monster.current(m.m_id)).map(m=>[m.m_id,m.mx,m.my]);
});
await check('actual rotating lever prompts, cancels freely, then moves and rotates once',async()=>{
    const roles=api.state.get('lever_roles'), points=[[21,9],[25,11],[25,9],[21,11]];
    const index=roles.indexOf('clockwise'), [x,y]=points[index];
    const from={x,y:10};Object.assign(game.u,{ux:from.x,uy:from.y,dx:0,dy:0,utrap:0,utotype:0});
    game.multi=0;game.context.move=0;game.vision_full_recalc=1;vision_recalc(0);clearMessages();resetInputState();
    const key=y<10?'k':'j', old=api.state.get('mirror_a');
    game.nhDisplay.onEmptyQueue=()=>{throw Error('unexpected Quendor prompt');};
    await command(key+'n');assert.equal(game.u.uy,10);assert.equal(game.context.move,0);
    assert.equal(api.state.get('mirror_a'),old);
    assert.match(messages(),/Pull it\?/);
    await command(key+'y');assert.deepEqual([game.u.ux,game.u.uy],[x,y]);
    assert.equal(api.state.get('mirror_a'),1+old%4);assert.equal(game.context.move,1);
    assert.match(messages(),/Hidden gears clatter within the walls/);
    details.lever={roles,index,from,to:[x,y],before:old,after:api.state.get('mirror_a'),
        state:digest(host.states.get('quendor').snapshot()),messages:messages(),rng:digest(getRngLog())};
});

console.log(JSON.stringify({checks:results.length,passed:results.filter(r=>r.pass).length,
    results,details},null,2));
process.exitCode=results.some(r=>!r.pass)?1:0;
