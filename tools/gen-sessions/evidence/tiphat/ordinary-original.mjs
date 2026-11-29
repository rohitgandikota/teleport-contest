import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

const file = name => new URL(name, import.meta.url);
const read = name => JSON.parse(readFileSync(file(name)));
const sha = name => createHash('sha256').update(readFileSync(file(name))).digest('hex');
const save = (name, value) => writeFileSync(file(name), JSON.stringify(value, null, 2)+'\n', {flag:'wx'});
const lock = read('run-lock.json');
for (const [name, digest] of Object.entries(lock.files)) assert.equal(sha(name), digest, name);
const runtime = read('runtime.json');
for (const [name, digest] of Object.entries(runtime)) assert.equal(sha(name), digest, name);
const recipe = read('recipe.json'), predictions = read('predictions.json'), input = read('input-lock.json');
assert.deepEqual(recipe.segments.map(s => Object.fromEntries(input.fields.map(k =>
    [k, {present:Object.hasOwn(s,k), value:s[k]??null}]))), input.tuples);
assert.deepEqual(recipe.segments.map(s => Array.from(s.moves, c=>c.charCodeAt(0))), input.keys);
save('preflight.json', {beforeGameplayImports:true, runtimeFiles:Object.keys(runtime).length,
    recipeSHA256:sha('recipe.json'), exactInputTuples:true, exactKeys:true});

const {runSegment} = await import('./js/jsmain.js');
const {InMemoryStorage} = await import('./js/storage.js');
const {ONAMES} = await import('./js/objects_data.js');
const {W_ARMH} = await import('./js/const.js');
const {outputs, hashes, deferred} = await import('./tools/half-damage-reader-observe.mjs');
const {decodeScreen, renderCell} = await import('./frozen/screen-decode.mjs');
const obj = o => o ? Object.fromEntries(['o_id','otyp','invlet','quan','owornmask','cursed','bknown','where'].map(k=>[k,o[k]??null])) : null;
const results = [];
for (const [index, part] of recipe.segments.entries()) {
    const prediction = predictions[index], states = [];
    const previous = Object.getOwnPropertyDescriptor(globalThis, '__step_snapshot');
    let run;
    try {
        globalThis.__step_snapshot = {step:'*', cb(g, step) {
            if (!g.u || !g.level) return;
            states.push({step, turn:g.moves, xy:[g.u.ux,g.u.uy], hp:g.u.uhp,
                hpmax:g.u.uhpmax, mortality:g.u.umortality||0, multi:g.multi||0,
                direction:[g.u.dx,g.u.dy,g.u.dz], helmet:obj(g.u.uarmh),
                inventory:(g.invent||[]).map(obj), topline:g._toplines||'',
                monsters:(g.level.monsters||[]).filter(m=>m.mhp>0)
                    .map(m=>({id:m.m_id,species:m.mnum,xy:[m.mx,m.my]}))});
        }};
        run = await runSegment({...part, storage:new InMemoryStorage()});
    } finally {
        if (previous) Object.defineProperty(globalThis, '__step_snapshot', previous);
        else delete globalThis.__step_snapshot;
    }
    assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis, '__step_snapshot'), previous);
    const out = outputs(run), digest = hashes(out);
    const text = out.screens.map(s=>decodeScreen(s).map(row=>row.map(renderCell).join('').trimEnd()).join('\n'));
    const before = states.find(s=>s.step===prediction.before);
    const hat = before?.inventory.find(o=>o.otyp===ONAMES.FEDORA);
    const checks = [
        {kind:'producer', name:'all keys captured', pass:out.screens.length===part.moves.length+1},
        {kind:'producer', name:'actual wished fedora in slot a', pass:hat?.invlet==='a' && hat.quan===1},
        {kind:'producer', name:'actual wear and curse state', pass:!!hat
            && !!(hat.owornmask&W_ARMH)===prediction.helmetWorn
            && !!before.helmet===prediction.helmetWorn && !!hat.cursed===prediction.cursed},
        {kind:'producer', name:'healthy before command', pass:!!before && before.hp>0 && !before.mortality && before.multi>=0},
        {kind:'behavior', name:'C command response', pass:text.slice(prediction.queryEnd).some(t=>t.includes(prediction.message))},
    ];
    if (index===6) checks.push({kind:'producer', name:'different selected item is an apple',
        pass:before.inventory.some(o=>o.invlet==='b' && o.otyp===ONAMES.APPLE && !o.owornmask)});
    assert.deepEqual(out.slices.flat(), out.calls);
    const plain = outputs(await runSegment({...part, storage:new InMemoryStorage()}));
    const delayed = await deferred(part);
    assert.deepEqual(hashes(plain), digest, 'passive observer neutrality');
    assert.deepEqual(hashes(delayed), digest, 'deferred EOF neutrality');
    const result = {index, name:part.name, hashes:digest, producer:checks.filter(c=>c.kind==='producer').every(c=>c.pass),
        checks, before, states, observedPlainEqual:true, observedDeferredEqual:true};
    save(`case-${index}.json`, result);
    results.push(result);
    console.log(JSON.stringify({index,name:part.name,producer:result.producer,
        passed:checks.filter(c=>c.pass).length,total:checks.length,
        failed:checks.filter(c=>!c.pass).map(c=>c.name)}));
}
for (const [name, digest] of Object.entries(runtime)) assert.equal(sha(name), digest, name);
save('negative-hashes.json', results.filter(r=>input.negativeIndexes.includes(r.index))
    .map(r=>({index:r.index,name:r.name,hashes:r.hashes})));
const checks=results.flatMap(r=>r.checks);
save('summary.json', {cases:results.length,producers:results.filter(r=>r.producer).length,
    passed:checks.filter(c=>c.pass).length,total:checks.length,neutrality:results.length*2,
    nativeExecutions:0,runtimeEdits:0,negativeIndexes:input.negativeIndexes,
    failures:results.flatMap(r=>r.checks.filter(c=>!c.pass).map(c=>({index:r.index,...c})))});
if (checks.some(c=>!c.pass)) process.exitCode=1;
