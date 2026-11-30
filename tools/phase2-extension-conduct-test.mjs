// API.md:905-918. Real public imports and keyboard commands; no C reference
// claim for constructed saved conduct/achievement fields.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { importLivesnap } from '../phase2-adapter.mjs';
import { game } from '../js/gstate.js';

const read = name => JSON.parse(readFileSync(new URL('../' + name, import.meta.url)));
const records = Object.fromEntries(['base', 'quendor'].map(name =>
    [name, read(`phase2/example/${name}.livesnap.json`)]));
const moduleKey = 'ai.mazesofmenace.phase2.modules.v1';
const challenge = 'xyzzyless (no egg flight, no mirror return)';
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const text = o => o.screen.cells.map(row => row.map(cell => cell.ch).join('')).join('\n');
const contexts = () => structuredClone([game.coreCtx, game.dispCtx, game.luaCtx]);
const checks = [], cases = [];
let active;
function check(name, actual, expected) {
    const pass = isDeepStrictEqual(actual, expected);
    checks.push({ case: active.name, name, pass, ...(pass ? {} : { actual, expected }) });
}
const inputs = [
    { name: 'provided-quendor', source: 'quendor', past: true, persisted: true },
    { name: 'quendor-broken-true', source: 'quendor', state: true, past: true, persisted: true },
    ...[false, null, 0, 1, 'true'].map(state => ({ name: `quendor-state-${typeof state}-${state}`,
        source: 'quendor', state })),
    { name: 'quendor-not-entered', source: 'quendor', entered: false, past: true },
    ...[1, 2, 3, 4].map(count => ({ name: `quendor-violations-${count}`, source: 'quendor',
        count, past: count === 3 })),
    { name: 'native-base-provided', source: 'base' },
    { name: 'native-entered-clean', source: 'base', entered: true, past: true },
    { name: 'native-entered-three', source: 'base', entered: true, count: 3, past: true },
];
const unchangedCases = ['quendor-not-entered', 'native-base-provided',
    'native-entered-clean', 'native-entered-three'];

for (const input of inputs) {
    const record = structuredClone(records[input.source]);
    const hero = record.game.parts.global.hero;
    if (Object.hasOwn(input, 'entered')) {
        hero.achievements = (hero.achievements ?? []).filter(a => a.achievement !== 'entered Sokoban');
        if (input.entered) hero.achievements.push({ achievement: 'entered Sokoban' });
    }
    if (Object.hasOwn(input, 'count')) hero.conduct.sokobanCheats = input.count;
    if (Object.hasOwn(input, 'state'))
        record.game.parts.global.extensions[moduleKey].moduleState.quendor.xyzzy_used = input.state;
    active = { name: input.name, constructed: ['entered', 'count', 'state'].some(k => Object.hasOwn(input, k)),
        unchangedControl: unchangedCases.includes(input.name), keys: '', presentLines: [], pastLines: [] };
    cases.push(active);
    const original = digest(record), stream = createHash('sha256');
    let session, observation, observations = 0;
    const consume = o => { observation = o; observations++; stream.update(JSON.stringify(o)); return o; };
    async function type(keys) {
        const out = [];
        for (const key of keys) {
            active.keys += key; out.push(consume(await session.step(key)));
            if (observation.phase === 'terminal') break;
        }
        return out;
    }
    function lines(rows) {
        // NHW_MENU overlays the map. Compare complete disclosure sentences;
        // the whole, unmodified observations are still hashed above.
        return [...new Set(rows.flatMap(o => text(o).split('\n'))
            .filter(s => /rules|xyzzyless/.test(s) && s.includes('You '))
            .map(s => s.slice(s.indexOf('You ')).trimEnd()))];
    }
    function expected(past) {
        const entered = (hero.achievements ?? []).some(a => a.achievement === 'entered Sokoban');
        if (!entered) return [];
        const count = hero.conduct.sokobanCheats;
        const named = input.source === 'quendor', rules = named ? 'Quendor' : 'special Sokoban';
        const times = { 1: 'once', 2: 'twice', 3: 'thrice', 4: '4 times' }[count];
        const result = [count
            ? `You ${past ? 'violated' : 'have violated'} the ${rules} rules ${times}.`
            : `You ${past ? 'did not violate' : "haven't violated"} any ${named ? '' : 'of the '}${rules} rules.`];
        if (named && input.state !== true)
            result.push(`You ${past ? 'were' : 'have been'} ${challenge}.`);
        return result;
    }
    try {
        const started = await importLivesnap(record); session = started.session; consume(started.observation);
        assert.equal(observation.phase, 'command', 'imported command boundary');
        if (input.source === 'quendor') {
            const branch = game.extensionHost.registry.definitions.find(r => r.owner === 'quendor');
            check('real loaded rules metadata', branch.definition.rulesName, 'Quendor');
            check('real loaded challenge metadata', branch.definition.conducts,
                [{ state: 'xyzzy_used', text: challenge }]);
            check('imported module value', game.extensionHost.states.get('quendor').api.get('xyzzy_used'), input.state);
        }
        const rng = contexts(), turn = observation.turn;
        const present = await type('#conduct\r \x1b');
        active.presentLines = lines(present);
        check('present conduct lines', active.presentLines, expected(false));
        check('conduct returns to command', observation.phase, 'command');
        check('conduct has no turn cost', observation.turn, turn);
        check('conduct preserves all RNG contexts', contexts(), rng);
        check('conduct emits no RNG', present.flatMap(o => o.rng), []);
        if (input.persisted) {
            const saved = await session.exportLivesnap();
            check('module value persists', saved.game.parts.global.extensions[moduleKey]
                .moduleState.quendor.xyzzy_used, input.state);
        }
        if (input.past) {
            // End.c: disclose prompts are answered through the real input
            // owner. Request conduct, decline other categories, page normally.
            const ended = await type('#quit\ry');
            active.quitAnswers = [];
            for (let n = 0; n < 24 && observation.phase !== 'terminal'; n++) {
                const visible = text(observation);
                // end.c:129, wizard quit asks Dump core? first. Its default
                // q suppresses disclosure; n continues to the real prompts.
                const key = visible.includes('--More--') ? ' '
                    : visible.includes('Dump core?') ? 'n'
                    : visible.includes('Do you want')
                        ? (visible.includes('your conduct') ? 'y' : 'n') : ' ';
                active.quitAnswers.push({ key, top: visible.split('\n').slice(0, 2)
                    .map(s => s.trimEnd()) });
                ended.push(...await type(key));
            }
            active.pastLines = lines(ended);
            check('actual quit reaches terminal', observation.phase, 'terminal');
            check('past conduct lines', active.pastLines, expected(true));
        }
        check('input record remains unchanged', digest(record), original);
    } catch (error) {
        checks.push({ case: active.name, name: 'execution/qualification', pass: false, error: error.stack });
    } finally {
        active.observations = observations; active.traceSHA256 = stream.digest('hex');
        try { await session?.close(); }
        catch (error) { checks.push({ case: active.name, name: 'close', pass: false, error: error.stack }); }
    }
}
const report = { evidence: 'public imported keyboard observations; constructed cases are not native C fixtures',
    checks: checks.length, passed: checks.filter(c => c.pass).length, results: checks, cases };
console.log(JSON.stringify(report, (_, value) => typeof value === 'bigint' ? String(value) : value, 2));
if (report.passed !== report.checks) process.exitCode = 1;
