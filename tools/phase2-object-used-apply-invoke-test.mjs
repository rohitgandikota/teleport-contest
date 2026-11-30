// Apply/invoke object_used owners: actual public commands with public module callbacks.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createSession, importLivesnap } from '../phase2-adapter.mjs';
import { game } from '../js/gstate.js';

const results=[],details={};
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x,(_k,v)=>typeof v==='bigint'?{bigint:v.toString()}:v)).digest('hex');
const text=o=>o.screen.cells.map(row=>row.map(c=>c.ch).join('')).join('\n');
const content={namespace:'sample',objects:[
 {id:'sample:token',like:'sack',name:'paper token',weight:1},
 {id:'sample:invoke',like:'diamond',name:'invokable stone',invokable:true},
 {id:'sample:book',like:'novel',name:'test paperback'},
 {id:'sample:scroll',like:'scroll of light',name:'test scroll'},
 {id:'sample:box',like:'large box',name:'test chest',weight:2},
],monsters:[],artifacts:[]};
function module(id,source){return{id,entry:'index.mjs',files:{
 'module.json':JSON.stringify({id,version:1,name:id,description:'Native object_used controls',entry:'index.mjs',defaultEnabled:true}),
 'index.mjs':source}};}
function modules(spec={}) {
 const cfg={target:'sample:token',quantity:3,policy:false,...spec};
 return [module('sample',`export const content=${JSON.stringify(content)};
 export function install(api){
 const cfg=${JSON.stringify(cfg)};
 function note(label,event){const rows=api.state.get('events')||[];rows.push({label,event,carried:api.hero(event.oid).carries});api.state.set('events',rows);}
 api.on('object_used',event=>{note('first',event);return false;});
 api.on('object_used',async event=>{
  note('handler',event);
  if(cfg.policy==='consume'){api.state.set('consumed',await api.consume(event.oid));return true;}
  return cfg.policy;
 });
 api.on('object_used',event=>{note('last',event);return false;});
 api.on('end_turn',async()=>{
  if(api.state.get('made'))return;api.state.set('made',true);
  const h=api.hero(),spec={id:cfg.target,quantity:cfg.quantity};
  const obj=cfg.floor?await api.createObject(spec,h.x,h.y):await api.createObject(spec);
  api.state.set('oid',obj.oid);
  if(cfg.target==='sample:box')await api.setLock(obj.oid,'locked',true);
  if(cfg.blind)api.state.set('blindfold',(await api.createObject({id:'blindfold'})).oid);
  if(cfg.weapon)api.state.set('weapon',(await api.createObject({id:'long sword',buc:'cursed'})).oid);
 });
 }`),module('tail',`export function install(api){api.on('object_used',event=>{const rows=api.state.get('events')||[];rows.push(event);api.state.set('events',rows);return false;});}`)];
}
const baseConfig={seed:42,datetime:'20000110090000',tzOffset:0,
 nethackrc:'OPTIONS=name:Desired,role:Wizard,race:human,gender:male,align:neutral,playmode:debug\nOPTIONS=!autopickup,!legacy,!tutorial,!tips,!bones,pettype:none,pauper,nudist\n'};
const state=()=>game.extensionHost.states.get('sample').api;
const events=()=>state().get('events')||[];
const tail=()=>game.extensionHost.states.get('tail').api.get('events')||[];
const item=(oid=state().get('oid'))=>game.invent.find(o=>o.o_id===oid)||game.level.objects.find(o=>o.o_id===oid);
async function check(name,body){try{await body();results.push({name,pass:true});}catch(e){results.push({name,pass:false,error:e.stack});}}
async function start(spec={}) {
 const config={...baseConfig,jsModules:modules(spec)};
 const {session,observation}=await createSession(config);
 const run={session,observation,trace:[observation],config};
 await finish(run);await keys(run,'.');await finish(run);
 assert.ok(item(),'public createObject delivered target');
 return run;
}
async function keys(run,s){for(const key of s){run.observation=await run.session.step(key);run.trace.push(run.observation);}return run.observation;}
async function finish(run,{cancel=false}={}){
 for(let i=0;run.observation.phase!=='command'&&i<12;i++){
  const screen=text(run.observation);
  if(screen.includes('--More--'))await keys(run,' ');
  else if(cancel)await keys(run,'\x1b');
  else throw Error('unexpected prompt: '+screen.split('\n').slice(0,3).join('|'));
 }
 assert.equal(run.observation.phase,'command');
}
async function action(run,how,letter=item().invlet){
 const command={apply:'a',invoke:'#invoke\n',dip:'#dip\n',read:'r'}[how];
 await keys(run,command);assert.equal(run.observation.phase,'prompt','object selection');
 await keys(run,letter);await finish(run,{cancel:true});
}
function orders(handled=true){assert.deepEqual(events().map(e=>e.label),handled?['first','handler']:['first','handler','last']);assert.equal(tail().length,handled?0:1);}

for(const how of ['apply','invoke'])for(const policy of [true,'used_up','consume']){
 const target=how==='invoke'?'sample:invoke':how==='read'?'sample:book':'sample:token';
 await check(`public ${how}: ${policy}, listener stop and one-unit lifetime`,async()=>{
  const run=await start({target,policy});try{
   const obj=item(),old=game.moves,literate=game.u.uconduct.literate||0;
   await action(run,how);orders();
   assert.equal(item()?.quan,policy===true?3:2);assert.equal(game.moves-old,1);
   assert.equal(game.u.uconduct.literate||0,literate+(how==='read'?1:0));
   assert.equal(events()[0].event.how,how);assert.equal(events()[0].event.oid,obj.o_id);assert.equal(events()[0].carried,true);
   if(policy==='consume')assert.equal(state().get('consumed'),true);
   details[`${how}/${policy}`]={trace:hash(run.trace),quantity:item().quan,events:events()};
  }finally{await run.session.close();}
 });
}
for(const [target,how,want,turns] of [
 ['sample:token','apply',"Sorry, I don't know how to use that.",0],
 ['sample:box','apply','You must put it down to unlock.',0],
 ['sample:invoke','invoke','Nothing happens.',1],
])await check(`public unhandled ${target}/${how}: native fallback and return`,async()=>{
 const run=await start({target,quantity:1});try{
  const old=game.moves;await action(run,how);orders(false);assert.equal(game.moves-old,turns);assert.ok(item());
  assert.ok(run.trace.some(o=>text(o).includes(want)),want);
 }finally{await run.session.close();}
});
await check('public selection cancellation never dispatches',async()=>{
 const run=await start({policy:true});try{
  const old=game.moves;for(const command of ['a','#invoke\n']){await keys(run,command);await finish(run,{cancel:true});}
  assert.deepEqual(events(),[]);assert.deepEqual(tail(),[]);assert.equal(game.moves,old);assert.equal(item().quan,3);
 }finally{await run.session.close();}
});
await check('public native apply admission and false fallthrough',async()=>{
 const handled=await start({target:'blindfold',quantity:1,policy:true});try{
  const facewear=game.u.ublindf;await action(handled,'apply');orders();assert.equal(game.u.ublindf,facewear);assert.equal(item().quan,1);
 }finally{await handled.session.close();}
 const fallback=await start({target:'blindfold',quantity:1});try{
  await action(fallback,'apply');orders(false);assert.equal(game.u.ublindf,item());assert.ok(game.u.ublind);
  details.nativeApplyTrace=hash(fallback.trace);
 }finally{await fallback.session.close();}
});
await check('public native and non-invokable module objects do not emit invoke hooks',async()=>{
 for(const [target,how] of [['diamond','invoke'],['sample:token','invoke']]){
  const run=await start({target,quantity:1,policy:true});try{
   await action(run,how);assert.deepEqual(events(),[]);assert.deepEqual(tail(),[]);assert.ok(item());
   details[`native/${how}`]=hash(run.trace);
  }finally{await run.session.close();}
 }
});
await check('public fresh Livesnap continuation preserves callback state and consumption',async()=>{
 let run=await start({target:'sample:invoke',policy:'used_up'});let save,trace,after;
 try{save=await run.session.exportLivesnap();run.trace=[];await action(run,'invoke');trace=run.trace;after=await run.session.exportLivesnap();}finally{await run.session.close();}
 const imported=await importLivesnap(save,run.config);run={...run,...imported,trace:[]};try{
  await action(run,'invoke');assert.deepEqual(run.trace,trace);assert.deepEqual(await run.session.exportLivesnap(),after);orders();
  details.importContinuation=hash(trace);
 }finally{await run.session.close();}
});

console.log(JSON.stringify({groups:results.length,passed:results.filter(x=>x.pass).length,results,details}));
if(results.some(x=>!x.pass))process.exitCode=1;
