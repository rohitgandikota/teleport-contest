// Constructed native-owner controls, not continuation past the official undo.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import '../js/jsmain.js';
import { game } from '../js/gstate.js';
import { init_objects } from '../js/o_init.js';
import { reset_mons } from '../js/role.js';
import { reset_mvitals, remove_monster } from '../js/makemon.js';
import { ACURR } from '../js/attrib.js';
import { GameMap } from '../js/game.js';
import { prepareModules, parseMods } from '../js/extensions.js';
import { installGameExtensions } from '../js/extension-host.js';
import { do_attack, hmon } from '../js/uhitm.js';
import { do_blinding_ray } from '../js/apply.js';
import { thitmonst } from '../js/dothrow.js';
import { ohitmon } from '../js/mthrowu.js';
import { mbhitm } from '../js/muse.js';
import { bhit, bhitm, dobuzz } from '../js/zap.js';
import { explode } from '../js/explode.js';
import { seffects, punish } from '../js/read.js';
import { spelleffects } from '../js/spell.js';
import { mattacku } from '../js/mhitu.js';
import { mongone } from '../js/mon.js';
import { mksobj } from '../js/mkobj.js';
import { setuwep } from '../js/wield.js';
import { initworm, place_worm_tail_randomly } from '../js/worm.js';
import { make_engr_at, engr_at } from '../js/engrave.js';
import { moveloop_core } from '../js/allmain.js';
import { pushKeys } from '../js/input.js';
import { docrt, flush_screen } from '../js/display.js';
import { vision_reset, vision_recalc } from '../js/vision.js';
import { getRngLog } from '../js/rng.js';
import { ONAMES } from '../js/objects_data.js';
import { ROOM, DUST, ZAPPED_WAND, HMON_MELEE, HMON_THROWN, HMON_KICKED, HMON_APPLIED,
    EXPL_FIERY, A_DEX, A_STR } from '../js/const.js';
import { setup, seed, clearMessages, messages } from './half-damage-intrinsic-setup.mjs';

const results = [], details = {};
const hash = v => crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
async function check(name, fn) {
    try { await fn(); results.push({name, pass:true}); }
    catch (error) { results.push({name, pass:false, error:error.stack}); console.error(name+': '+error.message); }
}
const fixture = { id:'combat', entry:'index.mjs', files:{
    'module.json':JSON.stringify({id:'combat',version:1,name:'Combat',description:'Attack admission controls',
        entry:'index.mjs',defaultEnabled:true}),
    'index.mjs':`export const content={namespace:'combat',objects:[],artifacts:[],monsters:[
        {id:'combat:target',like:'human',name:'test target',level:20,ac:10,magic_resistance:0,attacks:[]},
        {id:'combat:steed',like:'pony',name:'test steed',level:20,ac:10,attacks:[]},
        {id:'combat:claws',like:'kitten',name:'test claws',level:5,ac:10,
            attacks:[{type:'claw',dice:1,sides:1},{type:'bite',dice:1,sides:1}]}]};
    export function install(api) {
        const record=(event,value)=>api.state.set('events',[...(api.state.get('events')||[]),{event,value}]);
        api.on('attack_monster',event=>{
            record('module',event);
            if(event.kind==='magic:blast')api.state.set('floorBefore',api.objects_at(event.x,event.y));
            if(api.state.get('mutate'))event.x=0;
            if(api.state.get('moduleVeto'))return false;
        });
        api.on('attack_monster',event=>{if(api.state.get('mutate'))record('copy',event);});
        api.on('hero_attack_monster',event=>{record('hero',event);if(api.state.get('heroVeto'))return false;});
        api.on('monster_attack_hero',event=>{
            record('slot',event);
            if((api.state.get('vetoSlots')||[]).includes(event.slot))return false;
        });
    }`,
}};
let api, host, run;
async function fresh(module = fixture) {
    run = await setup('Wizard','OPTIONS=!bones\n');
    game.level = new GameMap(); game.level.monAt = new Map();
    for(let x=1;x<80;x++) for(let y=0;y<21;y++)
        Object.assign(game.level.at(x,y),{typ:ROOM,lit:1,waslit:1,seenv:255});
    game.extensionChoices = prepareModules([module]);
    assert.deepEqual(parseMods(game.extensionChoices,module.id),[]);
    host = await installGameExtensions(); api = host.apis.get(module.id);
    init_objects();reset_mons();reset_mvitals();
    Object.assign(game.u,{ux:31,uy:10,dx:1,dy:0,uhp:300,uhpmax:300});
    game.context.forcefight=0;game.context.move=0;game.context.mon_moving=false;
    game.multi=0;game.nhcb={};game.engrHead=null;game.bhitpos={x:31,y:10};
    vision_reset();vision_recalc();await docrt();await flush_screen(1);
    clearMessages();run._pendingAnimFrames=[];seed();
}
async function monster(id='combat:target',x=32,y=10,options={}) {
    const view=await api.des.monster({id,x,y,peaceful:false,asleep:false,...options});
    assert.ok(view);assert.deepEqual([view.x,view.y],[x,y]);assert.equal(view.type,id);
    return game.level.monsters.find(m=>m.m_id===view.mid);
}
function object(name) { return mksobj(ONAMES[name],false,false); }
function clear() { api.state.set('events',[]);clearMessages();run._pendingAnimFrames=[];seed(); }
const events=()=>api.state.get('events')||[];
const draws=()=>getRngLog().filter(s=>/^(rn2|rnd|rn1|d)\(/.test(s));
const hp=mon=>[mon.mhp,mon.mhpmax,mon.msleeping,mon.mflee,mon.mpeaceful,mon.mtame];
function aim(mon) { game.bhitpos={x:mon.mx,y:mon.my};game.notonhead=false; }

await check('melee asks module then hero with copied payloads before native side effects',async()=>{
    await fresh();const mon=await monster();api.state.set('heroVeto',true);api.state.set('mutate',true);
    make_engr_at(31,10,'Elbereth','Elbereth',game.moves,DUST);
    game.override_confirmation=true;const before=hp(mon),hunger=game.u.uhunger;clear();
    assert.equal(await do_attack(mon),true);assert.deepEqual(events().map(e=>e.event),['module','copy','hero']);
    for(const e of events()){assert.equal(e.value.x,32);assert.equal(e.value.kind,'melee');assert.equal(e.value.type,'combat:target');}
    assert.deepEqual(hp(mon),before);assert.equal(game.u.uhunger,hunger);assert.equal(game.override_confirmation,true);
    assert.equal(engr_at(31,10).engr_txt,'Elbereth');assert.deepEqual(draws(),[]);
});
await check('first false stops later listeners and hero admission',async()=>{
    await fresh();const mon=await monster();api.state.set('moduleVeto',true);api.state.set('mutate',true);clear();
    assert.equal(await do_attack(mon),true);assert.deepEqual(events().map(e=>e.event),['module']);assert.deepEqual(draws(),[]);
});
await check('native species bypass module admission but still ask hero admission',async()=>{
    await fresh();const mon=await monster('human');api.state.set('moduleVeto',true);api.state.set('heroVeto',true);clear();
    await do_attack(mon);assert.deepEqual(events().map(e=>e.event),['hero']);assert.equal(events()[0].value.type,'human');
    assert.deepEqual(draws(),[]);
});
await check('safe monster refusal precedes both hooks',async()=>{
    await fresh();const mon=await monster('human',32,10,{peaceful:true});await punish(null);clear();
    assert.equal(await do_attack(mon),true);assert.deepEqual(events(),[]);assert.match(messages(),/in the way/);
});
await check('a real movement command spends its turn when attack admission refuses',async()=>{
    await fresh();const mon=await monster();api.state.set('moduleVeto',true);clear();
    pushKeys('l');await moveloop_core();assert.equal(game.context.move,1);
    assert.deepEqual([game.u.ux,game.u.uy],[31,10]);assert.equal(events()[0].value.mid,mon.m_id);
    assert.equal(events()[0].value.kind,'melee');
});
await check('hmon asks once for thrown and kicked hits, skipping damage and retaliation',async()=>{
    for(const mode of [HMON_THROWN,HMON_KICKED]){
        await fresh();const mon=await monster(),obj=object('DAGGER');api.state.set('heroVeto',true);clear();const before=hp(mon);
        assert.equal(await hmon(mon,obj,mode,1),true);assert.deepEqual(hp(mon),before);
        assert.deepEqual(events().map(e=>[e.event,e.value.kind]),[['module','projectile'],['hero','projectile']]);assert.deepEqual(draws(),[]);
    }
});
await check('hmon melee and applied entry do not duplicate the caller hooks',async()=>{
    for(const mode of [HMON_MELEE,HMON_APPLIED]){
        await fresh();const mon=await monster(),obj=object(mode===HMON_APPLIED?'HALBERD':'DAGGER');setuwep(obj);clear();const before=mon.mhp;
        await hmon(mon,obj,mode,1);assert.ok(mon.mhp<before);assert.deepEqual(events(),[]);
    }
});
await check('permitted attacks have the same native outcome with and without listeners',async()=>{
    const rows=[];
    for(const active of [true,false]){
        await fresh();const mon=await monster(),obj=object('DAGGER');clear();
        if(!active)game.extensionHost=null;
        await hmon(mon,obj,HMON_THROWN,1);
        rows.push({monster:hp(mon),draws:draws(),messages:messages(),hp:game.u.uhp});
        game.extensionHost=host;
    }
    assert.deepEqual(rows[0],rows[1]);details.nativeAllow=hash(rows[0]);
});
await check('thitmonst veto retains the hit roll, DEX exercise and missile breakage',async()=>{
    await fresh();const mon=await monster(),obj=object('ARROW');obj.spe=30;game.thrownobj=obj;aim(mon);
    api.state.set('heroVeto',true);game.u.ulevel=30;clear();const before=mon.mhp;
    const exerciseBefore=game.u.aexe.a[A_DEX],dex=ACURR(A_DEX);
    await thitmonst(mon,obj);assert.equal(mon.mhp,before);
    assert.equal(events()[0].value.kind,'projectile');assert.ok(draws().some(s=>s.startsWith('rnd(20)=')));
    assert.ok(draws().some(s=>s.startsWith('rn2(4)=')));
    const exerciseDraw=draws().find(s=>s.startsWith('rn2(19)='));assert.ok(exerciseDraw);
    assert.equal(game.u.aexe.a[A_DEX],exerciseBefore+(Number(exerciseDraw.match(/=(\d+)/)[1])>dex?1:0));
    details.missileAftermath=draws();
});
await check('surviving worm tail still reaches native cutworm after a projectile veto',async()=>{
    await fresh();const mon=await monster('long worm',40,10);assert.ok(mon.wormno);
    initworm(mon,2);place_worm_tail_randomly(mon,mon.mx,mon.my);
    const tail=game.worms.wtails[mon.wormno];assert.notDeepEqual([tail.wx,tail.wy],[mon.mx,mon.my]);
    const obj=object('AXE');obj.spe=30;game.thrownobj=obj;game.u.ulevel=30;
    game.bhitpos={x:tail.wx,y:tail.wy};api.state.set('heroVeto',true);clear();
    await thitmonst(mon,obj);assert.equal(events()[0].event,'hero');
    assert.equal(draws().filter(s=>s.startsWith('rnd(20)=')).length,2);
    details.wormAftermath=draws();
});
await check('native passive corrosion still reaches the refused thrown weapon',async()=>{
    await fresh();const mon=await monster('rust monster'),obj=object('DAGGER');obj.spe=30;
    game.u.ulevel=30;game.thrownobj=obj;aim(mon);api.state.set('heroVeto',true);clear();
    const before=mon.mhp;await thitmonst(mon,obj);assert.equal(mon.mhp,before);assert.equal(obj.oeroded,1);
});
await check('applied polearm hit and thrown potion ask only module admission',async()=>{
    for(const name of ['HALBERD','POT_HEALING']){
        await fresh();const mon=await monster(),obj=object(name);obj.spe=30;game.u.ulevel=30;
        if(name==='HALBERD')setuwep(obj);else{game.u.uswallow=1;game.u.ustuck=mon;game.thrownobj=obj;}
        aim(mon);api.state.set('moduleVeto',true);clear();const before=hp(mon);
        await thitmonst(mon,obj);assert.deepEqual(hp(mon),before);
        assert.deepEqual(events().map(e=>e.event),['module']);assert.equal(events()[0].value.kind,'projectile');
    }
});
await check('a missed thrown weapon never asks admission',async()=>{
    await fresh();const mon=await monster(),obj=object('DAGGER');obj.spe=-100;aim(mon);game.thrownobj=obj;clear();
    await thitmonst(mon,obj);assert.deepEqual(events(),[]);assert.match(messages(),/miss/);
});
await check('ohitmon refusal precedes to-hit and retains range continuation or native drop',async()=>{
    for(const range of [2,0]){
        await fresh();const mon=await monster(),obj=object('DAGGER');aim(mon);api.state.set('moduleVeto',true);clear();
        assert.equal(await ohitmon(mon,obj,range,true),range===0?1:0);
        assert.deepEqual(events().map(e=>e.event),['module']);assert.deepEqual(draws(),[]);
        assert.equal(game.level.objects.includes(obj),range===0);
        if(!range)assert.deepEqual([obj.ox,obj.oy],[mon.mx,mon.my]);
    }
});
await check('monster wand admission happens before wakeup and native damage roll',async()=>{
    await fresh();const mon=await monster('combat:target',32,10,{asleep:true}),obj=object('WAN_STRIKING');
    aim(mon);api.state.set('moduleVeto',true);clear();const before=hp(mon);
    assert.equal(await mbhitm(mon,obj),0);assert.deepEqual(hp(mon),before);assert.deepEqual(draws(),[]);
    assert.deepEqual(events().map(e=>[e.event,e.value.kind]),[['module','magic:wand']]);
});
const immediate=[['WAN_STRIKING','striking'],['SPE_FORCE_BOLT','striking'],['WAN_SLOW_MONSTER','slow'],
    ['SPE_SLOW_MONSTER','slow'],['WAN_SPEED_MONSTER','speed'],['WAN_UNDEAD_TURNING','turn-undead'],
    ['SPE_TURN_UNDEAD','turn-undead'],['WAN_POLYMORPH','polymorph'],['SPE_POLYMORPH','polymorph'],
    ['POT_POLYMORPH','polymorph'],['WAN_CANCELLATION','cancellation'],['SPE_CANCELLATION','cancellation'],
    ['WAN_TELEPORTATION','teleportation'],['SPE_TELEPORT_AWAY','teleportation'],['WAN_MAKE_INVISIBLE','invisibility'],
    ['WAN_LOCKING','locking'],['SPE_WIZARD_LOCK','locking'],['WAN_PROBING','probing'],['WAN_OPENING','opening'],
    ['SPE_KNOCK','opening'],['SPE_HEALING','healing'],['SPE_EXTRA_HEALING','healing'],['WAN_LIGHT','light'],
    ['WAN_SLEEP','sleep'],['SPE_STONE_TO_FLESH','stone-to-flesh'],['SPE_DRAIN_LIFE','drain-life']];
await check('all 26 immediate effect sources deliver the 16 exact kinds before any effect',async()=>{
    await fresh();const mon=await monster();api.state.set('heroVeto',true);
    for(const [name,kind]of immediate){
        const obj=object(name);aim(mon);clear();const before=hp(mon);
        assert.equal(await bhitm(mon,obj),0);assert.deepEqual(hp(mon),before);assert.deepEqual(draws(),[]);
        assert.deepEqual(events().map(e=>[e.event,e.value.kind]),[['module','magic:'+kind],['hero','magic:'+kind]]);
    }
});
await check('immediate module refusal short circuits hero; wand of nothing stays unasked',async()=>{
    await fresh();const mon=await monster();api.state.set('moduleVeto',true);const wand=object('WAN_STRIKING');aim(mon);clear();
    await bhitm(mon,wand);assert.deepEqual(events().map(e=>e.event),['module']);
    const nothing=object('WAN_NOTHING');clear();await bhitm(mon,nothing);assert.deepEqual(events(),[]);assert.deepEqual(draws(),[]);
});
await check('all eight ray kinds preserve range on veto, for hero and monster rays',async()=>{
    const kinds=['magic-missile','fire','cold','sleep','death','lightning','poison-gas','acid'];
    for(const source of [0,-10])for(let i=0;i<8;i++){
        await fresh();const mon=await monster();api.state.set('heroVeto',true);api.state.set('moduleVeto',source<0);clear();
        const before=mon.mhp;await dobuzz(source<0?source-i:i,1,31,10,1,0,false,false);
        assert.equal(mon.mhp,before);
        assert.deepEqual(events().map(e=>[e.event,e.value.kind]),source<0
            ?[['module','magic:'+kinds[i]]]:[['module','magic:'+kinds[i]],['hero','magic:'+kinds[i]]]);
        assert.equal(draws().some(s=>s.startsWith('rnd(20)=')),false);
    }
});
await check('ray veto adds no draws or animation range loss compared with an empty path',async()=>{
    const rows=[];
    for(const target of [true,false]){
        await fresh();if(target)await monster();api.state.set('heroVeto',true);clear();
        await dobuzz(0,1,31,10,1,0,false,false);rows.push({draws:draws(),frames:run._pendingAnimFrames.length});
    }
    assert.deepEqual(rows[0],rows[1]);details.rayRange=rows[0];
});
await check('blast admission precedes floor burning but protects only the refused monster',async()=>{
    await fresh();const mon=await monster('combat:target',34,10),other=await monster('human',35,10);
    await api.createObject({id:'scroll of identify',quantity:30},34,10);api.state.set('moduleVeto',true);clear();
    const before=mon.mhp,otherhp=other.mhp;await explode(34,10,1,30,0,EXPL_FIERY);
    assert.equal(mon.mhp,before);assert.ok(other.mhp<otherhp);
    const originals=api.state.get('floorBefore');assert.ok(originals.some(o=>o.quantity===30));
    assert.ok(api.objects_at(34,10).reduce((n,o)=>n+o.quantity,0)<30);
    assert.deepEqual(events().map(e=>[e.event,e.value.kind]),[['module','magic:blast']]);
});
await check('charm and fear spell refusal does not intercept either scroll',async()=>{
    for(const [spell,scroll,kind] of [['SPE_CHARM_MONSTER','SCR_TAMING','charm'],['SPE_CAUSE_FEAR','SCR_SCARE_MONSTER','fear']]){
        await fresh();const mon=await monster();api.state.set('moduleVeto',true);let obj=object(spell);obj.blessed=obj.cursed=0;clear();
        const before=hp(mon);await seffects(obj);assert.deepEqual(hp(mon),before);
        assert.deepEqual(events().map(e=>[e.event,e.value.kind]),[['module','magic:'+kind]]);
        obj=object(scroll);obj.blessed=obj.cursed=0;clear();await seffects(obj);assert.deepEqual(events(),[]);
        if(kind==='charm'){assert.equal(mon.mpeaceful,1);assert.equal(mon.mtame,0);}
        else assert.ok(mon.mflee);
    }
});
await check('chain lightning refusal retains propagation to a following native monster',async()=>{
    await fresh();const mon=await monster('combat:target',32,10),other=await monster('human',33,10);
    api.state.set('moduleVeto',true);game.u.uen=game.u.uenmax=100;clear();const before=mon.mhp,otherhp=other.mhp;
    await spelleffects(ONAMES.SPE_CHAIN_LIGHTNING,false,true);assert.equal(mon.mhp,before);assert.ok(other.mhp<otherhp);
    assert.ok(events().length>0);assert.ok(events().every(e=>e.event==='module'&&e.value.kind==='magic:lightning'));
});
await check('monster slot refusal skips rolls but retains native to-hit setup draw',async()=>{
    await fresh();const mon=await monster('combat:claws');mon.mux=31;mon.muy=10;game.u.uac=-10;
    api.state.set('vetoSlots',[1,2]);clear();const before=game.u.uhp;
    assert.equal(await mattacku(mon),0);assert.equal(game.u.uhp,before);
    assert.deepEqual(events().map(e=>[e.event,e.value.slot]),[['slot',1],['slot',2]]);
    assert.equal(draws().filter(s=>s.startsWith('rnd(10)=')).length,1);
    assert.equal(draws().some(s=>/^rnd\(2[01]\)=/.test(s)),false);
});
await check('native species, swallowed non-engulf slots and invulnerable hero never ask slot hook',async()=>{
    for(const mode of ['native','swallowed','prayer']){
        await fresh();const mon=await monster(mode==='native'?'kitten':'combat:claws');mon.mux=31;mon.muy=10;
        if(mode==='swallowed'){game.u.uswallow=1;game.u.ustuck=mon;}
        if(mode==='prayer'){game.u.uinvulnerable=1;game.multi=-3;}
        clear();await mattacku(mon);assert.deepEqual(events(),[],mode);
        if(mode==='prayer')assert.equal(game.u.uinvulnerable,1);
    }
});
await check('wild miss skips remaining physical slots before hook dispatch',async()=>{
    await fresh();const mon=await monster('combat:claws');aim(mon);
    await do_blinding_ray(object('EXPENSIVE_CAMERA'));assert.equal(mon.mcansee,0);
    mon.mux=33;mon.muy=10;clear();
    await mattacku(mon);assert.deepEqual(events().map(e=>e.value.slot),[1]);
});
await check('a listener which kills the attacker ends the current attack immediately',async()=>{
    await fresh();const mon=await monster('combat:claws');mon.mux=31;mon.muy=10;
    api.on('monster_attack_hero',async()=>{await mongone(mon);return true;});clear();
    assert.equal(await mattacku(mon),1);assert.equal(mon.mhp,0);assert.deepEqual(events().map(e=>e.value.slot),[1]);
    assert.equal(draws().some(s=>/^rnd\(2[01]\)=/.test(s)),false);
});

await check('a refused bhitm continues its beam and still spends three range',async()=>{
    const rows=[];
    for(const target of [true,false]){
        await fresh();if(target)await monster();api.state.set('heroVeto',true);
        const obj=object('WAN_STRIKING');clear();
        await bhit(1,0,7,ZAPPED_WAND,bhitm,null,{obj});
        rows.push({x:game.bhitpos.x,draws:draws(),events:events()});
    }
    assert.equal(rows[1].x-rows[0].x,3);assert.equal(rows[0].events.length,2);
    assert.deepEqual(rows[0].draws,rows[1].draws);details.immediateRange=rows.map(({x,draws})=>({x,draws}));
});
await check('redirected hero rays bypass admission while monster rays ask for a module-owned steed',async()=>{
    // Constructed mounted relation using a real registered pony. Twelve fixed
    // shots qualify the native rn2(3) redirect, without adaptive seed selection.
    for(const type of [0,-10]){
        await fresh();const mon=await monster('combat:steed');remove_monster(mon.mx,mon.my);
        game.u.ux=mon.mx;game.u.uy=mon.my;game.u.usteed=mon;vision_recalc();
        api.state.set('moduleVeto',true);api.state.set('heroVeto',true);clear();const before=mon.mhp;
        for(let shot=0;shot<12;shot++)await dobuzz(type,1,31,10,1,0,false,false);
        assert.ok(draws().some(s=>s==='rn2(3)=0'));
        if(type>=0){assert.deepEqual(events(),[]);assert.ok(mon.mhp<before);}
        else{assert.equal(mon.mhp,before);assert.ok(events().length>0);assert.ok(events().every(e=>e.event==='module'));}
    }
});

async function supplied() {
    const source=new URL('../phase2/extensions/quendor/',import.meta.url);
    const files=Object.fromEntries(fs.readdirSync(source,{recursive:true})
        .filter(n=>n.endsWith('.mjs')||n==='module.json').map(n=>[n,fs.readFileSync(new URL(n,source),'utf8')]));
    await fresh({id:'quendor',entry:'index.mjs',files});
}
await check('unchanged Guardian melee callback throws the hero through native hurtle',async()=>{
    await supplied();const mon=await monster('quendor:stone_guardian');game.context.forcefight=1;clear();
    const before=mon.mhp;assert.equal(await do_attack(mon),true);assert.equal(mon.mhp,before);assert.ok(game.u.ux<31);
    assert.equal(api.state.get('guardian_flight'),true);assert.ok(run._pendingAnimFrames.length>0);
    assert.ok(draws().some(s=>s.startsWith('rn2(6)=')));
    details.guardianMelee={constructed:true,to:[game.u.ux,game.u.uy],frames:run._pendingAnimFrames.length,draws:draws()};
});
await check('unchanged Guardian projectile callback bounces a hit without damage',async()=>{
    await supplied();const mon=await monster('quendor:stone_guardian'),obj=object('DAGGER');obj.spe=30;
    game.u.ulevel=30;game.thrownobj=obj;aim(mon);clear();const before=mon.mhp;
    await thitmonst(mon,obj);assert.equal(mon.mhp,before);assert.equal(api.state.get('guardian_bounce'),true);
    assert.ok(draws().some(s=>s.startsWith('rn2(4)=')));details.guardianProjectile={constructed:true,draws:draws(),message:messages()};
});
await check('unchanged pirate ignores ranged attacks and refuses his own quiet-stage slots',async()=>{
    await supplied();const mon=await monster('quendor:dread_pirate'),obj=object('WAN_STRIKING');aim(mon);clear();
    const before=mon.mhp;await bhitm(mon,obj);assert.equal(mon.mhp,before);assert.equal(draws().some(s=>s.startsWith('d(2,12)=')),false);
    api.state.set('thief_stage','watching');mon.mux=31;mon.muy=10;clear();const uhp=game.u.uhp;
    await mattacku(mon);assert.equal(game.u.uhp,uhp);assert.equal(draws().some(s=>/^rnd\(2[0-2]\)=/.test(s)),false);
});

console.log(JSON.stringify({checks:results.length,passed:results.filter(r=>r.pass).length,results,details},null,2));
if(results.some(r=>!r.pass))process.exitCode=1;
