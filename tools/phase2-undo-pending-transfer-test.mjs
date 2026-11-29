import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';

// phase2/UNDO.md: independent forward observations and exact history checks.
// Run from any working directory. Output is JSON on stdout; no files are written.
const root = new URL('../', import.meta.url);
if (process.argv.length !== 2)
    throw new Error('This test accepts no arguments.');
const sha = value => createHash('sha256').update(value).digest('hex');
const hash = value => sha(JSON.stringify(value));
const inputBytes = readFileSync(new URL('tools/phase2/undo-pending-transfer-inputs.json', root));
const inputSHA256 = createHash('sha256').update(inputBytes).digest('hex');
assert.equal(inputSHA256, 'df3e0a3d96eb5ef46ca3396ba44770763238ebe3d9602a9fc85fc6a07c94729a', 'fixed input bytes');
const input = JSON.parse(inputBytes);
const runtimeFilesSHA256 = Object.fromEntries(["phase2-adapter.mjs", "js/phase2_session.js", "js/livesnap_session.js", "js/livesnap.js", "js/cmd.js", "js/insight.js", "js/allmain.js", "js/do.js", "js/extensions.js", "js/extension-host.js", "js/extension-travel.js"]
    .map(file => [file, createHash('sha256').update(readFileSync(new URL(file, root))).digest('hex')]));
const { createSession } = await import('../phase2-adapter.mjs');
const gstate = await import('../js/gstate.js');
const checks = [], runs = [];
function differences(actual, expected, path = '$', out = []) {
    if (Object.is(actual, expected) || out.length >= 8) return out;
    if (actual && expected && typeof actual === 'object' && typeof expected === 'object') {
        for (const key of new Set([...Object.keys(actual), ...Object.keys(expected)]))
            differences(actual[key], expected[key], path + '.' + key, out);
    } else out.push({ path, actual, expected });
    return out;
}
function check(name, actual, expected) {
    checks.push({name, pass: isDeepStrictEqual(actual, expected),
        ...(isDeepStrictEqual(actual, expected) ? {} : { differences: differences(actual, expected) })});
}
const native = () => structuredClone({level:gstate.game.u.uz, destination:gstate.game.u.utolev,
    type:gstate.game.u.utotype, transfer:gstate.game.context.extensionTransfer ?? null,
    pre:gstate.game.dfr_pre_msg ?? null, post:gstate.game.dfr_post_msg ?? null,
    scheduled:gstate.game.extensionHost.apis.get('undo-probe').state.get('scheduled')});
const compact = o => ({hash:hash(o),phase:o.phase,turn:o.turn,rng:o.rng.length,
    frames:o.animationFrames.length,top:o.screen.cells[0].map(c=>c.ch).join('').trimEnd()});
function restored(name, actual, expected) {
    check(name + ': screen', actual.screen, expected.screen);
    check(name + ': phase', actual.phase, expected.phase);
    check(name + ': turn', actual.turn, expected.turn);
    check(name + ': no RNG', actual.rng, []);
    check(name + ': no frames', actual.animationFrames, []);
}
async function execute(withHistory, forward) {
    const {session, observation} = await createSession(input.config);
    const row = {mode:withHistory?'undo-redo':'forward', observations:[compact(observation)]};
    runs.push(row);
    try {
        const pending = await session.step(input.prefix);
        row.observations.push(compact(pending)); row.pending = native();
        check(row.mode+': actual pending', !!row.pending.transfer && row.pending.type === 32, true);
        check(row.mode+': actual message', row.pending.post, input.message);
        check(row.mode+': still original level', row.pending.level.dlevel, 1);
        if (withHistory) {
            check('independent initial observation', observation, forward.initial);
            check('independent pending observation', pending, forward.pending);
            restored('undo to initial', await session.step('\x1a'), forward.initial);
            let redo;
            for (const key of input.redo) redo = await session.step(key);
            restored('redo to pending', redo, forward.pending);
            row.afterRedo = native();
            check('pending native fields restored', row.afterRedo, forward.pendingNative);
        }
        const continuation = [];
        for (const [index,key] of [...input.continuation].entries()) {
            const result = await session.step(key);
            continuation.push(result); row.observations.push(compact(result));
            if (withHistory) check('continuation observation '+index,result,forward.continuation[index]);
        }
        row.final = native();
        check(row.mode+': arrived on destination', row.final.level.dlevel, 2);
        return {initial:observation,pending,pendingNative:row.pending,continuation};
    } finally { await session.close(); }
}
try { const forward = await execute(false); await execute(true, forward); }
catch(error) { checks.push({name:'execution',pass:false,error:error.stack}); }
const report = {runtimeFilesSHA256,inputSHA256,
    checks:checks.length,passed:checks.filter(c=>c.pass).length,results:checks,runs};
console.log(JSON.stringify(report));
process.exitCode = report.checks === report.passed ? 0 : 1;
