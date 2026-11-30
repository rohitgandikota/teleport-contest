// Specification-backed module methods plus explicitly constructed native-owner edges.
// No new C oracle: the separate maintained f08 fixture comparator is unchanged.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createSession, importLivesnap } from '../phase2-adapter.mjs';
import { game } from '../js/gstate.js';
import { prepareModules } from '../js/extensions.js';
import { installGameExtensions } from '../js/extension-host.js';
import { init_objects } from '../js/o_init.js';
import { reset_mons } from '../js/role.js';
import { reset_mvitals, makemon } from '../js/makemon.js';
import { mksobj, place_object, add_to_container, add_to_minv, container_weight } from '../js/mkobj.js';
import { addinv, obj_extract_self, useup, useupf, weight } from '../js/invent.js';
import { setuwep, setuqwep, setuswapwep } from '../js/wield.js';
import { setworn } from '../js/worn.js';
import { doname } from '../js/objnam.js';
import { exist_artifact, nartifact_exist } from '../js/artifact.js';
import { is_soko_prize, OBJ_FLOOR, OBJ_INVENT, OBJ_CONTAINED, OBJ_BURIED, OBJ_MIGRATING } from '../js/obj.js';
import { ONAMES } from '../js/objects_data.js';
import { PMNAMES } from '../js/monst_data.js';
import { W_ARM, MIGR_RANDOM, MIGR_NOBREAK } from '../js/const.js';
import { init_dungeons, find_level } from '../js/dungeon.js';
import { mklev } from '../js/mklev.js';
import { deferred_goto } from '../js/do.js';
import { u_on_newpos } from '../js/teleport.js';
import { resetInputState } from '../js/input.js';
import { gamestate_encode, gamestate_decode } from '../js/save.js';
import { record_achievement } from '../js/insight.js';
import { getRngLog } from '../js/rng.js';
import { setup, seed, clearMessages, messages } from './half-damage-intrinsic-setup.mjs';

const results=[], details={};
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x, (_key, value) => typeof value === 'bigint' ? { bigint: value.toString() } : value)).digest('hex');
async function check(name,body){try{await body();results.push({name,pass:true});}
 catch(e){results.push({name,pass:false,error:e.stack});}}
const content={namespace:'sample',objects:[
 {id:'sample:box',like:'large box',name:'jeweled egg',weight:2},
 {id:'sample:dart',like:'dart',name:'tiny dart'},
 {id:'sample:token',like:'diamond',name:'bright token'},
],monsters:[],artifacts:[{id:'sample:kept',object:'sample:token',name:'The Token',identified:true}]};
function mod(extra='',branch=true){return{id:'sample',entry:'index.mjs',files:{
 'module.json':JSON.stringify({id:'sample',version:1,name:'Sample',description:'Object method controls',entry:'index.mjs',defaultEnabled:true}),
 'index.mjs':`export const content=${JSON.stringify(content)};
 async function build(api){await api.des.level_init({style:'solidfill',fg:'.',lit:1});await api.des.level_flags('mazelevel','nomongen','noflip');}
 ${branch?`export const definition={id:'sample',nativeRole:'sokoban',displayName:'Quendor',direction:'up',levels:[
 {id:'lower',completionState:'lower_done',build},{id:'upper',completionState:'upper_done',build}]};`:''}
 export function install(api){${extra}}`}};}
const other={id:'other',entry:'index.mjs',files:{'module.json':JSON.stringify({id:'other',version:1,name:'Other',description:'',entry:'index.mjs',defaultEnabled:true}),
 'index.mjs':`export const content={namespace:'other',objects:[{id:'other:box',like:'chest',name:'foreign box'}],monsters:[],artifacts:[]};export function install(){}`}};
let api, otherApi;
async function fresh(branch=true){await setup('Wizard','OPTIONS=!bones\n');game.extensionChoices=prepareModules([mod('',branch),other]);
 const host=await installGameExtensions();api=host.apis.get('sample');otherApi=host.apis.get('other');
 init_objects();reset_mons();reset_mvitals();seed(17);init_dungeons();clearMessages();}
const rng=()=>structuredClone([game.coreCtx,game.dispCtx,game.luaCtx]);
const find=oid=>{function chain(xs){for(const o of xs||[]){if(o.o_id===oid)return o;const found=chain(o.cobj);if(found)return found;}return null;}
 return chain(game.invent)||chain(game.level.objects)||chain(game.level.buriedobjs)||chain(game.migrating_objs)
 ||game.level.monsters.map(m=>chain(m.minvent)).find(Boolean);};
async function floor(id='sample:box',quantity=1,x=33){return find((await api.createObject({id,quantity},x,10)).oid);}
async function held(id,quantity=1){const obj=await floor(id,quantity);await obj_extract_self(obj);return await addinv(obj);}
async function inside(box,obj){await obj_extract_self(obj);const out=add_to_container(box,obj);container_weight(box);return out;}
function physical(){return gamestate_encode({invent:game.invent,objects:game.level.objects,buried:game.level.buriedobjs,
 monsters:game.level.monsters,migrating:game.migrating_objs,context:game.context,xlock:game.xlock,rng:rng(),moves:game.moves});}

await check('setLock: fields, knowledge, naming and exact no-op',async()=>{
 await fresh();assert.equal(typeof api.setLock,'function');const box=await floor();box.otrapped=1;box.lknown=1;
 const xlock={box,usedtime:7,chance:23,picktyp:ONAMES.LOCK_PICK};game.xlock=xlock;
 const before=rng(),turn=game.moves,msg=messages();
 for(const [state,known,want] of [['locked',undefined,[1,0,1]],['unlocked',false,[0,0,0]],['broken',true,[0,1,1]],['locked',null,[1,0,1]]]){
  assert.equal(await api.setLock(box.o_id,state,known),true);assert.deepEqual([box.olocked,box.obroken,box.lknown],want);
  assert.equal(box.otrapped,1);assert.equal(game.xlock,xlock);assert.equal(game.xlock.usedtime,7);
 }
 assert.match(doname(box),/locked jeweled egg/);
 const same=physical();assert.equal(await api.setLock(box.o_id,'locked'),true);assert.deepEqual(physical(),same);
 assert.deepEqual(rng(),before);assert.equal(game.moves,turn);assert.equal(messages(),msg);
});
await check('setLock: invalid arguments and native/foreign/non-box/missing rejection are atomic',async()=>{
 await fresh();assert.equal(typeof api.setLock,'function');const native=await floor('large box'),foreign=await floor('other:box'),dart=await floor('sample:dart');
 const before=physical();for(const oid of [native.o_id,foreign.o_id,dart.o_id,987654]) assert.equal(await api.setLock(oid,'locked'),false);
 for(const args of [[987654,'bad'],[native.o_id,1],[native.o_id,'locked',0],[native.o_id,'locked','false']])await assert.rejects(api.setLock(...args),TypeError);
 assert.deepEqual(physical(),before);
});
await check('setLock: actual active roots include buried and monster containers',async()=>{
 await fresh();assert.equal(typeof api.setLock,'function');const roots=[await held('large box'),await floor('large box',1,34)];
 const buried=await floor('large box',1,35);await obj_extract_self(buried);buried.where=OBJ_BURIED;(game.level.buriedobjs||=[]).push(buried);roots.push(buried);
 const mon=await makemon(game.mons[PMNAMES.PM_BLUE_JELLY],34,12,0);const pack=await floor('large box',1,36);await obj_extract_self(pack);add_to_minv(mon,pack);roots.push(pack);
 for(const root of roots){const inner=await inside(root,await floor('large box',1,32));const box=await inside(inner,await floor());
  const before=rng();assert.equal(await api.setLock(box.o_id,'broken',true),true);assert.deepEqual([box.obroken,box.olocked,box.lknown],[1,0,1]);assert.deepEqual(rng(),before);}
});
await check('consume: native held stack matches useup including weight, inventory and RNG',async()=>{
 const run=async(method)=>{await fresh();const obj=await held('dart',3);obj.in_use=true;seed(19);const before=rng();
  if(method)assert.equal(await api.consume(obj.o_id),true);else await useup(obj);
  assert.equal(obj.quan,2);assert.equal(obj.owt,weight(obj));assert.equal(obj.in_use,false);assert.deepEqual(rng(),before);
  return{object:gamestate_encode(obj),inventory:gamestate_encode(game.invent),rng:rng(),messages:messages()};};
 const expected=await run(false);details.heldNativeControl=hash(expected);assert.deepEqual(await run(true),expected);
});
await check('consume: native floor stack matches useupf, including its own draw',async()=>{
 const run=async(method)=>{await fresh();const obj=await floor('gold piece',3);seed(23);const start=getRngLog().length;
  if(method)assert.equal(await api.consume(obj.o_id),true);else await useupf(obj,1);
  assert.equal(obj.quan,2);return{object:gamestate_encode(obj),objects:gamestate_encode(game.level.objects),rng:rng(),draws:getRngLog().slice(start),messages:messages()};};
 const expected=await run(false);details.floorNativeControl=hash(expected);assert.deepEqual(await run(true),expected);
});
await check('consume: worn armor refused, weapons and quiver use canonical unwielding',async()=>{
 await fresh();assert.equal(typeof api.consume,'function');const armor=await held('leather armor');await setworn(armor,W_ARM);
 const before=physical();assert.equal(await api.consume(armor.o_id),false);assert.deepEqual(physical(),before);
 for(const [setter,field] of [[setuwep,'uwep'],[setuswapwep,'uswapwep'],[setuqwep,'uquiver']]){
  const obj=await held('sample:dart');await setter(obj);assert.equal(game.u[field],obj);
  assert.equal(await api.consume(obj.o_id),true);assert.equal(game.u[field],null);assert.equal(game.invent.includes(obj),false);
 }
});
await check('consume: recursive held/floor container weights and artifact keeping',async()=>{
 await fresh();assert.equal(typeof api.consume,'function');
 for(const root of [await held('large box'),await floor('large box',1,34)]){
  const inner=await inside(root,await floor('large box',1,35));const obj=await inside(inner,await floor('gold piece',3,36));
  const before=rng();assert.equal(await api.consume(obj.o_id),true);assert.equal(obj.quan,2);assert.equal(inner.owt,weight(inner));assert.equal(root.owt,weight(root));
  await api.consume(obj.o_id);await api.consume(obj.o_id);assert.equal(inner.cobj.includes(obj),false);assert.equal(root.owt,weight(root));assert.deepEqual(rng(),before);
 }
 const art=find((await api.createObject({id:'sample:token',artifact:'sample:kept'},33,10)).oid),index=art.oartifact;
 const box=await floor('large box',1,34);await inside(box,art);const old={...game.artiexist[index]},before=rng();
 assert.equal(await api.consume(art.o_id),true);assert.equal(find(art.o_id),undefined);
 const flags=game.artiexist[index];assert.deepEqual(flags,{...old,gift:0,wish:0,named:0,viadip:0,lvldef:0,bones:0,rndm:0});
 assert.equal(exist_artifact(art.otyp,'The Token'),true);assert.equal(nartifact_exist(),1);assert.deepEqual(rng(),before);
 const round=gamestate_decode(gamestate_encode(game.artiexist));assert.deepEqual(round,game.artiexist);
 const renewed=await api.createObject({id:'sample:token',artifact:'sample:kept'},35,10);assert.ok(renewed);assert.equal(game.artiexist[index].lvldef,1);
 assert.equal(await api.createObject({id:'sample:token',artifact:'sample:kept'},36,10),null);
});
await check('consume: buried, monster, free, unknown and migrating objects are unchanged',async()=>{
 await fresh();assert.equal(typeof api.consume,'function');const buried=await floor();await obj_extract_self(buried);buried.where=OBJ_BURIED;(game.level.buriedobjs||=[]).push(buried);
 const mon=await makemon(game.mons[PMNAMES.PM_BLUE_JELLY],34,12,0);const carried=await floor('sample:dart');await obj_extract_self(carried);add_to_minv(mon,carried);
 const free=mksobj(ONAMES.DART,false,false),before=physical();
 for(const oid of [buried.o_id,carried.o_id,free.o_id,987654])assert.equal(await api.consume(oid),false);assert.deepEqual(physical(),before);
});
await check('sendObject: exact migration fields, contained contents/weights and zero scheduling RNG',async()=>{
 await fresh();assert.equal(typeof api.sendObject,'function');const root=await floor('large box'),inner=await inside(root,await floor('large box',1,34));
 const obj=await inside(inner,await floor('sample:box',1,35)),child=await inside(obj,await floor('potion of healing',1,36));
 obj.no_charge=1;game.xlock={box:obj,usedtime:5,chance:10,picktyp:ONAMES.LOCK_PICK};const dest={...find_level('upper').dlevel},from={...game.u.uz},before=rng(),turn=game.moves;
 assert.equal(await api.sendObject(obj.o_id,'upper'),true);assert.equal(obj.where,OBJ_MIGRATING);assert.equal(game.migrating_objs[0],obj);
 assert.deepEqual([obj.ox,obj.oy,obj.owornmask],[dest.dnum,dest.dlevel,MIGR_RANDOM|MIGR_NOBREAK]);
 assert.deepEqual([obj.omigr_from_dnum,obj.omigr_from_dlevel],[from.dnum,from.dlevel]);assert.equal(obj.no_charge,0);
 assert.equal(obj.cobj[0],child);assert.equal(child.ocontainer,obj);assert.equal(child.where,OBJ_CONTAINED);
 assert.equal(inner.cobj.includes(obj),false);assert.equal(root.owt,weight(root));assert.equal(game.xlock.box,null);
 assert.equal(game.moves,turn);assert.deepEqual(rng(),before);assert.equal(await api.consume(obj.o_id),false);
});
await check('sendObject: foreign/unknown destinations throw; forbidden roots/current level refuse atomically',async()=>{
 await fresh();assert.equal(typeof api.sendObject,'function');const obj=await held('sample:box');const buried=await floor();await obj_extract_self(buried);buried.where=OBJ_BURIED;(game.level.buriedobjs||=[]).push(buried);
 const mon=await makemon(game.mons[PMNAMES.PM_BLUE_JELLY],34,12,0),pack=await floor();await obj_extract_self(pack);add_to_minv(mon,pack);
 const before=physical();for(const oid of [obj.o_id,buried.o_id,pack.o_id,987654])assert.equal(await api.sendObject(oid,'upper'),false);
 for(const dest of ['unknown',1,'dungeon:0:2'])await assert.rejects(api.sendObject(obj.o_id,dest),TypeError);
 await assert.rejects(otherApi.sendObject(obj.o_id,'upper'),TypeError);assert.deepEqual(physical(),before);
 game.u.uz={...find_level('upper').dlevel};const floorObj=await floor();const same=physical();assert.equal(await api.sendObject(floorObj.o_id,'upper'),false);assert.deepEqual(physical(),same);
});
await check('sendObject: actual deferred travel delivers glass before module level_travel',async()=>{
 await fresh();assert.equal(typeof api.sendObject,'function');game.u.uz={...find_level('lower').dlevel};game.u.uz0={...game.u.uz};await mklev();await u_on_newpos(31,10);resetInputState();
 const obj=await floor('potion of healing'),id=obj.o_id;
 game.extensionHost.hooks.on('sample','level_travel',()=>{details.deliverySeen=game.level.objects.some(o=>o===obj&&o.o_id===id&&o.where===OBJ_FLOOR);});
 assert.equal(await api.sendObject(id,'upper'),true);await api.transfer('upper','');await deferred_goto();assert.equal(details.deliverySeen,true);
 assert.equal(obj.where,OBJ_FLOOR);assert.equal(obj.owornmask,0);assert.equal(obj.omigr_from_dnum,0);assert.equal(obj.omigr_from_dlevel,0);assert.equal(obj.quan,1);
});
await check('markPrize: monster-held nested prize enters native inventory once with specified log',async()=>{
 await fresh();assert.equal(typeof api.markPrize,'function');const mon=await makemon(game.mons[PMNAMES.PM_BLUE_JELLY],34,12,0),box=await floor('large box');await obj_extract_self(box);add_to_minv(mon,box);
 const obj=await inside(box,await floor()),before=rng(),turn=game.moves;assert.equal(api.markPrize(obj.o_id),true);
 assert.equal(is_soko_prize(obj),true);assert.equal(obj.nomerge,1);assert.equal((game.u.uachieved||[]).includes(11),false);assert.deepEqual(rng(),before);assert.equal(game.moves,turn);
 const fields={oid:game.context.achieveo.soko_prize_oid,otyp:game.context.achieveo.soko_prize_otyp};assert.deepEqual(fields,{oid:obj.o_id,otyp:obj.otyp});
 const marked=physical();assert.equal(api.markPrize(obj.o_id),false);assert.deepEqual(physical(),marked);
 await obj_extract_self(obj);await addinv(obj);assert.equal(game.u.uachieved.filter(x=>x===11).length,1);assert.equal(obj.nomerge,0);assert.equal(game.context.achieveo.soko_prize_oid,0);
 assert.equal(game.gamelog.at(-1).text,'acquired the jeweled egg of Quendor');const log=structuredClone(game.gamelog);
 await obj_extract_self(obj);await addinv(obj);assert.deepEqual(game.gamelog,log);assert.equal(api.markPrize(obj.o_id),false);
});
await check('markPrize: carried object waits until re-entry; invalid owner/id guards are atomic',async()=>{
 await fresh();assert.equal(typeof api.markPrize,'function');const obj=await held('sample:box'),before=physical();
 assert.equal(otherApi.markPrize(obj.o_id),false);assert.equal(api.markPrize(987654),false);assert.deepEqual(physical(),before);
 assert.equal(api.markPrize(obj.o_id),true);assert.equal((game.u.uachieved||[]).includes(11),false);await obj_extract_self(obj);await addinv(obj);assert.equal((game.u.uachieved||[]).includes(11),true);
 await fresh(false);const other=await floor();const same=physical();assert.equal(api.markPrize(other.o_id),false);assert.deepEqual(physical(),same);
});
await check('native prize wording and duplicate suppression remain exact without replacement',async()=>{
 await fresh(false);game.context.achieveo={soko_prize_otyp:ONAMES.BAG_OF_HOLDING,mines_prize_otyp:ONAMES.LUCKSTONE};const before=rng();
 record_achievement(11);record_achievement(10);record_achievement(11);
 assert.deepEqual(game.gamelog.slice(-2).map(x=>x.text),['acquired the Sokoban bag of holding',"acquired the Mines' End luckstone"]);assert.deepEqual(rng(),before);
 details.nativePrizeLogs=structuredClone(game.gamelog.slice(-2));
});

await check('public module callbacks, real pickup/travel, kept artifact and fresh Livesnap continuation',async()=>{
 const module=mod(`
 api.on('end_turn',async()=>{
   const stage=api.state.get('stage')||0,h=api.hero();
   if(stage===0){
     const box=await api.createObject({id:'sample:box'},h.x,h.y);api.state.set('prize',box.oid);
     api.state.set('locked',await api.setLock(box.oid,'unlocked',true));api.state.set('marked',api.markPrize(box.oid));
     const token=await api.createObject({id:'sample:token',artifact:'sample:kept'},h.x,h.y);
     api.state.set('consumed',await api.consume(token.oid));
     const glass=await api.createObject({id:'potion of healing'},h.x,h.y);
     api.state.set('sent',await api.sendObject(glass.oid,'upper'));api.state.set('glass',glass.oid);
   }else if(stage===1){await api.transfer('upper','');}
   api.state.set('stage',stage+1);
 });
 api.on('level_travel',()=>{
   const oid=api.state.get('glass');let found=null;
   for(let y=0;y<21;y++)for(let x=1;x<80;x++)for(const o of api.objects_at(x,y))if(o.oid===oid)found=o;
   api.state.set('delivered',found);
 });`);
 const config={seed:42,datetime:'20000110090000',tzOffset:0,jsModules:[module],
 nethackrc:'OPTIONS=name:Desired,role:Wizard,race:human,gender:male,align:neutral,playmode:debug\nOPTIONS=!autopickup,!legacy,!tutorial,!tips,!bones,pettype:none\n'};
 let {session,observation}=await createSession(config);let saved,continuation,expected;
 const state=()=>game.extensionHost.states.get('sample').api;
 async function command(key){const out=[await session.step(key)];while(out.at(-1).phase!=='command'&&out.length<12)out.push(await session.step(' '));assert.equal(out.at(-1).phase,'command');return out;}
 try{
  for(let i=0;observation.phase!=='command'&&i<8;i++)observation=await session.step(' ');
  assert.equal(observation.phase,'command');await command('.');
  for(const name of ['locked','marked','consumed','sent'])assert.equal(state().get(name),true,name);
  saved=await session.exportLivesnap();const artifact=game.extensionHost.types.artifacts[0];
  assert.equal(game.artiexist[artifact.index].exists,1);assert.equal(game.artiexist[artifact.index].found,1);assert.equal(game.artiexist[artifact.index].lvldef,0);
  continuation=await command(',');assert.equal((game.u.uachieved||[]).includes(11),true);
  assert.ok(game.gamelog.some(x=>x.text==='acquired the jeweled egg of Quendor'));
  assert.equal(state().get('delivered').oid,state().get('glass'));assert.equal(state().get('delivered').quantity,1);
  expected=await session.exportLivesnap();details.publicTraceSHA256=hash(continuation);details.publicBoundaries=continuation.length;
 }finally{await session.close();}
 ({session}=await importLivesnap(saved,config));try{
  assert.deepEqual(await command(','),continuation);assert.deepEqual(await session.exportLivesnap(),expected);
 }finally{await session.close();}
});
console.log(JSON.stringify({groups:results.length,passed:results.filter(x=>x.pass).length,results,details}));
if(results.some(x=>!x.pass))process.exitCode=1;
