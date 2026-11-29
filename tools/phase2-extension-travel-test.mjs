// Constructed native-owner controls. These do not continue the official undo route.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import '../js/jsmain.js';
import { game } from '../js/gstate.js';
import { prepareModules, parseMods } from '../js/extensions.js';
import { installGameExtensions } from '../js/extension-host.js';
import { init_objects } from '../js/o_init.js';
import { reset_mons } from '../js/role.js';
import { reset_mvitals } from '../js/makemon.js';
import { init_dungeons, find_level, u_on_rndspot } from '../js/dungeon.js';
import { mklev } from '../js/mklev.js';
import { deferred_goto, UTOTYPE_DEFERRED } from '../js/do.js';
import { u_on_newpos } from '../js/teleport.js';
import { t_at } from '../js/mon.js';
import { punish } from '../js/read.js';
import { bury_an_obj } from '../js/dig.js';
import { tamedog } from '../js/dog.js';
import { mksobj, add_to_container } from '../js/mkobj.js';
import { begin_burn } from '../js/timeout.js';
import { vision_reset, vision_recalc } from '../js/vision.js';
import { docrt, flush_screen } from '../js/display.js';
import { moveloop_core } from '../js/allmain.js';
import { pushKeys, resetInputState } from '../js/input.js';
import { getRngLog } from '../js/rng.js';
import { gamestate_encode, gamestate_decode } from '../js/save.js';
import { ONAMES } from '../js/objects_data.js';
import { TT_WEB, TT_BURIEDBALL, OBJ_FLOOR, OBJ_CONTAINED, FROMOUTSIDE, IRONBARS, MOAT } from '../js/const.js';
import { setup, seed, clearMessages, messages } from './half-damage-intrinsic-setup.mjs';

const results = [], details = {};
const hash = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
async function check(name, fn) {
    try { await fn(); results.push({name, pass:true}); }
    catch (error) { results.push({name, pass:false, error:error.stack}); console.error(name + ': ' + error.message); }
}
function fixture(options) {
    return {id:'travel', entry:'index.mjs', files:{
        'module.json':JSON.stringify({id:'travel',version:1,name:'Travel',description:'Native travel controls',
            entry:'index.mjs',defaultEnabled:true}),
        'index.mjs':`const options=${JSON.stringify(options)};
            async function build(api,id) {
                api.state.set(id+'_builds',(api.state.get(id+'_builds')||0)+1);
                await api.des.level_init({style:'solidfill',fg:'.',lit:1});
                await api.des.level_flags('mazelevel','nomongen','noflip');
                if (!options.wholeMap) await api.des.teleport_region({dir:'up',
                    region:options.region||[40,8,40,8],region_islev:1,
                    exclude:options.exclude||[-1,-1,-1,-1],exclude_islev:1});
                await api.des.teleport_region({dir:'down',region:[40,9,40,9],region_islev:1});
                for (const zone of options.zones||[]) await api.des.exclusion({...zone,region:zone.region.map((v,i)=>i%2?v:v-1)});
                if(id==='upper') {
                    const mode=api.state.get('target_mode');
                    if(mode==='wall') await api.map.setStructure(50,10,'iron bars');
                    if(mode==='monster') await api.des.monster({id:'human',x:49,y:10,peaceful:true});
                    if(mode==='pool') {
                        await api.des.terrain(49,10,'}');
                        api.state.set('upper_support',[50,10]);
                    }
                    if(mode==='pit') {
                        await api.des.trap({type:'pit',x:49,y:10});
                        await api.createObject({id:'apple'},50,10);
                    }
                }
            }
            export const definition={id:'travel',nativeRole:'sokoban',direction:'up',displayName:'Travel',
                levels:[{id:'lower',completionState:'lower_complete',floatState:'lower_support',
                    build:api=>build(api,'lower')},
                    {id:'upper',completionState:'upper_complete',floatState:'upper_support',
                    build:api=>build(api,'upper')}]};
            export function install(api) {
                const record=(event,value)=>api.state.set('events',[...(api.state.get('events')||[]),{event,value}]);
                api.on('level_leave',()=>record('leave',api.hero()));
                api.on('level_travel',async event=>{
                    record('arrival',{event,hero:api.hero()});
                    if(api.state.get('try_duplicate')) api.state.set('duplicate',await api.transfer('lower',''));
                    const at=api.state.get('callback_landing');
                    if(at) await api.teleport(...at);
                    if(api.state.get('arrival_message')) await api.pline('Arrival listener.');
                    record('after_listener',api.hero());
                });
                api.on('cmd_before',event=>record('command',{command:event.commandName,hero:api.hero()}));
                api.on('end_turn',async event=>{
                    record('end',{...event,hero:api.hero()});
                    if(api.state.get('queue_at_end')) {
                        api.state.set('queue_at_end',false);
                        await api.transfer('upper','');
                    }
                });
            }`,
    }};
}
let host, api, run;
async function fresh(options={}) {
    run=await setup('Wizard','OPTIONS=!bones\n');
    game.extensionChoices=prepareModules([fixture(options)]);
    assert.deepEqual(parseMods(game.extensionChoices,'travel'),[]);
    host=await installGameExtensions();api=host.apis.get('travel');
    init_objects();reset_mons();reset_mvitals();seed(2026);init_dungeons();
    game.u.uz={...find_level('lower').dlevel};game.u.uz0={...game.u.uz};
    await mklev();await u_on_newpos(31,10);
    game.multi=0;game.context.move=0;game.occupation=null;game.u.utotype=0;
    resetInputState();vision_reset();vision_recalc(0);await docrt();await flush_screen(1);
    clearMessages();run._pendingAnimFrames=[];seed();
}
const draws=()=>getRngLog().filter(line=>/^(rn1|rn2|rnd|d)\(/.test(line));
const pos=()=>[game.u.ux,game.u.uy];
const events=()=>api.state.get('events')||[];
const arrived=()=>events().find(row=>row.event==='arrival').value;
const physical=()=>({hero:pos(),level:{...game.u.uz},turn:game.moves,multi:game.multi,
    trap:[game.u.utrap,game.u.utraptype],pending:game.context.extensionTransfer,
    scheduled:[game.u.utotype,game.u.utolev,game.dfr_post_msg],
    rng:structuredClone(game.coreCtx),cells:hash(game.level.locations),
    objects:game.level.objects.map(o=>[o.o_id,o.where,o.ox,o.oy]),
    monsters:game.level.monsters.map(m=>[m.m_id,m.mx,m.my,m.mhp])});
async function command(keys) {pushKeys(keys);await moveloop_core();}

await check('exact teleport releases trap and counted motion without time, RNG or materialization',async()=>{
    await fresh();game.u.utrap=4;game.u.utraptype=TT_WEB;game.multi=7;
    const turn=game.moves;assert.equal(await api.teleport(35,10),true);
    assert.deepEqual(pos(),[35,10]);assert.deepEqual([game.u.ux0,game.u.uy0],[31,10]);
    assert.equal(game.u.utrap,0);assert.equal(game.multi,0);assert.equal(game.moves,turn);
    assert.deepEqual(draws(),[]);assert.doesNotMatch(messages(),/materialize/);
    game.multi=6;assert.equal(await api.teleport(35,10),true);assert.equal(game.multi,0);
});
await check('invalid coordinates, blocked terrain and occupied destinations refuse atomically',async()=>{
    await fresh();await api.map.setStructure(34,10,'vertical wall');
    await api.des.terrain(35,10,'}');
    await api.des.monster({id:'human',x:36,y:10,peaceful:true});seed();
    for(const pair of [[0,10],[80,10],[31,-1],[31,21],[31.5,10],[31,undefined]]) {
        const before=physical();await assert.rejects(api.teleport(...pair),TypeError);assert.deepEqual(physical(),before);
    }
    for(const pair of [[34,10],[35,10],[36,10]]) {
        const before=physical();assert.equal(await api.teleport(...pair),false);assert.deepEqual(physical(),before);
    }
});
await check('closed doors count as ACCESSIBLE and terrain switching blocks levitation first',async()=>{
    await fresh();await api.map.setStructure(34,10,'closed door');
    game.u.intrinsic.HLevitation=FROMOUTSIDE;
    assert.equal(await api.teleport(34,10),true);assert.deepEqual(pos(),[34,10]);
    assert.ok(game.u.blocked.LEVITATION & FROMOUTSIDE);assert.match(messages(),/can't levitate in here/);
});
await check('active float support admits a pool and avoids native drowning',async()=>{
    await fresh();await api.des.terrain(35,10,'}');api.state.set('lower_support',[35,10]);
    const hp=game.u.uhp;seed();assert.equal(await api.teleport(35,10),true);
    assert.deepEqual(pos(),[35,10]);assert.equal(game.u.uhp,hp);assert.equal(!!game.u.uinwater,false);
    assert.deepEqual(draws(),[]);assert.doesNotMatch(messages(),/water|drown/);
});
await check('exact arrival applies the real destination pit rather than only changing coordinates',async()=>{
    await fresh();await api.des.trap({type:'pit',x:35,y:10});const hp=game.u.uhp;seed();
    assert.equal(await api.teleport(35,10),true);assert.ok(game.u.utrap>0);assert.ok(game.u.uhp<hp);
    assert.match(messages(),/fall into a pit/);assert.ok(draws().some(line=>line.startsWith('rnd(6)=')));
});
await check('real buried punishment ball is unearthed and carried with a new native chain',async()=>{
    await fresh();await punish(null);const ball=game.u.uball;
    await bury_an_obj(ball,null);assert.equal(game.u.utraptype,TT_BURIEDBALL);
    assert.ok(game.level.buriedobjs.includes(ball));clearMessages();
    assert.equal(await api.teleport(35,10),true);assert.equal(game.u.uball,ball);
    assert.equal(game.level.buriedobjs.includes(ball),false);assert.equal(game.u.utrap,0);
    assert.equal(ball.where,OBJ_FLOOR);assert.deepEqual([ball.ox,ball.oy],[35,10]);
    assert.ok(game.u.uchain);assert.deepEqual([game.u.uchain.ox,game.u.uchain.oy],[35,10]);
});
await check('single-square random arrival draws x then y and invokes teleds',async()=>{
    await fresh();game.u.utrap=3;game.u.utraptype=TT_WEB;game.multi=5;
    assert.equal(await api.teleport(),true);assert.deepEqual(pos(),[40,8]);
    assert.deepEqual(draws(),['rn2(1)=0','rn2(1)=0']);
    assert.equal(game.u.utrap,0);assert.equal(game.multi,0);
});
await check('native u_on_rndspot keeps its coordinate-only landing owner',async()=>{
    await fresh();game.u.utrap=3;game.u.utraptype=TT_WEB;game.multi=5;
    await u_on_rndspot(1);assert.deepEqual(pos(),[40,8]);
    assert.equal(game.u.utrap,3);assert.equal(game.multi,5);
    assert.deepEqual(draws(),['rn2(1)=0','rn2(1)=0']);
});
await check('single-square random arrival deletes a destroyable trap and relocates its monster',async()=>{
    await fresh();await api.des.trap({type:'pit',x:40,y:8});
    const view=await api.des.monster({id:'human',x:40,y:8,peaceful:true});
    const mon=game.level.monsters.find(m=>m.m_id===view.mid);mon.mtrapped=1;seed();
    assert.equal(await api.teleport(),true);assert.deepEqual(pos(),[40,8]);assert.equal(t_at(40,8),null);
    assert.equal(mon.mtrapped,0);assert.notDeepEqual([mon.mx,mon.my],[40,8]);
    assert.deepEqual(draws().slice(0,2),['rn2(1)=0','rn2(1)=0']);assert.ok(draws().length>2);
    details.singleMonster={draws:draws(),position:[mon.mx,mon.my]};
});
await check('200 rejected attempts precede column-major destructive trap fallback',async()=>{
    await fresh({region:[40,8,41,8]});
    await api.des.trap({type:'pit',x:40,y:8});await api.des.trap({type:'pit',x:41,y:8});seed();
    assert.equal(await api.teleport(),true);assert.deepEqual(pos(),[40,8]);
    assert.equal(t_at(40,8),null);assert.ok(t_at(41,8));assert.equal(draws().length,400);
    assert.ok(draws().every((line,i)=>line.startsWith(i%2?'rn2(1)=':'rn2(2)=')));
    details.fallbackRng=hash(draws());
});
await check('region exclusion and both teleport zone kinds are honored',async()=>{
    for(const options of [{region:[40,8,41,8],exclude:[40,8,40,8]},
        {region:[40,8,41,8],zones:[{type:'teleport-up',region:[40,8,40,8]}]},
        {region:[40,8,41,8],zones:[{type:'teleport',region:[40,8,40,8]}]}]) {
        await fresh(options);assert.equal(await api.teleport(),true);assert.deepEqual(pos(),[41,8]);
    }
});
await check('undestroyable portal exhausts native attempts, reports impossible and leaves hero',async()=>{
    await fresh();await api.des.trap({type:'magic portal',x:40,y:8});seed();
    assert.equal(await api.teleport(),false);assert.deepEqual(pos(),[31,10]);assert.ok(t_at(40,8));
    assert.equal(draws().length,400);assert.match(messages(),/Couldn't place lregion type 5!/);
});
await check('absent up-arrival region draws from the entire map with native bounds',async()=>{
    await fresh({wholeMap:true});assert.equal(await api.teleport(),true);
    assert.match(draws()[0],/^rn2\(79\)=/);assert.match(draws()[1],/^rn2\(21\)=/);
    assert.ok(game.u.ux>=1&&game.u.ux<=79&&game.u.uy>=0&&game.u.uy<=20);
});

await check('invalid transfer ids, message and landing reject before native scheduling',async()=>{
    await fresh();
    for(const args of [['unknown',''],['lower',''],[12,''],['upper',null],['dungeon:999:1',''],
        [`dungeon:${game.u.uz.dnum}:0`,''],[`dungeon:${game.u.uz.dnum}:999`,''],
        ['upper','',[0,10]],['upper','',[10,21]],['upper','',[10,10,10]],['upper','',{}]]) {
        const before=physical();await assert.rejects(api.transfer(...args),TypeError);assert.deepEqual(physical(),before);
    }
});
await check('queue uses native destination fields, copies landing and refuses a second transfer',async()=>{
    await fresh();const turn=game.moves,at=[50,10],dest={...find_level('upper').dlevel};
    assert.equal(await api.transfer('upper','Queued.',at),true);at[0]=60;
    assert.deepEqual(pos(),[31,10]);assert.deepEqual(game.u.utolev,dest);assert.equal(game.u.utotype,UTOTYPE_DEFERRED);
    assert.deepEqual(game.context.extensionTransfer,{...dest,at:[50,10]});assert.equal(game.dfr_post_msg,'Queued.');
    assert.equal(game.moves,turn);assert.deepEqual(draws(),[]);
    const before=physical();assert.equal(await api.transfer('upper','Other.',[55,10]),false);assert.deepEqual(physical(),before);
    const saved=gamestate_decode(gamestate_encode({context:game.context.extensionTransfer,
        utolev:game.u.utolev,utotype:game.u.utotype,post:game.dfr_post_msg}));
    assert.deepEqual(saved.context,game.context.extensionTransfer);
    details.pending={...saved,limit:'native codec shape only; no full State or undo installation claim'};
});
await check('native arrival and listeners precede requested landing and ordinary post-message',async()=>{
    await fresh();api.state.set('callback_landing',[45,10]);api.state.set('arrival_message',true);
    api.state.set('try_duplicate',true);const turn=game.moves;
    await api.transfer('upper','Transfer complete.',[50,10]);await deferred_goto();
    assert.deepEqual(events().map(row=>row.event),['leave','arrival','after_listener']);
    assert.deepEqual([arrived().hero.x,arrived().hero.y],[40,8]);assert.equal(arrived().event.new_level,true);
    assert.deepEqual([events()[2].value.x,events()[2].value.y],[45,10]);assert.deepEqual(pos(),[50,10]);
    assert.equal(api.state.get('duplicate'),false);assert.equal(api.state.get('upper_builds'),1);
    assert.equal(game.context.extensionTransfer,undefined);assert.equal(game.u.utotype,0);
    assert.deepEqual(game.u.utolev,game.u.uz);assert.equal(game.dfr_post_msg,null);assert.equal(game.moves,turn);
    assert.ok(messages().indexOf('Arrival listener.')<messages().indexOf('Transfer complete.'));
    details.arrival={events:events(),hero:pos(),messages:messages(),rng:hash(draws())};
});
await check('no requested landing preserves listener teleport; empty message emits no post-line',async()=>{
    await fresh();api.state.set('callback_landing',[45,10]);
    const dest=find_level('upper').dlevel,priorPost=game.dfr_post_msg;await api.transfer(`dungeon:${dest.dnum}:${dest.dlevel}`,'');
    assert.equal(game.dfr_post_msg,priorPost);await deferred_goto();assert.deepEqual(pos(),[45,10]);
    assert.equal(game.context.extensionTransfer,undefined);assert.doesNotMatch(messages(),/materialize|--More--/);
});
await check('requested blocked and occupied landings use native nearest-ring enexto shuffle',async()=>{
    for(const mode of ['wall','monster']) {
        await fresh();api.state.set('target_mode',mode);await api.transfer('upper','',[50,10]);
        await deferred_goto();assert.equal(Math.max(Math.abs(game.u.ux-50),Math.abs(game.u.uy-10)),1);
        const last=draws().slice(-45);assert.equal(last.length,45);
        assert.deepEqual(last.map(line=>Number(/^rn2\((\d+)\)/.exec(line)?.[1])),
            [8,7,6,5,4,3,2,...Array.from({length:15},(_,i)=>16-i),...Array.from({length:23},(_,i)=>24-i)]);
        if(mode==='monster')assert.ok(game.level.monAt.get('50,10'));
        else assert.equal(game.level.at(50,10).typ,IRONBARS);
        details[mode+'Fallback']={hero:pos(),rng:hash(last)};
    }
});
await check('requested float-state landing accepts destination support',async()=>{
    await fresh();api.state.set('target_mode','pool');const hp=game.u.uhp;
    await api.transfer('upper','',[50,10]);await deferred_goto();assert.deepEqual(pos(),[50,10]);
    assert.equal(game.level.at(50,10).typ,MOAT);
    assert.equal(game.u.uhp,hp);assert.equal(!!game.u.uinwater,false);
});
await check('requested landing does not repeat native trap or pickup effects after the listener',async()=>{
    await fresh();api.state.set('target_mode','pit');const hp=game.u.uhp;
    await api.transfer('upper','',[50,10]);await deferred_goto();assert.deepEqual(pos(),[50,10]);
    assert.equal(game.u.utrap,0);assert.equal(game.u.uhp,hp);assert.ok(t_at(50,10));
    assert.equal(game.level.objectsAt(50,10).length,1);assert.doesNotMatch(messages(),/fall into a pit/);
});
await check('native endgame admission refusal consumes request without hooks, landing or post-message',async()=>{
    await fresh();const before=pos(),level={...game.u.uz};assert.equal(!!game.u.uhave?.amulet,false);
    const dest=game.earth_level;assert.equal(await api.transfer(`dungeon:${dest.dnum}:${dest.dlevel}`,'Refused post.',[50,10]),true);
    await deferred_goto();assert.deepEqual(pos(),before);assert.deepEqual(game.u.uz,level);
    assert.deepEqual(events(),[]);assert.equal(game.context.extensionTransfer,undefined);
    assert.equal(game.u.utotype,0);assert.doesNotMatch(messages(),/Refused post/);
});
await check('native revisit reloads level identities, container ownership and lights without rebuilding',async()=>{
    await fresh();const boxView=await api.createObject({id:'large box'},30,10);
    const box=game.level.objects.find(o=>o.o_id===boxView.oid),child=mksobj(ONAMES.APPLE,false,false);
    add_to_container(box,child);const lampView=await api.createObject({id:'oil lamp'},29,10);
    const lamp=game.level.objects.find(o=>o.o_id===lampView.oid);lamp.age=100;await begin_burn(lamp,false);
    const monView=await api.des.monster({id:'blue jelly',x:28,y:10,peaceful:true,asleep:true});
    const from={...game.u.uz};await api.transfer('upper','');await deferred_goto();
    assert.ok(game.saved_levels.has(`${from.dnum}:${from.dlevel}`));
    assert.equal(game.level.objects.some(o=>o.o_id===boxView.oid),false);
    api.state.set('events',[]);await api.transfer('lower','');await deferred_goto();
    assert.equal(arrived().event.new_level,false);assert.deepEqual(pos(),[40,9]);
    assert.equal(api.state.get('lower_builds'),1);assert.equal(api.state.get('upper_builds'),1);
    const reloaded=game.level.objects.find(o=>o.o_id===boxView.oid);
    assert.notEqual(reloaded,box);assert.equal(reloaded.cobj[0].o_id,child.o_id);
    assert.equal(reloaded.cobj[0].ocontainer,reloaded);assert.equal(reloaded.cobj[0].where,OBJ_CONTAINED);
    assert.ok(game.level.monsters.some(m=>m.m_id===monView.mid));
    const relit=game.level.objects.find(o=>o.o_id===lampView.oid);assert.ok(relit.lamplit);
    assert.ok(game.timer_base.some(timer=>timer.arg===relit));
    details.revisit={ids:[boxView.oid,child.o_id,lampView.oid,monView.mid],arrival:arrived()};
});
await check('real adjacent tame monster follows through native keepdogs and losedogs',async()=>{
    await fresh();const view=await api.des.monster({id:'little dog',x:32,y:10,peaceful:true});
    const dog=game.level.monsters.find(m=>m.m_id===view.mid);await tamedog(dog,null,false);assert.ok(dog.mtame);
    await api.transfer('upper','');await deferred_goto();
    const follower=game.level.monsters.find(m=>m.m_id===view.mid);assert.ok(follower?.mtame);
    assert.ok(Math.max(Math.abs(follower.mx-game.u.ux),Math.abs(follower.my-game.u.uy))<=1);
    assert.equal(game.level.monAt.get(`${follower.mx},${follower.my}`),follower);
});
await check('end_turn transfer after a timed command arrives before the next input command',async()=>{
    await fresh();api.state.set('queue_at_end',true);await command('.');
    assert.equal(api.hero().level,'lower');assert.ok(game.context.extensionTransfer);
    assert.equal(events().find(row=>row.event==='end').value.timeSpent,true);
    await command('i');const commands=events().filter(row=>row.event==='command');
    assert.equal(commands.length,2);assert.equal(commands[1].value.hero.level,'upper');
    assert.ok(events().findIndex(row=>row.event==='arrival')<events().findLastIndex(row=>row.event==='command'));
    details.timed=events();
});
await check('end_turn transfer after a free command stays pending until the following command tail',async()=>{
    await fresh();api.state.set('queue_at_end',true);await command('i');
    assert.equal(api.hero().level,'lower');assert.ok(game.context.extensionTransfer);
    assert.equal(events().find(row=>row.event==='end').value.timeSpent,false);
    await command('i');const commands=events().filter(row=>row.event==='command');
    assert.equal(commands.length,2);assert.equal(commands[1].value.hero.level,'lower');assert.equal(api.hero().level,'upper');
    assert.ok(events().findIndex(row=>row.event==='arrival')>events().findLastIndex(row=>row.event==='command'));
    details.free=events();
});

console.log(JSON.stringify({checks:results.length,passed:results.filter(row=>row.pass).length,results,details},null,2));
process.exitCode=results.some(row=>!row.pass)?1:0;
