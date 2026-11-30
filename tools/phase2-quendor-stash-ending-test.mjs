// Supplied Quendor with real keyboard producers; specification-backed, not C extension evidence.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { createSession, importLivesnap } from '../phase2-adapter.mjs';
import { game } from '../js/gstate.js';
import { getRngLog } from '../js/rng.js';
import { OBJ_FLOOR, OBJ_MIGRATING, MIGR_RANDOM, In_endgame } from '../js/const.js';
import { ART_ORCRIST } from '../js/artilist_data.js';
import { ONAMES } from '../js/objects_data.js';

const source = new URL('../phase2/extensions/quendor/', import.meta.url);
const files = Object.fromEntries(fs.readdirSync(source, { recursive:true })
    .filter(name => name.endsWith('.mjs') || name === 'module.json')
    .map(name => [name, fs.readFileSync(new URL(name, source), 'utf8')]));
const originalBytes = fs.readFileSync(new URL('quendor-stash-inputs.json', import.meta.url));
const input = JSON.parse(originalBytes);
const endings = JSON.parse(fs.readFileSync(new URL('quendor-ending-inputs.json', import.meta.url)));
assert.equal(crypto.createHash('sha256').update(originalBytes).digest('hex'), endings.sourceInputSHA256);
const hash = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const text = observation => observation.screen.cells.map(row => row.map(c => c.ch).join('')).join('\n');
const flags = obj => [obj.known, obj.bknown, obj.dknown, obj.rknown, obj.cknown, obj.lknown];
const gold = list => list.reduce((n, obj) => n + (obj.otyp === ONAMES.GOLD_PIECE ? obj.quan : 0)
    + gold(obj.cobj || []), 0);
const itemState = obj => ({ oid:obj.o_id, type:obj.otyp, artifact:obj.oartifact, quantity:obj.quan,
    where:obj.where, flags:flags(obj), contents:(obj.cobj || []).map(itemState) });
const rows = [];

for (const mode of endings.cases) {
    const row = { name:mode.name, checks:[], prefixHashes:[], endingHashes:[], keys:'' };
    let session, observation, box;
    const check = (name, action) => {
        try { action(); row.checks.push({ name, pass:true }); }
        catch (error) { row.checks.push({ name, pass:false, error:error.message }); }
    };
    const screens = [];
    const step = async (key, ending = false) => {
        observation = await session.step(key); row.keys += key;
        (ending ? row.endingHashes : row.prefixHashes).push(hash(observation));
        if (ending) screens.push(text(observation));
    };
    try {
        ({ session, observation } = await createSession({ ...input.config,
            jsModules:[{ id:'quendor', entry:'index.mjs', files }] }));
        row.prefixHashes.push(hash(observation));
        for (const key of input.keys) await step(key);
        const state = () => game.extensionHost.apis.get('quendor').state;
        const oid = state().get('trophy_case'), address = { ...game.u.uz };
        box = game.level.objects.find(obj => obj.o_id === oid);
        check('unchanged36-key producer reaches and inspects the actual trophy case', () => {
            assert.equal(row.keys, input.keys.join(''));
            assert.equal(observation.phase, 'command');
            assert.equal(game.extensionHost.apis.get('quendor').hero().level, 'white-house');
            assert.deepEqual([game.u.ux, game.u.uy], [36, 13]);
            assert.ok(Number.isSafeInteger(oid) && oid > 0);
            assert.equal(box?.where, OBJ_FLOOR);
            assert.ok(box.cobj.some(obj => obj.oartifact === ART_ORCRIST));
        });
        if (!row.checks.at(-1).pass) throw Error('unqualified producer; no input adaptation');
        if (mode.endgame) {
            for (const key of [...input.continuation, ...input.endTravelKeys]) await step(key);
            box = game.migrating_objs.find(obj => obj.o_id === oid);
            check('real Amulet travel retains actual trophy case in migration', () => {
                assert.equal(observation.phase, 'command');
                assert.ok(game.u.uhave.amulet && In_endgame(game.u.uz));
                assert.ok(box);
                assert.deepEqual([box.where, box.owornmask, box.ox, box.oy,
                    box.omigr_from_dnum, box.omigr_from_dlevel],
                    [OBJ_MIGRATING, MIGR_RANDOM, address.dnum, address.dlevel, address.dnum, address.dlevel]);
                assert.ok(box.cobj.some(obj => obj.oartifact === ART_ORCRIST));
            });
            if (!row.checks.at(-1).pass) throw Error('unqualified endgame owner');
        }
        if (mode.importBeforeQuit) {
            const before = structuredClone(observation), random = [...getRngLog()];
            const record = await session.exportLivesnap();
            check('export before ending adds no RNG', () => assert.deepEqual(getRngLog(), random));
            await session.close(); session = null;
            ({ session, observation } = await importLivesnap(record));
            box = game.migrating_objs.find(obj => obj.o_id === oid);
            const expected = structuredClone(record);
            expected.game.manifest.generation = String(BigInt(expected.game.manifest.generation) + 1n);
            const restored = await session.exportLivesnap();
            check('fresh public import retains whole observation and canonical exported state', () => {
                assert.deepEqual(observation, { ...before, rng:[], animationFrames:[] });
                assert.deepEqual(getRngLog(), []);
                assert.equal(state().get('trophy_case'), oid);
                assert.deepEqual(restored, expected);
            });
            row.importObservationSHA256 = hash(observation);
        }
        const beforeRng = [...getRngLog()], beforeMoves = game.moves;
        const expectedMoney = gold(game.invent || []) + gold([box]);
        row.pre = { oid, address, box:itemState(box), moves:beforeMoves, rngSHA256:hash(beforeRng),
            rngCalls:beforeRng.length, expectedMoney };
        check('real remaining knowledge makes ending identification causal', () => {
            assert.ok([box, ...box.cobj].some(obj => !obj.known || !obj.bknown || !obj.dknown || !obj.rknown));
        });
        for (const key of endings.quit) await step(key, true);
        check('fixed quit answers core and possessions prompts', () => {
            assert.ok(screens.some(s => s.includes('Really quit')));
            assert.ok(screens.some(s => s.includes('Dump core?')));
            assert.ok(screens.some(s => s.includes('Do you want your possessions identified')));
        });
        let acknowledgements = 0;
        while (observation.phase !== 'terminal' && acknowledgements < endings.maxAcknowledgements) {
            await step(endings.acknowledgement, true); acknowledgements++;
        }
        check('terminal completion consumes all fixed keys', () => {
            assert.equal(observation.phase, 'terminal');
            const travel = mode.endgame ? [...input.continuation, ...input.endTravelKeys].join('') : '';
            assert.equal(row.keys, input.keys.join('') + travel + endings.quit
                + endings.acknowledgement.repeat(acknowledgements));
        });
        check('trophy case and Orcrist recursively identified', () => {
            for (const obj of [box, ...box.cobj]) assert.ok(obj.known && obj.bknown && obj.dknown && obj.rknown);
            assert.ok(box.cknown && box.lknown);
        });
        check('approved disclosure lists actual trophy case and Orcrist', () => {
            assert.ok(screens.some(s => s.includes('Contents of the trophy case')));
            assert.ok(screens.some(s => s.includes('Orcrist')));
        });
        check('native money unchanged for this zero-gold stash', () => assert.equal(game.done_money, expectedMoney));
        check('nonquantum ending has no RNG or turn effects', () => {
            assert.deepEqual(getRngLog(), beforeRng);
            assert.equal(game.moves, beforeMoves);
        });
        row.post = { phase:observation.phase, acknowledgements, box:itemState(box),
            money:game.done_money, score:game.u.urexp, moves:game.moves,
            rngSHA256:hash(getRngLog()), rngCalls:getRngLog().length,
            relevantRows:[...new Set(screens.flatMap(s => s.split('\n'))
                .filter(s => /Contents of|Orcrist|You quit|possessions identified/.test(s)))] };
    } catch (error) {
        row.checks.push({ name:'case exception', pass:false, error:error.stack });
    } finally { await session?.close(); }
    row.passed = row.checks.filter(c => c.pass).length; row.total = row.checks.length; rows.push(row);
}
console.log(JSON.stringify({ kind:'ordinary supplied Quendor endings, no C extension oracle', rows,
    passed:rows.reduce((n, r) => n + r.passed, 0), total:rows.reduce((n, r) => n + r.total, 0) }, null, 2));
if (rows.some(r => r.passed !== r.total)) process.exitCode = 1;
