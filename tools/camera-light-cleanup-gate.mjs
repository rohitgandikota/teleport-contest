// C apply.c60-76 camera cleanup. All three cases run against the current repository.
// Default writes nothing; an optional compact report path must be new.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual as equal } from 'node:util';
import { branchAssertionErrors, recordingIntegrityErrors } from './gen-sessions/assertions.mjs';
import { decodeScreen as preflightDecode } from './gen-sessions/screen-decode.mjs';
import { decodeScreen, renderCell, diffCell } from '../frozen/screen-decode.mjs';

assert.ok(process.argv.length <= 3 && !process.argv[2]?.startsWith('--'),
    'usage: node tools/camera-light-cleanup-gate.mjs [new-report.json]');
const reportPath = process.argv[2];
assert.ok(!reportPath || !fs.existsSync(reportPath), 'report path must be new');
const shaBytes = value => createHash('sha256').update(value).digest('hex');
const serialized = value => JSON.stringify(value, null, 2) + '\n';
const evidence = new URL('gen-sessions/evidence/camera-light-cleanup/', import.meta.url);
const bytes = name => fs.readFileSync(new URL(name, evidence));
const read = name => JSON.parse(bytes(name));
assert.equal(shaBytes(bytes('pins.json')), '443457f47972868ebe82ad6b86dbcd58bfb3e95b6e6be2c547b82340a49c13ca');
const pins = read('pins.json');
for (const [name, digest] of Object.entries(pins)) assert.equal(shaBytes(bytes(name)), digest, name);
const supportPins = {
    "tools/half-damage-reader-observe.mjs": "201cdafe4409d5d58414c1d0ebc0449c32b29834cdf35c72c151a555d9031d07",
    "tools/gen-sessions/assertions.mjs": "aed2dfe01e18cb2e8b0d62e389ab9d8a9c02b0e3e98d4e427fcead4c228e3adc",
    "tools/gen-sessions/screen-decode.mjs": "0831fd4db121dab1d3c8f80efac29c68ce50f67fedbb49f2bd7c21371244dae0",
    "frozen/screen-decode.mjs": "cb4a0fbfed3dda28c14736e6ae9c8b9eb8c87d75916c50d6df80f40eb0368cbe"
};
for (const [name, digest] of Object.entries(supportPins))
    assert.equal(shaBytes(fs.readFileSync(new URL('../' + name, import.meta.url))), digest, name);

const recipeBytes = fs.readFileSync(new URL('gen-sessions/recipes/camera-light-cleanup.json', import.meta.url));
const recipeSHA256 = shaBytes(recipeBytes);
assert.equal(recipeSHA256, '6a07dee83a5439df0ad05346650502f151ffe28cd574b3b547241828b367bdb5');
const recipe = JSON.parse(recipeBytes), primary = recipe;
const input = read('input-lock.json'), predictions = read('predictions.json');
const windows = read('window-predicates.json'), lock = read('metadata-derivation.json');
const originalRecipe = read('original-recipe.json'), stripped = structuredClone(recipe);
assert.deepEqual(lock.onlyRootAdditions,
    ['version', 'source', 'coverage', 'branches', 'requireBranchAssertions', 'branchAssertions']);
for (const name of lock.onlyRootAdditions) {
    assert.equal(Object.hasOwn(originalRecipe, name), false);
    delete stripped[name];
}
assert.equal(serialized(stripped), bytes('original-recipe.json').toString());
assert.equal(lock.primaryRecipeSHA256, recipeSHA256);
assert.equal(lock.originalRecipeSHA256, pins['original-recipe.json']);
assert.equal(lock.originalInputLockSHA256, pins['input-lock.json']);
assert.equal(lock.windowPredicatesSHA256, pins['window-predicates.json']);
assert.equal(lock.negativeHashesSHA256, pins['original-negative-hashes.json']);
assert.deepEqual(input.fields, ['name', 'seed', 'datetime', 'nethackrc', 'moves']);
assert.deepEqual(input.negativeIndexes, [1, 2]);
assert.deepEqual(recipe.segments.map(s => input.fields.map(field => ({
    field, present: Object.hasOwn(s, field), ...(Object.hasOwn(s, field) ? { value: s[field] } : {})
}))), input.tuples);
assert.deepEqual(recipe.segments.map(s => Array.from(s.moves, c => c.charCodeAt(0))), input.keys);
assert.deepEqual(input.keys.map(k => k.length), [256, 256, 264]);
assert.deepEqual(lock.boundaryCounts, [257, 257, 265]);
assert.deepEqual(recipe.coverage, ['mode.debug']);
assert.equal(recipe.requireBranchAssertions, true);
assert.equal(recipe.branches.length, 3);
assert.deepEqual(recipe.branchAssertions.map(a => [a.branch, a.segment]), recipe.branches.map((b, i) => [b, i]));
assert.equal(windows.beforeOriginalC, true);
assert.equal(windows.nativeObserved, false);
assert.deepEqual(windows.statusRows, [22, 23]);
assert.deepEqual(branchAssertionErrors(primary), []);

const rawBytes = fs.readFileSync(new URL('gen-sessions/generated/camera-light-cleanup.session.json', import.meta.url));
const rawSHA256 = shaBytes(rawBytes);
assert.equal(rawSHA256, '9c8fe4948b743d1dcfbd159ce7cbd6a534e3e114c7000ddf2faa4936b4393d8d');
assert.equal(rawBytes.length, 761250);
const native = JSON.parse(rawBytes);
let nativeWindowReport;
{
const decodeScreen = preflightDecode;
// BEGIN ORIGINAL NATIVE PREFLIGHT
function inputIntegrity(raw) {
    assert.equal(raw.source, 'c');
    assert.equal(raw.version, 5);
    for (const [name, value] of Object.entries(primary))
        if (name !== 'segments') assert.deepEqual(raw[name], value, 'root ' + name);
    assert.equal(raw.segments?.length, 3);
    for (const [i, s] of raw.segments.entries()) {
        for (const field of input.fields) {
            assert.equal(Object.hasOwn(s, field), Object.hasOwn(primary.segments[i], field), `${i} presence ${field}`);
            assert.deepEqual(s[field], primary.segments[i][field], `${i} value ${field}`);
        }
        assert.equal(s.steps?.length, lock.boundaryCounts[i], `${i} boundaries`);
        for (const [k, step] of s.steps.entries())
            assert.equal(step.key, k === 0 ? null : s.moves[k - 1], `${i} key ${k}`);
    }
    assert.deepEqual(recordingIntegrityErrors(raw), []);
    assert.deepEqual(branchAssertionErrors(primary, raw), []);
}

function nativeWindows(raw) {
    return windows.cases.map(w => {
        const screens = raw.segments[w.segment].steps.map(s => decodeScreen(s.screen));
        let count = 0;
        const statusAt = k => {
            const text = windows.statusRows.map(y => screens[k][y]).join('\n');
            const xp = /\bXp:(\d+)\/(\d+)\b/.exec(text);
            const hp = /\bHP:(\d+)\((\d+)\)/.exec(text);
            assert.ok(xp && hp, `${w.name} step${k}: actual status required`);
            return { level: Number(xp[1]), xp: Number(xp[2]), hp: hp.slice(1).map(Number), blind: /\bBlind\b/.test(text) };
        };
        for (const sw of w.statusWindows) for (let k = sw.from; k <= sw.through; k++) {
            const s = statusAt(k);
            assert.equal(s.level, w.expectedLevel, `${w.name} step${k} level`);
            assert.ok(sw.xp.includes(s.xp), `${w.name} step${k} XP ${s.xp}`);
            assert.deepEqual(s.hp, w.expectedHP, `${w.name} step${k} HP`);
            assert.equal(s.blind, sw.blind, `${w.name} step${k} Blind`);
            count++;
        }
        for (const m of w.messageWindows) {
            const hits = [];
            for (let k = m.from; k <= m.through; k++)
                if (screens[k].slice(0, 22).join('\n').includes(m.includes)) hits.push(k);
            assert.ok(hits.length, `${w.name}: missing message in ${m.from}..${m.through}: ${m.includes}`);
            if (Object.hasOwn(m, 'pendingMoreXP')) {
                const pending = hits.filter(k => screens[k].slice(0, 22).join('\n').includes('--More--'));
                assert.ok(pending.length, `${w.name}: pending hit feedback required`);
                for (const k of pending) assert.equal(statusAt(k).xp, m.pendingMoreXP, 'photo credit follows flash feedback');
            }
        }
        for (const text of w.actionExcludes)
            assert.ok(!screens.slice(w.entry, w.end + 1).flat().join('\n').includes(text), `${w.name}: unexpected ${text}`);
        return { segment: w.segment, statusBoundaries: count, messageWindows: w.messageWindows.length,
            finalXP: statusAt(w.end).xp, privateLightStateObserved: false, cameraChargesObserved: false };
    });
}


// END ORIGINAL NATIVE PREFLIGHT
inputIntegrity(native); nativeWindowReport = nativeWindows(native);
}
assert.equal(nativeWindowReport.reduce((n, w) => n + w.statusBoundaries, 0), 249);
assert.equal(nativeWindowReport.reduce((n, w) => n + w.messageWindows, 0), 12);

const source = read('source-summary.json'), candidate = read('candidate-summary.json');
assert.deepEqual([source.passed, source.total, source.failures.length], [189, 214, 25]);
assert.ok(source.failures.every(f => f.index === 0 && f.kind === 'source'));
assert.deepEqual(source.producer, { passed: 112, total: 112 });
assert.deepEqual(source.neutrality, { passed: 6, total: 6 });
assert.deepEqual([candidate.passed, candidate.total, candidate.failures.length], [214, 214, 0]);
const exact = r => r.fullStyleExact && r.frozenScreenCursorExact && r.fullRngExact && r.animationExact;
const baselineNative = read('baseline-native.json'), candidateNative = read('candidate-native.json');
assert.deepEqual(baselineNative.results.map(exact), [true, true, true]);
assert.deepEqual(candidateNative.results, baselineNative.results);
const expectedCases = read('case-contracts.json'), originalNegatives = read('original-negative-hashes.json');
const originalCases = read('original-case-hashes.json');
for (const [i, c] of expectedCases.entries()) {
    assert.equal(c.index, i);
    assert.equal(c.originalCaseSHA256, originalCases[i].caseSHA256);
    assert.equal(c.originalStatesSHA256, originalCases[i].statesSHA256);
    assert.deepEqual(c.hashes, c.originalHashes);
    assert.deepEqual(c.originalHashes, originalCases[i].hashes);
    if (i > 0) {
        assert.equal(c.caseSHA256, c.originalCaseSHA256);
        assert.equal(c.statesSHA256, c.originalStatesSHA256);
    }
}
assert.deepEqual(expectedCases.slice(1).map(c => ({ index: c.index, name: c.name, hashes: c.hashes })), originalNegatives);
const recording = read('parent-recording.json'), parentPreflight = read('parent-preflight.json');
assert.equal(recording.exit, 0);
assert.equal(recording.cExecutedOnce, true);
assert.equal(recording.rawSha256, rawSHA256);
assert.equal(recording.primaryRecipeSHA256, recipeSHA256);
assert.equal(recording.logSHA256, pins['parent-recording.log']);
assert.deepEqual([recording.segments, recording.keys, recording.boundaries, recording.calls, recording.frames], [3, 776, 779, 7876, 18]);
assert.equal(parentPreflight.passed, true);
assert.equal(parentPreflight.rawSHA256, rawSHA256);
assert.deepEqual(parentPreflight.nativeWindows, nativeWindowReport);
for (const [name, origin] of Object.entries(read('evidence-origins.json'))) {
    assert.equal(pins[name], origin.sha256);
    assert.equal(bytes(name).length, origin.bytes);
}
const history = read('history-pins.json'), review = read('candidate-review.json');
assert.equal(history.noNativeOutputGain, true);
assert.equal(history.rawSHA256, rawSHA256);
assert.equal(review.noNativeOutputGain, true);
assert.deepEqual(review.nativeResultRowsChanged, []);
assert.deepEqual(review.completeOrdinaryControlsByteEqual, [1, 2]);
assert.equal(review.negativeHashesByteEqual, true);
const preservation = read('body-preservation.json'), originalProbe = bytes('ordinary-original.mjs').toString();
const originalBody = originalProbe.slice(originalProbe.indexOf(preservation.originalBodyStart), originalProbe.indexOf(preservation.originalBodyEnd));
assert.equal(shaBytes(originalBody), preservation.ordinaryBodySHA256);
assert.equal(preservation.originalProbeSHA256, pins['ordinary-original.mjs']);
const currentGate = fs.readFileSync(new URL(import.meta.url), 'utf8');
assert.equal(currentGate.split('// BEGIN ORIGINAL ORDINARY BODY\n')[1].split('\n// END ORIGINAL ORDINARY BODY')[0], originalBody);
assert.equal(shaBytes(currentGate.split('// BEGIN ORIGINAL NATIVE PREFLIGHT\n')[1].split('\n// END ORIGINAL NATIVE PREFLIGHT')[0]), preservation.nativePreflightSHA256);
assert.equal(shaBytes(currentGate.split('// BEGIN NATIVE COMPARATOR\nconst compareSegment = (() => {\n')[1]
    .split('\nreturn compareSegment;\n})();\n// END NATIVE COMPARATOR')[0]), preservation.nativeComparatorBodySHA256);
// Exact raw/data/history preflight ends here, before tested game imports.

// BEGIN NATIVE COMPARATOR
const compareSegment = (() => {
const calls=a=>(a||[]).map(s=>{
    const call=String(s).replace(/\s*@\s.*$/,'').replace(/^\d+\s+/,'').trim();
    assert.match(call,/^(?:rn2|rnd|rn1|rnl|rne|rnz|d)\(/,'every raw entry is a retained core RNG call');
    return call;
});
const hash=a=>createHash('sha256').update(JSON.stringify(a)).digest('hex');
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const styled=c=>({ch:renderCell(c),color:c.color,attr:c.attr});
function gridDiff(c,j) {
    const cg=decodeScreen(c),jg=decodeScreen(j);
    const out={frozenEqual:true,fullStyleEqual:true,totalCells:0,matchingStyleCells:0,
        blankStyleMismatches:0,nonblankStyleMismatches:0,glyphMismatches:0};
    for(let y=0;y<24;y++)for(let x=0;x<80;x++){
        const cv=styled(cg[y][x]),jv=styled(jg[y][x]);out.totalCells++;
        if(same(cv,jv))out.matchingStyleCells++;
        else {
            out.fullStyleEqual=false;
            const difference={x,y,c:cv,js:jv};
            out.firstFullStyleDifference??=difference;
            if(cv.ch!==jv.ch)out.glyphMismatches++;
            else if(cv.ch===' ')out.blankStyleMismatches++;
            else out.nonblankStyleMismatches++;
        }
        const frozen=diffCell(cg[y][x],jg[y][x]);
        if(frozen){out.frozenEqual=false;out.firstFrozenDifference??={x,y,kind:frozen,c:cv,js:jv};}
    }
    return out;
}
function firstArrayDiff(c,j) {
    for(let i=0;i<Math.max(c.length,j.length);i++)if(!same(c[i],j[i]))return {index:i,c:c[i]??null,js:j[i]??null};
    return null;
}
function compareSegment(segment, part, j) {
    const c={screens:part.steps.map(s=>s.screen),cursors:part.steps.map(s=>s.cursor),
        calls:part.steps.flatMap(s=>s.rng||[]),slices:part.steps.map(s=>s.rng||[]),
        frames:part.steps.map(s=>s.animation_frames||[])};
    const expectedCalls=calls(c.calls),actualCalls=calls(j.calls);
    const expectedSlices=c.slices.map(calls),actualSlices=j.slices.map(calls);
    const result={segment,name:part.name,boundaries:{expected:c.screens.length,actual:j.screens.length},
        frozenScreens:0,fullStyleScreens:0,matchingStyleCells:0,totalCells:0,blankStyleMismatches:0,
        nonblankStyleMismatches:0,glyphMismatches:0,screenDifferences:[],
        cursors:{expected:c.cursors.length,actual:j.cursors.length,matched:0,firstDifference:firstArrayDiff(c.cursors,j.cursors)},
        calls:{rawExpected:c.calls.length,rawActual:j.calls.length,discardedEntries:0,expected:expectedCalls.length,actual:actualCalls.length,firstDifference:firstArrayDiff(expectedCalls,actualCalls)},
        slices:{expected:expectedSlices.length,actual:actualSlices.length,matched:0,differences:[]},
        frames:{expected:c.frames.flat().length,actual:j.frames.flat().length,expectedSlices:c.frames.length,actualSlices:j.frames.length,countMismatches:[],fullStyleMatches:0,cursorMatches:0},
        rawHashes:{c:Object.fromEntries(Object.entries(c).map(([k,v])=>[k,hash(v)])),js:Object.fromEntries(Object.entries(j).map(([k,v])=>[k,hash(v)]))},
        normalizedHashes:{c:{calls:hash(expectedCalls),slices:hash(expectedSlices)},js:{calls:hash(actualCalls),slices:hash(actualSlices)}}};
    for(let step=0;step<c.screens.length;step++){
        if(j.screens[step]!==undefined){const d=gridDiff(c.screens[step],j.screens[step]);
            result.frozenScreens+=+d.frozenEqual;result.fullStyleScreens+=+d.fullStyleEqual;
            for(const k of ['matchingStyleCells','totalCells','blankStyleMismatches','nonblankStyleMismatches','glyphMismatches'])result[k]+=d[k];
            if(!d.fullStyleEqual)result.screenDifferences.push({step,...d});
        }
        result.cursors.matched+=+same(c.cursors[step],j.cursors[step]);
        if(same(expectedSlices[step],actualSlices[step]))result.slices.matched++;
        else result.slices.differences.push({step,expected:expectedSlices[step].length,actual:actualSlices[step]?.length??null,
            first:firstArrayDiff(expectedSlices[step],actualSlices[step]||[])});
        const cf=c.frames[step],jf=j.frames[step]||[];
        if(cf.length!==jf.length)result.frames.countMismatches.push({step,expected:cf.length,actual:jf.length});
        for(let frame=0;frame<cf.length;frame++)if(jf[frame]){
            const d=gridDiff(cf[frame].screen,jf[frame].screen);result.frames.fullStyleMatches+=+d.fullStyleEqual;
            result.frames.cursorMatches+=+same(cf[frame].cursor,jf[frame].cursor);
            if(!d.fullStyleEqual)(result.frames.styleDifferences??=[]).push({step,frame,...d});
        }
    }
    result.frozenScreenCursorExact=result.boundaries.expected===result.boundaries.actual&&result.frozenScreens===c.screens.length&&result.cursors.matched===c.cursors.length;
    result.fullRngExact=expectedCalls.length===actualCalls.length&&!result.calls.firstDifference
        &&expectedSlices.length===actualSlices.length&&result.slices.matched===expectedSlices.length;
    result.fullStyleExact=result.boundaries.expected===result.boundaries.actual&&result.fullStyleScreens===c.screens.length;
    result.animationExact=result.frames.expected===result.frames.actual&&!result.frames.countMismatches.length
        &&result.frames.expectedSlices===result.frames.actualSlices&&result.frames.fullStyleMatches===result.frames.expected&&result.frames.cursorMatches===result.frames.expected;
    return result;
}

return compareSegment;
})();
// END NATIVE COMPARATOR

const { runSegment } = await import('../js/jsmain.js');
const { InMemoryStorage } = await import('../js/storage.js');
const { ONAMES } = await import('../js/objects_data.js');
const { W_TOOL, LS_OBJECT, IN_SIGHT, COULD_SEE, TEMP_LIT, POOL } = await import('../js/const.js');
const { outputs, hashes, hash, deferred } = await import('./half-damage-reader-observe.mjs');
// BEGIN ORIGINAL ORDINARY BODY
const directions={h:[-1,0],y:[-1,-1],k:[0,-1],u:[1,-1],l:[1,0],n:[1,1],j:[0,1],b:[-1,1]};
const obj=o=>o?Object.fromEntries(['o_id','otyp','quan','where','invlet','owornmask','spe','blessed','cursed','lamplit','unpaid','oartifact']
    .map(k=>[k,o[k]??null])):null;

function snapshot(g,step) {
    const u=g.u,cells=[],tempLitCells=[];
    const cell=(x,y)=>{
        const loc=g.level.locations?.[x]?.[y];
        return loc?{x,y,typ:loc.typ,lit:loc.lit??null,waslit:loc.waslit??null,doormask:loc.doormask??null,
            viz:g.viz_array?.[y]?.[x]??0}:null;
    };
    for(const [direction,[dx,dy]] of Object.entries(directions)) for(let distance=1;distance<=5;distance++) {
        const c=cell(u.ux+dx*distance,u.uy+dy*distance);
        if(c) cells.push({direction,distance,...c});
    }
    for(let y=0;y<(g.viz_array?.length||0);y++) for(let x=1;x<g.viz_array[y].length;x++)
        if(g.viz_array[y][x]&TEMP_LIT) tempLitCells.push(cell(x,y));
    return {step,turn:g.moves,xy:[u.ux,u.uy],hp:u.uhp,hpmax:u.uhpmax,mortality:u.umortality??0,
        form:u.umonnum,baseForm:u.umonster,ulevel:u.ulevel,uexp:u.uexp,level:{...u.uz},
        nvRange:u.nv_range??null,xrayRange:u.xray_range??null,inventory:(g.invent||[]).map(obj),
        blindfold:obj(u.ublindf),intrinsic:{...u.intrinsic},extrinsic:{...u.uprops},blocked:{...u.blocked},
        flags:{swallowed:!!u.uswallow,buried:!!u.uburied,inWater:!!u.uinwater,underwater:!!u.underwater,
            mounted:!!u.usteed,trapped:u.utrap??0,multi:g.multi??0,gameover:!!(g.program_state?.gameover||g.program_state_gameover)},
        direction:[u.dx??0,u.dy??0,u.dz??0],bhitpos:g.bhitpos?{...g.bhitpos}:null,notonhead:g.notonhead??null,
        lightSourcesPresent:Object.hasOwn(g,'light_sources'),
        lights:(g.light_sources||[]).map(s=>({...s,cell:cell(s.x,s.y)})),cells,tempLitCells,
        visionFullRecalc:g.vision_full_recalc??null,message:g._toplines||'',toplin:g._toplin??null,winStop:g._win_stop??null,
        monsters:(g.level.monsters||[]).filter(m=>m.mhp>0).map(m=>({id:m.m_id,species:m.mnum,xy:[m.mx,m.my],
            hp:m.mhp,hpmax:m.mhpmax,level:m.m_lev,sleeping:!!m.msleeping,peaceful:!!m.mpeaceful,tame:!!m.mtame,
            invisible:!!m.minvis,hidden:!!m.mundetected,buried:!!m.mburied,appearance:m.m_ap_type??0,wormno:m.wormno??0,
            mtemplit:m.mtemplit??null,mcansee:m.mcansee??null,inventory:(m.minvent||[]).map(obj),
            occupancy:g.level.monAt?.get(`${m.mx},${m.my}`)?.m_id??null,cell:cell(m.mx,m.my),
            data:m.data?{ac:m.data.ac,mmove:m.data.mmove,mflags1:m.data.mflags1,mattk:structuredClone(m.data.mattk)}:null}))};
}

async function ordinary(part,observed) {
    const states=[],previous=Object.getOwnPropertyDescriptor(globalThis,'__step_snapshot');
    let output=null,error=null;
    try {
        if(observed) globalThis.__step_snapshot={step:'*',cb(g,step){if(g.u&&g.level)states.push(snapshot(g,step));}};
        output=structuredClone(outputs(await runSegment({...part,storage:new InMemoryStorage()})));
    } catch(e) {error={name:e.name,message:e.message,stack:e.stack};}
    finally {
        if(previous)Object.defineProperty(globalThis,'__step_snapshot',previous);
        else delete globalThis.__step_snapshot;
    }
    assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis,'__step_snapshot'),previous);
    return {states,output,error};
}
const camera=s=>s?.inventory.find(o=>o.otyp===ONAMES.EXPENSIVE_CAMERA);
const target=s=>s?.monsters.find(m=>m.species===56);
const flashes=s=>(s?.lights||[]).filter(ls=>ls.type===LS_OBJECT&&!ls.id);
const extraVisible=s=>(s?.cells||[]).filter(c=>c.distance>1&&!c.lit&&c.typ>=POOL&&(c.viz&IN_SIGHT));
function healthy(s) {
    if(!s)return false;
    const h=s.intrinsic,e=s.extrinsic,f=s.flags;
    return s.form===s.baseForm&&s.ulevel===1&&s.hp>0&&!s.mortality&&s.nvRange===1&&s.xrayRange===-1
        &&!h.HHallucination&&!e.HALLUC&&!h.HConfusion&&!e.CONFUSION&&!h.HStun&&!e.STUNNED
        &&!h.HDetect_monsters&&!e.DETECT_MONSTERS&&!h.HTelepat&&!e.TELEPAT
        &&!h.HBlinded&&!s.blocked.BLINDED&&!f.swallowed&&!f.buried&&!f.inWater&&!f.underwater
        &&!f.mounted&&!f.trapped&&f.multi>=0&&!f.gameover;
}
function equipment(s,p) {
    if(!s)return false;
    const c=camera(s),b=s.inventory.find(o=>o.otyp===ONAMES.BLINDFOLD);
    return s.inventory.length===2&&c?.invlet==='a'&&c.quan===1&&!c.cursed&&!c.lamplit&&!c.unpaid
        &&b?.invlet==='b'&&b.quan===1&&!b.cursed&&!b.lamplit&&!b.unpaid
        &&!!(b.owornmask&W_TOOL)===p.blind&&(s.blindfold?.o_id===b.o_id)===p.blind;
}
function targetOK(s,p) {
    const t=target(s),q=p.target;
    return !!t&&s.monsters.length===1&&t.level===q.actualLevel&&t.data?.ac===q.dataAC&&t.data?.mmove===q.mmove
        &&!!(t.data.mflags1&q.mindlessMask)&&!!(t.data.mflags1&q.eyelessMask)
        &&equal(t.data.mattk,[[0,3,0,6],[0,0,0,0],[0,0,0,0],[0,0,0,0],[0,0,0,0],[0,0,0,0]])
        &&t.sleeping&&t.peaceful&&!t.tame&&!t.invisible&&!t.hidden&&!t.buried&&!t.appearance&&!t.wormno
        &&!t.inventory.length&&t.occupancy===t.id&&Math.max(Math.abs(t.xy[0]-s.xy[0]),Math.abs(t.xy[1]-s.xy[1]))===1;
}

function analyze(index,observed,plain,delayed) {
    const p=predictions[index],part=recipe.segments[index],states=observed.states,map=new Map(states.map(s=>[s.step,s])),at=k=>map.get(k);
    const wishes=at(p.steps.wishesEnd),cleanup=at(p.steps.cleanupEnd),beforeDark=at(p.steps.beforeDark),
        dark=at(p.steps.darkEnd),entry=at(p.steps.entry),end=at(p.steps.end);
    const texts=(observed.output?.screens||[]).map(s=>decodeScreen(s).map(r=>r.map(renderCell).join('').trimEnd()).join('\n'));
    const checks=[],skipped=[];
    const check=(kind,name,pass,detail)=>checks.push({kind,name,pass:!!pass,...(detail===undefined?{}:{detail})});
    check('producer','all keys and ordered RNG slices',observed.output?.screens.length===part.moves.length+1
        &&equal(observed.output?.slices.flat(),observed.output?.calls));
    check('producer','no observed/plain/deferred error',!observed.error&&!plain.error&&!delayed.error,
        {observed:observed.error,plain:plain.error,deferred:delayed.error});
    check('producer','four actual wished objects and original inventory letters',wishes?.inventory.length===4
        &&camera(wishes)?.invlet==='a'&&camera(wishes)?.spe===20&&!camera(wishes)?.cursed
        &&wishes.inventory.some(o=>o.otyp===ONAMES.BLINDFOLD&&o.invlet==='b'&&!o.cursed)
        &&wishes.inventory.some(o=>o.otyp===ONAMES.SCR_LIGHT&&o.invlet==='c'&&o.cursed&&!o.blessed)
        &&wishes.inventory.some(o=>o.otyp===ONAMES.SCR_GENOCIDE&&o.invlet==='d'&&o.blessed&&!o.cursed));
    check('producer','actual genocide star removes starting monsters',cleanup?.monsters.length===0
        &&!cleanup.inventory.some(o=>o.otyp===ONAMES.SCR_GENOCIDE)
        &&texts.slice(0,p.steps.cleanupEnd+1).some(t=>/Eliminated \d+ monsters?\./.test(t)));
    check('producer','actual cursed light scroll consumed while sighted',beforeDark?.inventory.some(o=>o.otyp===ONAMES.SCR_LIGHT&&o.cursed)
        &&!dark?.inventory.some(o=>o.otyp===ONAMES.SCR_LIGHT)&&!beforeDark?.blindfold
        &&texts.slice(p.steps.beforeDark,p.steps.darkEnd+1).some(t=>t.includes('You are surrounded by darkness!')));
    check('producer','actual adjacent cells and target become unlit',beforeDark?.cells.some(c=>c.distance===1&&(c.viz&COULD_SEE)&&c.lit)
        &&dark?.cells.filter(c=>c.distance===1&&(c.viz&COULD_SEE)).every(c=>!c.lit)&&target(dark)?.cell?.lit===0);
    check('producer','no preexisting mobile or artifact light',entry?.lights.length===0&&entry.tempLitCells.length===0
        &&entry.inventory.every(o=>!o.lamplit&&!o.oartifact));
    check('producer','actual camera and blindfold branch at entry',equipment(entry,p)&&camera(entry)?.spe===20);
    check('producer','healthy human ordinary vision and stable adjacent blue jelly',healthy(entry)&&targetOK(entry,p),entry?.monsters);
    const actionWindow=states.filter(s=>s.step>=p.steps.entry);
    check('producer','qualified target and hero remain stationary without interference',actionWindow.length>0&&actionWindow.every(s=>
        healthy(s)&&equipment(s,p)&&targetOK(s,p)&&equal(s.xy,entry.xy)&&equal(s.level,entry.level)
        &&s.hp===entry.hp&&s.hpmax===entry.hpmax&&target(s).id===target(entry).id
        &&equal(target(s).xy,target(entry).xy)&&target(s).hp===target(entry).hp));
    const phases=p.phases.map(q=>{
        const a=at(q.before),b=at(q.after),[dx,dy]=directions[q.direction]||[0,0];
        const phaseStates=states.filter(s=>s.step>q.before&&s.step<=q.after);
        const hit=!!a&&equal([target(a)?.xy[0]-a.xy[0],target(a)?.xy[1]-a.xy[1]],[dx,dy]);
        check('producer',`phase${q.index} camera charge and actual turn`,!!a&&!!b&&camera(a)?.spe===q.expectedCameraSpe+1
            &&camera(b)?.spe===q.expectedCameraSpe&&b.turn>a.turn&&equal(a.xy,b.xy));
        check('producer',`phase${q.index} actual branch direction`,!!b&&(p.vertical
            ?equal(b.direction,[0,0,q.direction==='>'?1:-1]):equal(b.direction,[dx,dy,0])));
        if(p.vertical)check('producer',`phase${q.index} vertical path leaves ray endpoint unchanged`,equal(a?.bhitpos,b?.bhitpos));
        else {
            check('producer',`phase${q.index} unlit first traversed cell`,a?.cells.some(c=>c.direction===q.direction&&c.distance===1&&!c.lit));
            if(hit)check('producer',`phase${q.index} ray endpoint reaches actual target head`,b?.bhitpos?.x===target(a)?.xy[0]
                &&b?.bhitpos?.y===target(a)?.xy[1]&&!b?.notonhead);
        }
        return {...q,aimsAtTarget:hit,turns:[a?.turn??null,b?.turn??null],charges:[camera(a)?.spe??null,camera(b)?.spe??null],
            completedNullLights:flashes(b).length,completedMtemplit:b?.monsters.filter(m=>m.mtemplit).length??null,
            completedTempLit:b?.tempLitCells.length??null,completedExtraVisible:extraVisible(b),
            nullLightSnapshots:phaseStates.filter(s=>flashes(s).length).map(s=>({step:s.step,count:flashes(s).length})),
            pendingIlluminationSnapshots:phaseStates.filter(s=>texts[s.step]?.includes('--More--')&&texts[s.step]?.includes('is illuminated.')
                &&flashes(s).length&&target(s)?.mtemplit).map(s=>s.step)};
    });
    check('producer','one fixed horizontal direction hits the target or all vertical',p.vertical||phases.filter(q=>q.aimsAtTarget).length===1);
    if(index===0) {
        check('producer','actual null-ID zero-range object lights on unlit cells',actionWindow.some(s=>flashes(s).length)
            &&actionWindow.every(s=>flashes(s).every(ls=>ls.range===0&&ls.id===null&&!ls.cell?.lit)));
        check('producer','actual target mtemplit during the illuminated ray',actionWindow.some(s=>target(s)?.mtemplit===1));
    }
    check('producer','all eight applications reach final charge12',camera(end)?.spe===12);
    const qualified=checks.every(c=>c.pass),expected=p.CSourcePrediction;
    for(const q of phases) {
        const assertions=[['C completed ray has zero null-ID lights',q.completedNullLights,expected.completedPhaseNullObjectLights],
            ['C completed action clears mtemplit',q.completedMtemplit,expected.completedPhaseMtemplit],
            ['C completed action has no temporary lighting',q.completedTempLit,expected.completedPhaseTempLit],
            ['C unlit cells outside night vision are unseen',q.completedExtraVisible.length,expected.completedPhaseUnlitVisibleBeyondNightRange]];
        for(const [name,actual,want] of assertions) {
            if(qualified)check('source',`phase${q.index} ${name}`,equal(actual,want),{actual,expected:want});
            else skipped.push({name:`phase${q.index} ${name}`,actual,expected:want,reason:'Locked producer did not qualify.'});
        }
    }
    check('neutrality','observed equals plain all five streams',!!observed.output&&equal(observed.output,plain.output));
    check('neutrality','plain equals deferred EOF all five streams',!!plain.output&&equal(plain.output,delayed.output));
    const stateRuns=[];
    for(const s of states) {
        const {step,...value}=s,last=stateRuns.at(-1);
        if(last&&step===last.last+1&&equal(last.value,value))last.last=step;
        else stateRuns.push({first:step,last:step,value});
    }
    return {index,name:part.name,negative:p.negative,producerQualified:qualified,checks,skipped,phases,
        stateRuns,statesSHA256:hash(states),observedStates:states.length,
        hashes:observed.output?hashes(observed.output):null,plainHashes:plain.output?hashes(plain.output):null,
        deferredHashes:delayed.output?hashes(delayed.output):null,
        boundaries:observed.output?.screens.length??0,calls:observed.output?.calls.length??0,
        frames:observed.output?.frames.reduce((n,a)=>n+a.length,0)??0,
        feedback:[...new Set(texts.slice(p.steps.entry).map(t=>t.split('\n').slice(0,2).join('\n')))],
        firstUnmetProducer:checks.find(c=>c.kind==='producer'&&!c.pass)??null,
        entry:entry??null,end:end??null,sourceVisibleDefect:'Not established without original C comparison.',
        animationStateHookAvailable:false,cleanupFlushCondition:'Separate unchanged diagnostic, not evaluated as a causal fix.',nativeExecutions:0};
}


// END ORIGINAL ORDINARY BODY

const rows = [], nativeRows = [], caseReports = [];
for (const [index, part] of recipe.segments.entries()) {
    const observed = await ordinary(part, true), plain = await ordinary(part, false);
    let delayed;
    try { delayed = { output: await deferred(part), error: null }; }
    catch (e) { delayed = { output: null, error: { name: e.name, message: e.message, stack: e.stack } }; }
    const row = analyze(index, observed, plain, delayed);
    rows.push(row);
    assert.ok(row.producerQualified);
    assert.equal(row.skipped.length, 0);
    assert.ok(row.checks.every(c => c.pass), JSON.stringify({ index, failures: row.checks.filter(c => !c.pass) }));
    const expected = expectedCases[index], caseSHA256 = shaBytes(serialized(row));
    assert.equal(caseSHA256, expected.caseSHA256, `case${index}: complete fresh ordinary row`);
    assert.equal(row.statesSHA256, expected.statesSHA256, `case${index}: complete passive state history`);
    assert.deepEqual(row.hashes, expected.hashes);
    assert.equal(row.observedStates, expected.observedStates);
    const nativeRow = compareSegment(index, native.segments[index], plain.output);
    assert.ok(exact(nativeRow), `case${index}: full native comparison`);
    assert.deepEqual(nativeRow, candidateNative.results[index], `case${index}: whole native row`);
    assert.deepEqual(nativeRow.rawHashes.js, row.hashes);
    nativeRows.push(nativeRow);
    caseReports.push({ index, name: row.name, caseSHA256, statesSHA256: row.statesSHA256,
        observedStates: row.observedStates, hashes: row.hashes,
        nativeRowSHA256: shaBytes(serialized(nativeRow)), nativeExact: exact(nativeRow) });
}
const all = rows.flatMap(r => r.checks.map(c => ({ index: r.index, ...c })));
const count = kind => ({ passed: all.filter(c => c.kind === kind && c.pass).length, total: all.filter(c => c.kind === kind).length });
assert.equal(all.length, 214);
assert.ok(all.every(c => c.pass));
assert.deepEqual(count('neutrality'), { passed: 6, total: 6 });
assert.deepEqual(rows.slice(1).map(r => ({ index: r.index, name: r.name, hashes: r.hashes })), originalNegatives);
assert.deepEqual([nativeRows.reduce((n, r) => n + r.boundaries.expected, 0),
    nativeRows.reduce((n, r) => n + r.calls.expected, 0), nativeRows.reduce((n, r) => n + r.frames.expected, 0)], [779, 7876, 18]);
const report = { passed: true, cases: 3, qualifiedCases: 3, sourceChecks: { passed: 214, total: 214 },
    producer: count('producer'), sourceAssertions: count('source'), neutrality: count('neutrality'),
    nativeExact: nativeRows.map(exact), native: { boundaries: 779, calls: 7876, frames: 18, allStylesCursorsSlicesAndFrameCursors: true },
    preflight: { beforeGameImports: true, rawSHA256, recipeSHA256, fields: input.fields, totalKeys: 776,
        primaryBranches: 3, statusWindows: nativeWindowReport },
    history: { sourceChecks: '189/214', retainedSourceFailures: 25, baselineNative: '3/3', candidateNative: '3/3', noNativeOutputGain: true },
    wholeOriginalOrdinaryControls: [1, 2], originalNegativeHashesUnchanged: 10, allThreeNativeRowsUnchanged: true,
    casesWithFreshWholeRowEquality: caseReports, gameplayBatches: 1, observedPasses: 3, plainPasses: 3,
    deferredPasses: 3, separateNativeReplays: 0, nativeExecutions: 0 };
if (reportPath) fs.writeFileSync(reportPath, serialized(report), { flag: 'wx' });
console.log(JSON.stringify(report));
