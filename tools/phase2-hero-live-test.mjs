import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createEngineSession } from '../js/phase2_session.js';
import { game } from '../js/gstate.js';
import { getRngLog } from '../js/rng.js';
import { captureHeroScalars, captureHeroLinks, projectHeroScalars } from '../js/livesnap_hero.js';

const inputs = JSON.parse(readFileSync(new URL('./phase2/hero-cases.json', import.meta.url)));
const registry = JSON.parse(readFileSync(new URL('../phase2/state/nethack-5.0.0.json', import.meta.url)));
const reports = [];
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const typeKey = (kind, index) => registry.enums[kind].find(e => e.cIndex === index)?.key;

// Read the actual native ownership closures, without assigning IDs, changing
// entities or calling a gameplay helper. Full retained-level capture is not
// claimed by this current-level test.
function identities() {
    const objects = new Map(), monsters = new Map(), parts = new Map();
    const level = `level:${game.dungeons[game.u.uz.dnum].ledger_start + game.u.uz.dlevel}`;
    function object(obj, part) {
        const id = `object:${obj.o_id}`;
        if (objects.has(id)) { assert.equal(objects.get(id), obj); return; }
        objects.set(id, obj); parts.set(id, part);
        for (const child of obj.cobj || []) object(child, part);
    }
    function monster(mon, part) {
        const id = `monster:${mon.m_id}`;
        assert.ok(!monsters.has(id)); monsters.set(id, mon); parts.set(id, part);
        for (const child of mon.minvent || []) object(child, part);
    }
    for (const obj of game.invent) object(obj, 'global');
    for (const obj of game.level.objects) object(obj, level);
    for (const obj of game.level.buriedobjs || []) object(obj, level);
    for (const mon of game.level.monsters) monster(mon, level);
    for (const mon of game.migrating_mons || []) monster(mon, 'global');
    for (const mon of game.mydogs || []) monster(mon, 'global');
    return { objects, monsters, parts };
}
function noMissing(value, path = 'capture') {
    assert.notEqual(value, undefined, path);
    if (typeof value === 'number') assert.ok(Number.isFinite(value), path);
    if (value && typeof value === 'object')
        for (const [key, entry] of Object.entries(value)) noMissing(entry, `${path}.${key}`);
}
function capture(label, observation, report) {
    assert.equal(observation.phase, 'command', label);
    const before = structuredClone({ u: game.u, youmonst: game.youmonst, invent: game.invent,
        moves: game.moves, ubirthday: game.ubirthday, core: game.coreCtx, display: game.dispCtx, lua: game.luaCtx });
    const logLength = getRngLog().length;
    const screen = game.nhDisplay.terminal.serialize();
    const originalKeys = Object.keys(game.u);
    const out = captureHeroScalars(game, registry, game.dungeons, !!game.context.travel);
    const maps = identities();
    const links = captureHeroLinks(game, maps.objects, maps.monsters, maps.parts);
    noMissing(out); noMissing(links);
    assert.deepEqual(JSON.parse(JSON.stringify(out)), out, 'serialization must not hide absent fields');
    const h = out.hero;
    assert.equal(h.health.current, game.u.uhp); assert.equal(h.energy.current, game.u.uen);
    assert.equal(h.experience.currentLevel, game.u.ulevel);
    assert.equal(h.polymorph.currentSpecies, typeKey('monster', game.u.umonnum));
    assert.equal(h.polymorph.chameleonBaseSpecies, game.youmonst.cham === -1
        ? null : typeKey('monster', game.youmonst.cham));
    assert.equal(out.birthDatetime, new Date(game.ubirthday * 1000).toISOString().replace('.000Z', 'Z'));
    assert.deepEqual(links.inventory, game.invent.map(o => `object:${o.o_id}`));
    assert.equal(links.equipment.primaryWeapon?.$ref ?? null,
        game.u.uwep ? `#/entities/objects/object:${game.u.uwep.o_id}` : null);
    assert.equal(h.experience.levelHpGains.length, 30);
    assert.equal(h.experience.levelEnergyGains.length, 30);
    for (let i = 0; i < 30; i++) {
        assert.equal(h.experience.levelHpGains[i], game.u.uhpinc?.[i] ?? 0);
        assert.equal(h.experience.levelEnergyGains[i], game.u.ueninc?.[i] ?? 0);
    }
    // A live capture can be projected back without a startup. This creates
    // detached data only, never a fabricated running game.
    const staged = projectHeroScalars({ global: { hero: h, time: { birthDatetime: out.birthDatetime } } },
        registry, { dungeons: game.dungeons, mons: game.mons });
    assert.equal(staged.u.uhp, game.u.uhp);
    assert.equal(staged.youmonst.cham, game.youmonst.cham);
    assert.deepEqual(captureHeroScalars(staged, registry, game.dungeons, !!game.context.travel), out);
    assert.deepEqual({ u: game.u, youmonst: game.youmonst, invent: game.invent,
        moves: game.moves, ubirthday: game.ubirthday, core: game.coreCtx, display: game.dispCtx, lua: game.luaCtx }, before);
    assert.deepEqual(Object.keys(game.u), originalKeys, 'capture did not materialize lazy native fields');
    assert.equal(getRngLog().length, logLength); assert.equal(game.nhDisplay.terminal.serialize(), screen);
    const absent = ['urexp', 'ucamefrom', 'skill_record', 'uachieved', 'ulevelpeak', 'mh', 'mhmax',
        'mtimedone', 'macurr', 'mamax', 'usleep', 'ucleansed', 'ugrave_arise', 'weapon_slots', 'skills_advanced']
        .filter(key => !Object.hasOwn(game.u, key));
    report.boundaries.push({ label, turn: game.moves, absent,
        captured: out, links, screenSha256: createHash('sha256').update(screen).digest('hex'),
        scalarSha256: digest(out), neutral: true });
    return { ...out, links };
}

for (const recipe of inputs) test(`actual engine capture: ${recipe.name}`, async () => {
    const report = { name: recipe.name, boundaries: [], phases: [] };
    reports.push(report);
    const { session, observation: initial } = await createEngineSession(recipe.config);
    let observation = initial;
    try {
        const start = capture('initial', observation, report);
        const stages = {};
        const originalWeapon = game.u.uwep;
        for (const action of recipe.actions) {
            for (const key of action.keys) {
                observation = await session.step(key); report.phases.push(observation.phase);
                if (observation.phase === 'command') capture(action.label, observation, report);
                assert.notEqual(observation.phase, 'terminal', 'ordinary producer stays alive');
            }
            assert.equal(observation.phase, 'command', `${action.label} reached a command boundary`);
            stages[action.label] = capture(`after:${action.label}`, observation, report);
        }
        if (recipe.name === 'wizard-equipment') {
            assert.equal(start.hero.skills.advances, 0);
            assert.deepEqual(start.hero.achievements, []);
            assert.ok(start.hero.spells.length >= 2, 'real starting spellbook entries');
            assert.ok(stages.wait.hero.hunger.nutrition < start.hero.hunger.nutrition);
            assert.equal(stages['drop-primary'].links.equipment.primaryWeapon, null);
            assert.ok(!stages['drop-primary'].links.inventory.includes(`object:${originalWeapon.o_id}`));
            assert.ok(stages['pickup-primary'].links.inventory.includes(`object:${originalWeapon.o_id}`));
            assert.equal(game.u.uwep, originalWeapon, 'ordinary pickup/wield retains native object identity');
        } else if (recipe.name === 'tourist-initial-money') {
            assert.ok(Number(start.hero.moneyAtStart) > 0, 'real Tourist starting-gold producer');
            assert.equal(start.hero.moneyAtStart, String(game.u.umoney0));
            assert.deepEqual(stages.inventory.links, stages.wait.links, 'inventory display changes no ownership');
        } else {
            const h = stages['level-three'].hero;
            assert.equal(h.experience.currentLevel, 3); assert.equal(h.experience.highestLevelEver, 3);
            assert.ok(h.experience.levelHpGains[1] > 0 && h.experience.levelHpGains[2] > 0);
            assert.ok(h.achievements.some(a => a.achievement === 'attained rank 2'));
            assert.equal(stages.vampire.hero.polymorph.currentSpecies, 'vampire');
            assert.equal(stages.vampire.hero.polymorph.chameleonBaseSpecies, 'vampire');
            assert.equal(stages.vampire.hero.polymorph.savedHumanCurrentAttributes.strength,
                h.attributes.strength.current);
            assert.ok(stages.vampire.hero.polymorph.maximumHp > 0);
        }
    } finally { await session.close(); }
});

test('canonical shapeshifter owner is independent of the disk-save shadow', () => {
    // The real polymorph producer above establishes native owner values. This
    // separate data-only edge proves which owner capture reads when they differ.
    const record = reports.find(r => r.name === 'wizard-level-and-vampire').boundaries.at(-1).captured;
    const staged = projectHeroScalars({ global: { hero: record.hero,
        time: { birthDatetime: record.birthDatetime } } }, registry,
        { dungeons: game.dungeons, mons: game.mons });
    staged.u.mcham = -1;
    assert.equal(captureHeroScalars(staged, registry, game.dungeons, false)
        .hero.polymorph.chameleonBaseSpecies, 'vampire');
});

process.once('beforeExit', () => console.log(JSON.stringify({ games: reports.length,
    captures: reports.reduce((n, r) => n + r.boundaries.length, 0),
    keys: reports.reduce((n, r) => n + r.phases.length, 0) })));
