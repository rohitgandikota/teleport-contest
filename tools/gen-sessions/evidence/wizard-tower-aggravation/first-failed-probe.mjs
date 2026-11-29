import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const file = n => new URL(n, import.meta.url);
const read = n => JSON.parse(readFileSync(file(n)));
const sha = n => createHash('sha256').update(readFileSync(file(n))).digest('hex');
const save = (n, v) => writeFileSync(file(n), JSON.stringify(v, null, 2)+'\n', {flag:'wx'});
const lock = read('run-lock.json'), runtime = read('runtime.json');
for (const [n, h] of Object.entries(lock.files)) assert.equal(sha(n), h, n);
for (const [n, h] of Object.entries(runtime)) assert.equal(sha(n), h, n);
const recipe = read('recipe.json'), input = read('input-lock.json'), plans = read('predictions.json');
assert.deepEqual(recipe.segments.map(s => Object.fromEntries(input.fields.map(k =>
    [k, {present:Object.hasOwn(s,k), value:s[k]??null}]))), input.tuples);
assert.deepEqual(recipe.segments.map(s => Array.from(s.moves, c=>c.charCodeAt(0))), input.keys);
save('preflight.json', {beforeGameplayImports:true, runtimeFiles:280, exactInputs:true});
const {runSegment} = await import('./js/jsmain.js');
const {InMemoryStorage} = await import('./js/storage.js');
const {ONAMES} = await import('./js/objects_data.js');
const {PMNAMES} = await import('./js/monsters_data.js');
const {outputs, hashes, deferred} = await import('./tools/half-damage-reader-observe.mjs');
const {decodeScreen, renderCell} = await import('./frozen/screen-decode.mjs');
const inside = (xy, rect) => rect.nlx > 0 && xy[0]>=rect.nlx && xy[0]<=rect.nhx
    && xy[1]>=rect.nly && xy[1]<=rect.nhy;
const results = [];
for (const [index, part] of recipe.segments.entries()) {
    const plan = plans[index], states = [], checks = [];
    const check = (kind, name, fn) => {
        try { fn(); checks.push({kind,name,pass:true}); }
        catch (e) { checks.push({kind,name,pass:false,error:e.message.slice(0,600)}); }
    };
    const previous = Object.getOwnPropertyDescriptor(globalThis, '__step_snapshot');
    let run;
    try {
        globalThis.__step_snapshot = {step:'*', cb(g, step) {
            if (!g.u || !g.level || step < plan.before) return;
            states.push({step, turn:g.moves, xy:[g.u.ux,g.u.uy], level:[g.u.uz.dnum,g.u.uz.dlevel],
                wizardLevel:g.wiz1_level, rectangle:{...g.dndest}, mortality:g.u.umortality||0,
                hinvis:g.u.intrinsic?.HInvis||0,
                inventory:(g.invent||[]).map(o=>({id:o.o_id,type:o.otyp,letter:o.invlet,cursed:!!o.cursed})),
                monsters:(g.level.monsters||[]).filter(m=>m.mhp>0).map(m=>({id:m.m_id,
                    species:m.mnum,xy:[m.mx,m.my],sleeping:!!m.msleeping,peaceful:!!m.mpeaceful,
                    strategy:m.mstrategy,mcanmove:m.mcanmove,frozen:m.mfrozen}))});
        }};
        run = await runSegment({...part, storage:new InMemoryStorage()});
    } finally {
        if (previous) Object.defineProperty(globalThis, '__step_snapshot', previous);
        else delete globalThis.__step_snapshot;
    }
    assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis, '__step_snapshot'), previous);
    const out = outputs(run), digest = hashes(out);
    const before = states.find(s=>s.step===plan.before), after = states.at(-1);
    const potion = before?.inventory.find(o=>o.letter===plan.invlet);
    const target = before?.monsters.find(m=>m.species===(plan.tower?PMNAMES.PM_WIZARD_OF_YENDOR:PMNAMES.PM_KITTEN));
    const finalTarget = after?.monsters.find(m=>m.id===target?.id);
    const text = out.screens.slice(plan.actionEnd).map(s=>decodeScreen(s)
        .map(row=>row.map(renderCell).join('').trimEnd()).join('\n')).join('\n');
    check('producer','all input boundaries',()=>assert.equal(out.screens.length,part.moves.length+1));
    check('producer','ordered random calls',()=>assert.deepEqual(out.slices.flat(),out.calls));
    check('producer','actual selected potion and curse',()=>{
        assert.equal(potion?.type,ONAMES.POT_INVISIBILITY); assert.equal(potion.cursed,plan.cursed);
    });
    check('producer','potion consumed and invisibility gained',()=>{
        assert.ok(potion); assert.ok(!after.inventory.some(o=>o.id===potion.id)); assert.ok(after.hinvis>0);
    });
    check('producer','actual cursed aggravation message',()=>
        assert.equal(text.includes('For some reason, you feel your presence is known.'),plan.cursed));
    check('producer','healthy action and elapsed turn',()=>{
        assert.equal(before.mortality,0); assert.equal(after.mortality,0); assert.ok(after.turn>before.turn);
    });
    check('producer','live sleeping target before quaff',()=>assert.ok(target?.sleeping));
    if (plan.tower) {
        check('producer','actual top tower level',()=>{
            assert.deepEqual(before.level,[1,16]); assert.deepEqual(after.level,before.level);
            assert.deepEqual(before.wizardLevel,{dnum:1,dlevel:16});
        });
        check('producer','hero outside and Wizard inside rectangle',()=>{
            assert.ok(before.rectangle.nlx>0); assert.ok(!inside(before.xy,before.rectangle));
            assert.ok(inside(target.xy,before.rectangle));
        });
        check('behavior','cross-boundary Wizard stays asleep',()=>assert.ok(finalTarget?.sleeping));
    } else {
        check('producer','ordinary dungeon and peaceful kitten',()=>{
            assert.deepEqual(before.level,[0,1]); assert.ok(target?.peaceful);
        });
        check('behavior','same-side kitten wakes',()=>assert.ok(finalTarget&&!finalTarget.sleeping));
    }
    const plain = outputs(await runSegment({...part, storage:new InMemoryStorage()}));
    const delayed = await deferred(part);
    check('neutrality','passive observer',()=>assert.deepEqual(hashes(plain),digest));
    check('neutrality','pending input',()=>assert.deepEqual(hashes(delayed),digest));
    const result = {index,name:part.name,producer:checks.filter(c=>c.kind==='producer').every(c=>c.pass),
        hashes:digest,checks,before,after,states};
    save(`case-${index}.json`,result); results.push(result);
    console.log(JSON.stringify({index,producer:result.producer,failures:checks.filter(c=>!c.pass)}));
}
for (const [n,h] of Object.entries(runtime)) assert.equal(sha(n),h,n);
save('negative-hashes.json',results.filter(r=>input.negativeIndexes.includes(r.index)).map(r=>({index:r.index,hashes:r.hashes})));
const checks=results.flatMap(r=>r.checks);
save('summary.json',{cases:3,producers:results.filter(r=>r.producer).length,passed:checks.filter(c=>c.pass).length,
    total:checks.length,failures:results.flatMap(r=>r.checks.filter(c=>!c.pass).map(c=>({index:r.index,...c}))),
    nativeExecutions:0,runtimeChanges:0});
if (checks.some(c=>!c.pass)) process.exitCode=1;
