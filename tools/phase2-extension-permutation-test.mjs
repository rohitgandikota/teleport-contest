import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import '../js/jsmain.js';
import { game } from '../js/gstate.js';
import { GameMap } from '../js/game.js';
import { prepareModules } from '../js/extensions.js';
import { installGameExtensions } from '../js/extension-host.js';
import { add_room, maketrap, stairway_add } from '../js/mklev.js';
import { create_drawbridge } from '../js/dbridge.js';
import { mksobj_at } from '../js/mkobj.js';
import { bury_an_obj } from '../js/dig.js';
import { make_engr_at } from '../js/engrave.js';
import { start_timer } from '../js/timeout.js';
import { get_wormno, initworm, place_wsegs } from '../js/worm.js';
import { remove_monster } from '../js/makemon.js';
import { newsym, docrt, flush_screen, pline, show_glyph_cell } from '../js/display.js';
import { vision_reset, vision_recalc } from '../js/vision.js';
import { ONAMES } from '../js/objects_data.js';
import { cmap_names as CM } from '../js/drawing_data.js';
import { ROOM, STONE, HWALL, DB_EAST, PIT, SPIKED_PIT, TELEP_TRAP,
    ROLLING_BOULDER_TRAP, MELT_ICE_AWAY, TIMER_LEVEL, DUST, MON_DETACH, xdir, ydir } from '../js/const.js';
import { setup, clearMessages } from './half-damage-intrinsic-setup.mjs';

const results = [], details = {};
async function check(name, fn) {
    try { await fn(); results.push({name, pass:true}); }
    catch (e) { results.push({name, pass:false, error:e.stack}); }
}
function hash(value) {
    const seen = new Map();
    function encode(v) {
        if (typeof v === 'bigint') return v+'n';
        if (typeof v === 'function') return '[function]';
        if (!v || typeof v !== 'object') return v;
        if (seen.has(v)) return {$ref:seen.get(v)};
        seen.set(v,seen.size);
        if (v instanceof Map) return [...v].map(encode);
        if (v instanceof Set || ArrayBuffer.isView(v)) return [...v].map(encode);
        return Array.isArray(v) ? v.map(encode)
            : Object.fromEntries(Object.keys(v).sort().map(k=>[k,encode(v[k])]));
    }
    return crypto.createHash('sha256').update(JSON.stringify(encode(value))).digest('hex');
}
const state = () => hash([game.level,game.u,game.context,game.stairs,game.worms,
    game.updest,game.dndest,game.lregions,game.exclusion_zones,game.timer_base,game.migrating_mons,
    game.gbuf,game.gbuf_start,game.gbuf_stop,game.viz_array,game.vision_full_recalc,
    game._pending_message,game._toplin,game.coreCtx,game.dispCtx,game.moves]);
const a = {x:28,y:8,width:5,height:5}, b={x:40,y:8,width:5,height:5};
let api, run;
async function fresh() {
    run = await setup('Wizard','OPTIONS=!bones\n');
    game.level = new GameMap(); game.level.monAt = new Map();
    game.stairs=null;game.updest={};game.dndest={};game.lregions=[];
    game.exclusion_zones=[];game.migrating_mons=[];game.worms={wheads:{},wtails:{},wgrowtime:{}};
    for(let x=1;x<80;x++) for(let y=0;y<21;y++) Object.assign(game.level.at(x,y),
        {typ:ROOM,lit:true,waslit:true,seenv:255});
    game.extensionChoices = prepareModules([{id:'tiles',entry:'index.mjs',files:{
        'index.mjs':'export function install(api) {}',
        'module.json':JSON.stringify({id:'tiles',version:1,name:'Tiles',description:'Generic spatial controls',
            entry:'index.mjs',defaultEnabled:true})}}]);
    const host=await installGameExtensions();api=host.apis.get('tiles');
    vision_reset();await docrt();await flush_screen(1);clearMessages();
    run._pendingAnimFrames=[];
}
const move = (options={animationStep:79}) => api.map.permuteRectangles([a,b],[2,1],options);
async function refusal(reason, install) {
    await fresh();await install();await pline('This message must stay unacknowledged.');
    const before=state();assert.deepEqual(await move(),{ok:false,reason});
    assert.equal(state(),before);assert.equal(run._pendingAnimFrames.length,0);
}

await check('invalid arguments reject without any owner or message mutation',async()=>{
    await fresh();await pline('Waiting.');
    const cases=[[[a,b],[1,1],{}],[[a,{...b,x:30}],[2,1],{}],
        [[a,{...b,width:4}],[2,1],{}],[[{...a,z:0},b],[2,1],{}],
        [[{...a,x:0},b],[2,1],{}],[[a,b],[2,1],{animationStep:0}],
        [[a,b],[2,1],{animationStep:1,animationWeights:[1]}],
        [[a,b],[2,1],{animationWeights:[]}],[[a,b],[2,1],{animationWeights:[80]}],
        [[a,b],[2,1],{animationWeights:Array(2)}]];
    for(const args of cases){const before=state();await assert.rejects(api.map.permuteRectangles(...args),TypeError);
        assert.equal(state(),before);}
});
await check('split room refuses before pending-message acknowledgement',()=>refusal('split_room',()=>{
    add_room(30,9,34,11,true,0,true);
}));
await check('split arrival bounds refuse atomically',()=>refusal('split_arrival',()=>{
    game.updest={lx:30,ly:9,hx:34,hy:9,nlx:0,nly:0,nhx:0,nhy:0};
}));
await check('split excluded arrival bounds refuse atomically',()=>refusal('split_arrival',()=>{
    game.dndest={lx:40,ly:8,hx:44,hy:12,nlx:32,nly:9,nhx:33,nhy:10};
}));
await check('split levregion bounds refuse atomically',()=>refusal('split_arrival',()=>{
    game.lregions=[{inarea:{x1:32,y1:9,x2:33,y2:9},delarea:{x1:0,y1:0,x2:0,y2:0}}];
}));
await check('native long-worm chain cannot be split from its head',()=>refusal('split_worm',async()=>{
    const view=await api.des.monster({id:'long worm',x:32,y:10});
    const mon=game.level.monsters.find(m=>m.m_id===view.mid);
    mon.wormno ||= get_wormno();initworm(mon,2);
    Object.assign(game.worms.wtails[mon.wormno],{wx:33,wy:10});
}));
await check('rolling trap launch path cannot be split',()=>refusal('split_trap',()=>{
    const trap=maketrap(31,10,ROLLING_BOULDER_TRAP);
    trap.launch={x:30,y:10};trap.launch2={x:34,y:10};
}));
await check('joined pit edge cannot be split',()=>refusal('split_pit',()=>{
    const p=maketrap(32,10,PIT);maketrap(33,10,SPIKED_PIT);
    p.conjoined=1<<xdir.findIndex((x,i)=>x===1&&ydir[i]===0);
}));
await check('native drawbridge and portcullis cannot split',()=>refusal('split_drawbridge',()=>{
    game.level.at(33,10).typ=HWALL;assert.equal(create_drawbridge(32,10,DB_EAST,false),true);
}));

await check('complete native owners move together without RNG, turns or identity changes',async()=>{
    await fresh();
    add_room(29,9,31,11,true,0,true);const room=game.level.rooms[0];
    const first=mksobj_at(ONAMES.DAGGER,30,10,false,false);
    const second=mksobj_at(ONAMES.POT_HEALING,30,10,false,false);
    const pile=game.level.objectsAt(30,10).slice(),global=game.level.objects.slice();
    const buried=mksobj_at(ONAMES.DAGGER,31,11,false,false);await bury_an_obj(buried,{value:false});
    const mv=await api.des.monster({id:'goblin',x:31,y:9});
    const mon=game.level.monsters.find(m=>m.m_id===mv.mid);const monstate=mon.mstate;
    const trap=maketrap(29,10,TELEP_TRAP);trap.teledest={x:41,y:9};
    stairway_add(30,9,true,false,{dnum:game.u.uz.dnum,dlevel:2});const stair=game.stairs;
    make_engr_at(31,10,'tile lettering',null,game.moves,DUST);const engr=game.level.lev_engr[0];
    start_timer(40,TIMER_LEVEL,MELT_ICE_AWAY,(29<<16)|11);const timer=game.timer_base[0];
    game.level.mapDescriptions=[{position:[29,9],text:'test landmark',glyph:'^',color:'red'}];
    const desc=game.level.mapDescriptions[0];
    game.updest={lx:29,ly:9,hx:31,hy:11,nlx:30,nly:10,nhx:30,nhy:10};
    game.level.doors=[{x:28,y:10}];game.level.doorindex=1;
    const door=game.level.doors[0],cell=game.level.at(29,11);cell.candig=7;
    const core=hash(game.coreCtx),turn=game.moves;await docrt();clearMessages();
    assert.deepEqual(await move(),{ok:true});
    assert.equal(hash(game.coreCtx),core);assert.equal(game.moves,turn);
    assert.deepEqual(game.level.objects,global.filter(o=>o!==buried));
    assert.deepEqual(game.level.objectsAt(42,10),pile);
    assert.equal(game.level.objectAt(30,10),null);assert.equal(first.ox,42);assert.equal(second.ox,42);
    assert.equal(buried.ox,43);assert.ok(game.level.buriedobjs.includes(buried));
    assert.equal(game.level.monAt.get('43,9'),mon);assert.equal(mon.mstate,monstate);
    assert.equal(game.level.monAt.has('31,9'),false);
    assert.equal(room.lx,41);assert.equal(room.hx,43);assert.equal(door.x,40);
    assert.equal(stair.sx,42);assert.equal(game.stairs,stair);assert.equal(engr.x,43);
    assert.equal(timer.arg,(41<<16)|11);assert.equal(game.timer_base[0],timer);
    assert.equal(trap.tx,41);assert.deepEqual(trap.teledest,{x:29,y:9});
    assert.deepEqual(desc.position,[41,9]);assert.equal(game.level.mapDescriptions[0],desc);
    assert.equal(game.updest.lx,41);assert.equal(game.updest.nlx,42);
    assert.equal(game.level.at(41,11),cell);assert.equal(cell.candig,7);
    assert.deepEqual([game.u.ux,game.u.uy,game.u.ux0,game.u.uy0],[43,10,43,10]);
    details.allOwners={core,turn,pile:pile.map(o=>o.o_id),monster:mon.m_id};
});
await check('joined pits, rolling endpoints and drawbridge move when wholly contained',async()=>{
    await fresh();const p=maketrap(29,9,PIT),q=maketrap(30,9,SPIKED_PIT);
    const east=xdir.findIndex((x,i)=>x===1&&ydir[i]===0),west=xdir.findIndex((x,i)=>x===-1&&ydir[i]===0);
    p.conjoined=1<<east;q.conjoined=1<<west;
    const roll=maketrap(30,11,ROLLING_BOULDER_TRAP);roll.launch={x:28,y:11};roll.launch2={x:32,y:11};
    game.level.at(30,12).typ=HWALL;assert.equal(create_drawbridge(29,12,DB_EAST,true),true);
    assert.deepEqual(await move(),{ok:true});assert.equal(p.tx,41);assert.equal(q.tx,42);
    assert.equal(p.conjoined,1<<east);assert.equal(q.conjoined,1<<west);
    assert.deepEqual(roll.launch,{x:40,y:11});assert.deepEqual(roll.launch2,{x:44,y:11});
    assert.equal(game.level.at(41,12).drawbridgemask&3,DB_EAST);
});
await check('excluded zones retain exact covered cells under a partial cut',async()=>{
    await fresh();const zone={zonetype:3,lx:30,ly:7,hx:34,hy:10};game.exclusion_zones=[zone];
    assert.deepEqual(await move(),{ok:true});
    const actual=new Set();for(const z of game.exclusion_zones)
        for(let y=z.ly;y<=z.hy;y++)for(let x=z.lx;x<=z.hx;x++)actual.add(`${x},${y}`);
    const expected=new Set();for(let y=7;y<=10;y++)for(let x=30;x<=34;x++)
        expected.add(`${x<=32&&y>=8?x+12:x},${y}`);
    assert.deepEqual(actual,expected);assert.ok(game.exclusion_zones.every(z=>z.zonetype===3));
});
await check('a zone spanning swapped rectangles keeps its original identity and order',async()=>{
    await fresh();const zone={zonetype:3,lx:28,ly:8,hx:44,hy:12};game.exclusion_zones=[zone];
    await move();assert.deepEqual(game.exclusion_zones,[zone]);assert.equal(game.exclusion_zones[0],zone);
});
const plainFrame = frame=>frame.screen.replace(/\x1b\[(\d+)C/g,(_,n)=>' '.repeat(+n))
    .replace(/\x1b\[[0-9;]*m/g,'').split('\n');
await check('weighted frames round each signed axis half-up, keep hero last and consume zero RNG',async()=>{
    await fresh();const core=hash(game.coreCtx),turn=game.moves;
    const r={x:30,y:9,width:3,height:3},s={x:39,y:14,width:3,height:3};
    assert.deepEqual(await api.map.permuteRectangles([r,s],[2,1],{animationWeights:[1,2,3,2,1]}),{ok:true});
    assert.equal(hash(game.coreCtx),core);assert.equal(game.moves,turn);
    const frames=run._pendingAnimFrames;assert.equal(frames.length,5);
    const positions=[[1,1],[3,2],[6,3],[8,4],[9,5]];
    for(const [i,[dx,dy]]of positions.entries())assert.equal(plainFrame(frames[i])[11+dy]?.[30+dx],'@');
    assert.deepEqual([game.u.ux,game.u.uy],[40,15]);details.weightedFrames=frames.map(hash);
});
await check('fixed animationStep clamps independent axes and ends exactly',async()=>{
    await fresh();const r={x:30,y:9,width:3,height:3},s={x:39,y:14,width:3,height:3};
    await api.map.permuteRectangles([r,s],[2,1],{animationStep:4});
    assert.equal(run._pendingAnimFrames.length,3);
    for(const [i,[dx,dy]]of [[4,4],[8,5],[9,5]].entries())
        assert.equal(plainFrame(run._pendingAnimFrames[i])[11+dy]?.[30+dx],'@');
});
await check('stationary permutation has no frames and still clears the message screen',async()=>{
    await fresh();await pline('A final redraw must clear this.');
    assert.deepEqual(await api.map.permuteRectangles([a,b],[1,2]),{ok:true});
    assert.equal(run._pendingAnimFrames.length,0);assert.equal(game._toplin,0);
    assert.ok(game.nhDisplay.grid[0].every(c=>c.ch===' '));
});
await check('all-stone images commit without animation',async()=>{
    await fresh();for(const r of[a,b])for(let y=r.y;y<r.y+r.height;y++)for(let x=r.x;x<r.x+r.width;x++)
        game.level.at(x,y).typ=STONE;
    await move();assert.equal(run._pendingAnimFrames.length,0);assert.equal(game.u.ux,43);
});
await check('pending message is acknowledged before first frame and final docrt blanks it',async()=>{
    await fresh();await pline('A shifting room.');const before=hash(game.coreCtx);
    await move();assert.equal(hash(game.coreCtx),before);assert.equal(run._pendingAnimFrames.length,1);
    assert.ok(!(plainFrame(run._pendingAnimFrames[0])[0]??'').includes('shifting'));
    assert.ok(game.nhDisplay.grid[0].every(c=>c.ch===' '));
});
await check('observed message remains in intermediate frames, then final docrt blanks it',async()=>{
    await fresh();await pline('Seen before this call.');game._toplin=2;
    await move();assert.ok(plainFrame(run._pendingAnimFrames[0])[0].includes('Seen before'));
    assert.ok(game.nhDisplay.grid[0].every(c=>c.ch===' '));
});
await check('captured landmark travels with its ground while overlay state stays at registered coordinates',async()=>{
    await fresh();game.level.mapDescriptions=[{position:[29,9],text:'red marker',glyph:'^',color:'red'}];
    newsym(29,9);await api.map.reflect(31,10,42,11);const ref=game.extensionHost.reflections.get('42,11');
    await move();const frame=plainFrame(run._pendingAnimFrames[0]);
    assert.equal(frame[10][40],'^');assert.deepEqual(game.level.mapDescriptions[0].position,[41,9]);
    assert.equal(game.extensionHost.reflections.get('42,11'),ref);
});
await check('three-cycle order moves source i into order[i], preserving independent pile identity',async()=>{
    await fresh();const c={x:52,y:8,width:5,height:5};
    const objects=[a,b,c].map((r,i)=>mksobj_at([ONAMES.DAGGER,ONAMES.POT_HEALING,ONAMES.FOOD_RATION][i],r.x,r.y,false,false));
    const cells=[a,b,c].map(r=>game.level.at(r.x,r.y)),before=hash(game.coreCtx);
    assert.deepEqual(await api.map.permuteRectangles([a,b,c],[2,3,1],{animationStep:79}),{ok:true});
    for(const [i,r]of [b,c,a].entries()){
        assert.equal(game.level.objectAt(r.x,r.y),objects[i]);assert.equal(game.level.at(r.x,r.y),cells[i]);
    }
    assert.equal(hash(game.coreCtx),before);
});
await check('native worm segment and head identities, map occupancy and growth deadline move together',async()=>{
    await fresh();const view=await api.des.monster({id:'long worm',x:31,y:9});
    const mon=game.level.monsters.find(m=>m.m_id===view.mid);
    mon.wormno ||= get_wormno();initworm(mon,2);
    const tail=game.worms.wtails[mon.wormno],head=game.worms.wheads[mon.wormno];
    Object.assign(tail,{wx:30,wy:9});place_wsegs(mon,mon);
    const deadline=game.worms.wgrowtime[mon.wormno];await move();
    assert.equal(game.worms.wtails[mon.wormno],tail);assert.equal(game.worms.wheads[mon.wormno],head);
    assert.deepEqual([tail.wx,tail.wy,head.wx,head.wy],[42,9,43,9]);
    assert.equal(game.level.monAt.get('42,9'),mon);assert.equal(game.level.monAt.get('43,9'),mon);
    assert.equal(game.level.monAt.has('30,9'),false);assert.equal(game.worms.wgrowtime[mon.wormno],deadline);
});
await check('detached fmon entry retains off-grid status and exact state bits',async()=>{
    await fresh();const view=await api.des.monster({id:'goblin',x:31,y:9});
    const mon=game.level.monsters.find(m=>m.m_id===view.mid);remove_monster(mon.mx,mon.my);
    mon.mstate |= MON_DETACH;const bits=mon.mstate;await move();
    assert.equal(mon.mx,43);assert.equal(mon.mstate,bits);assert.ok(game.level.monsters.includes(mon));
    assert.ok(![...game.level.monAt.values()].includes(mon));
});
await check('subrooms and constructed role anchors move without rewriting remote home levels',async()=>{
    await fresh();add_room(29,9,31,11,true,0,true);const room=game.level.rooms[0];
    const sub={lx:30,ly:10,hx:31,hy:11,sbrooms:[]};room.sbrooms=[sub];room.nsubrooms=1;
    game.level.subrooms=[sub];
    const view=await api.des.monster({id:'goblin',x:31,y:9}),mon=game.level.monsters.find(m=>m.m_id===view.mid);
    // Constructed coordinate contracts, not an ordinary shop/priest producer.
    mon.isshk=true;mon.mextra={eshk:{shk:{x:30,y:10},shd:{x:28,y:10}}};
    const local={ispriest:true,mx:0,my:0,mextra:{epri:{shrlevel:{...game.u.uz},shrpos:{x:29,y:9}}}};
    const remote={ispriest:true,mx:0,my:0,mextra:{epri:{shrlevel:{dnum:99,dlevel:99},shrpos:{x:29,y:9}}}};
    const guard={isgd:true,mx:0,my:0,mextra:{egd:{gdlevel:{...game.u.uz},gdx:29,gdy:9,ogx:30,ogy:10,
        fcbeg:0,fcend:1,fakecorr:[{fx:31,fy:11,ftyp:ROOM}]}}};
    game.migrating_mons=[local,remote,guard];await move();
    assert.equal(sub.lx,42);assert.equal(sub.hx,43);assert.equal(room.sbrooms[0],sub);
    assert.deepEqual(mon.mextra.eshk.shk,{x:42,y:10});assert.deepEqual(mon.mextra.eshk.shd,{x:40,y:10});
    assert.deepEqual(local.mextra.epri.shrpos,{x:41,y:9});assert.deepEqual(remote.mextra.epri.shrpos,{x:29,y:9});
    assert.equal(guard.mextra.egd.gdx,41);assert.equal(guard.mextra.egd.fakecorr[0].fx,43);
    assert.equal(local.mx,0);assert.equal(guard.mx,0);
});
await check('failed late drawbridge validation leaves earlier planned native owners unchanged',async()=>{
    await fresh();add_room(29,9,31,11,true,0,true);
    mksobj_at(ONAMES.DAGGER,30,10,false,false);
    const trap=maketrap(31,11,TELEP_TRAP);trap.teledest={x:40,y:8};
    game.level.at(33,10).typ=HWALL;assert.ok(create_drawbridge(32,10,DB_EAST,false));
    const before=state();assert.deepEqual(await move(),{ok:false,reason:'split_drawbridge'});
    assert.equal(state(),before);
});
await check('real map descriptions retain record identity and required saved row-major order',async()=>{
    await fresh();
    for(const [x,y,text]of [[29,9,'first'],[41,9,'second'],[30,11,'third']])
        await api.des.map_description({x,y,text});
    const [first,second,third]=game.level.mapDescriptions;
    await move();
    assert.deepEqual(game.level.mapDescriptions,[second,first,third]);
    assert.deepEqual(game.level.mapDescriptions.map(d=>d.position),[[29,9],[41,9],[42,11]]);
    assert.equal(game.level.mapDescriptions[1],first);
});
console.log(JSON.stringify({checks:results.length,passed:results.filter(r=>r.pass).length,results,details},null,2));
if(results.some(r=>!r.pass))process.exitCode=1;
