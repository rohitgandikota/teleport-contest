// Constructed owner controls, separate from the six ordinary C comparisons.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const root = new URL('../', import.meta.url);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const inputBytes = readFileSync(new URL('tools/phase2/tutorial-ludios-inputs.json', root));
assert.equal(sha(inputBytes), '2773ef87e6cba8d727b4a3d050550a955f8352affa8c52f4ebcf3bbc894279c6');
const input = JSON.parse(inputBytes);
const { createSession, importLivesnap } = await import(new URL('phase2-adapter.mjs', root));
const GS = await import(new URL('js/gstate.js', root));
const { bind_key, cmd_from_ecname } = await import(new URL('js/cmd.js', root));
const { lspo_exclusion } = await import(new URL('js/sp_lev.js', root));
const { is_exclusion_zone } = await import(new URL('js/mkmaze.js', root));
const { LR_TELE, LR_UPTELE, LR_DOWNTELE, LR_MONGEN } = await import(new URL('js/const.js', root));
const { getRngLog } = await import(new URL('js/rng.js', root));
const segment = input.segments[5];
const config = Object.fromEntries(Object.entries(segment).filter(([k]) => !['name', 'moves'].includes(k)));
const { session, observation } = await createSession(config);
const checks = [], rng = () => structuredClone([GS.game.coreCtx, GS.game.dispCtx, GS.game.luaCtx]);
const check = (name, fn) => { fn(); checks.push({ name, passed: true }); };
let wire, expectedZones, savedRng;
try {
    assert.equal(observation.phase, 'command');
    const before = rng(), log = structuredClone(getRngLog());
    check('default command binding', () => assert.equal(cmd_from_ecname('droptype'), 'D'));
    check('unknown command has empty name', () => assert.equal(cmd_from_ecname('not-a-command'), ''));
    bind_key(68, 'nothing');
    check('unbound command uses extended name', () => assert.equal(cmd_from_ecname('droptype'), '#droptype'));
    bind_key(24, 'droptype');
    check('control binding uses visctrl', () => assert.equal(cmd_from_ecname('droptype'), '^X'));
    bind_key(24, 'nothing'); bind_key(216, 'droptype');
    check('meta binding uses visctrl', () => assert.equal(cmd_from_ecname('droptype'), 'M-X'));
    bind_key(68, 'droptype');
    check('printable binding wins over meta', () => assert.equal(cmd_from_ecname('droptype'), 'D'));
    bind_key(68, 'nothing'); bind_key(216, 'nothing'); bind_key(53, 'droptype');
    check('digits ignored with number pad off', () => assert.equal(cmd_from_ecname('droptype'), '#droptype'));
    bind_key(53, 'nothing'); bind_key(32, 'droptype');
    check('space fallback is a literal space', () => assert.equal(cmd_from_ecname('droptype'), ' '));
    bind_key(32, 'nothing'); bind_key(68, 'droptype');
    const g = GS.game;
    g.xstart = 3; g.ystart = 1; g.exclusion_zones = [];
    lspo_exclusion({ region: [1, 1, 3, 3] });
    const first = g.exclusion_zones[0];
    lspo_exclusion({ type: 'teleport-up', region: [5, 5, 7, 7] });
    lspo_exclusion({ type: 'monster-generation', region: [9, 9, 11, 11] });
    expectedZones = [
        { zonetype: LR_MONGEN, lx: 12, ly: 10, hx: 14, hy: 12 },
        { zonetype: LR_UPTELE, lx: 8, ly: 6, hx: 10, hy: 8 },
        { zonetype: LR_TELE, lx: 4, ly: 2, hx: 6, hy: 4 },
    ];
    check('C list order and native offset coordinates', () => assert.deepEqual(g.exclusion_zones, expectedZones));
    check('earlier zone identity remains unchanged', () => assert.equal(g.exclusion_zones[2], first));
    check('monster rectangle includes all four corners', () => {
        for (const [x, y] of [[12, 10], [14, 10], [12, 12], [14, 12]])
            assert.equal(is_exclusion_zone(LR_MONGEN, x, y), true);
    });
    check('outside rectangle and wrong zone type stay allowed', () => {
        for (const [x, y] of [[11, 10], [15, 10], [12, 9], [12, 13], [4, 2]])
            assert.equal(is_exclusion_zone(LR_MONGEN, x, y), false);
        assert.equal(is_exclusion_zone(LR_TELE, 12, 10), false);
    });
    check('plain teleport covers both directions', () => {
        assert.equal(is_exclusion_zone(LR_UPTELE, 4, 2), true);
        assert.equal(is_exclusion_zone(LR_DOWNTELE, 4, 2), true);
    });
    check('up-only zone does not exclude down teleport', () => {
        assert.equal(is_exclusion_zone(LR_UPTELE, 8, 6), true);
        assert.equal(is_exclusion_zone(LR_DOWNTELE, 8, 6), false);
    });
    check('pure command and zone owners consume no RNG', () => {
        assert.deepEqual(rng(), before); assert.deepEqual(getRngLog(), log);
    });
    wire = await session.exportLivesnap(); savedRng = rng();
    const levels = Object.values(wire.game.parts).filter(part => Array.isArray(part.exclusions));
    check('native export preserves the ordered exclusion records', () => {
        assert.equal(levels.length, 1);
        assert.deepEqual(levels[0].exclusions.map(z => [z.type, z.rectangle]), [
            ['monster generation', { lowX: 12, lowY: 10, highX: 14, highY: 12 }],
            ['up teleport', { lowX: 8, lowY: 6, highX: 10, highY: 8 }],
            ['teleport', { lowX: 4, lowY: 2, highX: 6, highY: 4 }],
        ]);
        assert.deepEqual(rng(), before); assert.deepEqual(getRngLog(), log);
    });
} finally { await session.close(); }
const imported = await importLivesnap(wire, config);
try {
    const restored = await imported.session.exportLivesnap();
    const rngDocument = record => Object.values(record.game.parts).find(part => part.rng).rng;
    check('fresh native import preserves list order and serialized RNG states', () => {
        assert.deepEqual(rngDocument(restored), rngDocument(wire));
        assert.deepEqual(GS.game.exclusion_zones, expectedZones);
        assert.deepEqual(GS.game.coreCtx, savedRng[0]);
        assert.deepEqual(imported.observation.rng, []);
        assert.deepEqual(imported.observation.animationFrames, []);
    });
} finally { await imported.session.close(); }
const result = { kind: 'constructed native owner controls, not additional ordinary C cases',
    passed: checks.length, checks };
console.log(JSON.stringify(result));
