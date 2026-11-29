// Constructed document authority controls, not ordinary gameplay/import proof.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { decodeLivesnap, encodeLivesnap, LivesnapError } from '../js/livesnap.js';

const read = name => fs.readFileSync(new URL('../phase2/' + name, import.meta.url), 'utf8');
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const contract = { schema: JSON.parse(read('state/livesnap.schema.json')),
    registry: JSON.parse(read('state/nethack-5.0.0.json')) };
const originals = {};
for (const [name, expected] of Object.entries({
    base: '9e7490c8866bdf6526203a6b96b52feda733122c1e7825c7f23d3a67e7d861ed',
    quendor: '814040df3d3af46c74b6d5438ff8b96e7f30029f7d0f77c4e8e031f7535b685f',
})) {
    const text = read('example/' + name + '.livesnap.json');
    assert.equal(hash(text), expected); originals[name] = JSON.parse(text);
}
const copy = structuredClone;
const flags = new Map(contract.registry.bitsets.objectWornMask.flags.map(f => [f.key, BigInt(f.value)]));
const mask = names => String(names.reduce((value, name) => value | flags.get(name), 0n));
const global = record => record.game.parts.global;
const hero = record => global(record).hero;
const ref = (id, part = '') => ({ $ref: `${part}#/entities/objects/${id}` });
const results = [], details = {};
function check(name, body) {
    try { body(); results.push({ name, pass: true }); }
    catch (error) { results.push({ name, pass: false, error: error.message }); }
}
function accepted(record) {
    const before = copy(record), state = decodeLivesnap(record, contract);
    assert.deepEqual(record, before, 'decode changed input');
    const text = encodeLivesnap(state, contract);
    assert.equal(encodeLivesnap(decodeLivesnap(text, contract), contract), text);
    return state;
}
function rejected(record, pattern = /worn|equipment|punishment|aggregate|slot/i) {
    const before = copy(record);
    assert.throws(() => decodeLivesnap(record, contract), error =>
        error instanceof LivesnapError && pattern.test(error.message));
    assert.deepEqual(record, before, 'failed decode changed input');
}
function bare(name = 'base') {
    const record = copy(originals[name]); hero(record).equipment = {};
    for (const object of Object.values(global(record).entities.objects)) object.wornMask = '0';
    return record;
}
function add(record, type, worn, placement = 'hero-inventory', part = 'global') {
    const kind = contract.registry.enums.object.find(row => row.key === type)?.stateKind;
    assert.ok(kind === 'enchantment' || kind === 'none', type);
    const object = copy(kind === 'enchantment'
        ? originals.base.game.parts.global.entities.objects['object:50']
        : originals.base.game.parts['level:1'].entities.objects['object:2']);
    const id = 'object:' + global(record).identity.nextEntity;
    global(record).identity.nextEntity = String(BigInt(global(record).identity.nextEntity) + 1n);
    Object.assign(object, { id, type, wornMask: worn, position: null, inventoryLetter: '',
        placement: typeof placement === 'string' ? { kind: placement } : placement });
    record.game.parts[part].entities.objects[id] = object;
    if (placement === 'hero-inventory') hero(record).inventory.push(id);
    if (object.placement.kind === 'floor') {
        object.position = [...hero(record).position];
        const order = record.game.parts[part].ordering; order.floorObjects.push(id);
        let pile = order.piles.find(p => p.at.every((n, i) => n === object.position[i]));
        if (!pile) { pile = { at: [...object.position], objects: [] }; order.piles.push(pile); }
        pile.objects.push(id);
    }
    return object;
}
const slotTypes = { primaryWeapon: 'spear', secondaryWeapon: 'dagger', quiver: 'spear',
    armor: 'leather armor', cloak: 'leather cloak', helmet: 'helmet', shield: 'small shield',
    gloves: 'leather gloves', boots: 'low boots', shirt: 'Hawaiian shirt', amulet: 'amulet of ESP',
    leftRing: 'ring of protection', rightRing: 'ring of protection', facewear: 'blindfold', skin: 'red dragon scales' };

for (const name of ['base', 'quendor']) check(`unaltered external ${name} capture round-trips`, () => {
    const state = accepted(originals[name]);
    details[name] = hash(encodeLivesnap(state, contract));
});
for (const [slot, names] of Object.entries(contract.registry.bitsets.heroEquipmentSlots)) {
    check(`${slot} requires every registry bit and preserves valid worn state`, () => {
        const record = bare(), object = add(record, slotTypes[slot], mask(names));
        hero(record).equipment[slot] = ref(object.id); accepted(record);
        for (const bit of names) {
            const bad = copy(record);
            global(bad).entities.objects[object.id].wornMask = String(BigInt(object.wornMask) & ~flags.get(bit));
            rejected(bad);
        }
    });
}
check('unreferenced and competing hero slot claims reject', () => {
    const orphan = copy(originals.base); delete hero(orphan).equipment.primaryWeapon; rejected(orphan);
    const competing = copy(originals.base); add(competing, 'spear', mask(['primary weapon'])); rejected(competing);
    const multiple = copy(originals.base), id = hero(multiple).equipment.primaryWeapon.$ref.split('/').at(-1);
    global(multiple).entities.objects[id].wornMask = mask(['primary weapon', 'quiver']);
    hero(multiple).equipment.quiver = ref(id); rejected(multiple);
});
check('embedded skin cannot impersonate ordinary armor or remain unreferenced', () => {
    const record = bare(), object = add(record, 'red dragon scales', mask(['body armor', 'embedded skin']));
    hero(record).equipment.armor = ref(object.id); rejected(record);
    delete hero(record).equipment.armor; rejected(record);
});
check('known artifact effect bits are independent of slots', () => {
    const record = copy(originals.base), id = hero(record).equipment.primaryWeapon.$ref.split('/').at(-1);
    global(record).entities.objects[id].wornMask = mask(['primary weapon', 'carried artifact effect', 'invoked artifact effect']);
    const extra = add(record, 'dagger', mask(['carried artifact effect']));
    const state = accepted(record); assert.equal(state.entities.byKind.get('objects').get(extra.id).record.wornMask, mask(['carried artifact effect']));
});
check('unknown high and negative object bits reject on every ownership path', () => {
    for (const value of [String(1n << 60n), '-1']) {
        for (const part of ['global', 'level:1']) {
            const record = copy(originals.base), object = Object.values(record.game.parts[part].entities.objects)[0];
            object.wornMask = value; rejected(record);
        }
    }
});
check('floor objects cannot claim hero equipment slots', () => {
    const record = copy(originals.base);
    record.game.parts['level:1'].entities.objects['object:11'].wornMask = mask(['primary weapon']);
    rejected(record);
});

function punishment(where = 'floor') {
    const record = bare(), part = where === 'floor' ? hero(record).level : 'global';
    for (const [slot, type] of [['ball', 'heavy iron ball'], ['chain', 'iron chain']]) {
        const placement = where === 'floor' ? { kind: 'floor', level: part }
            : where === 'carried' && slot === 'ball' ? 'hero-inventory' : 'free';
        const object = add(record, type, mask(contract.registry.bitsets.punishmentSlots[slot]), placement, part);
        hero(record).punishment[slot] = ref(object.id, part === 'global' ? '' : part);
    }
    // Piles are top-to-bottom; displayOrder is bottom-to-top (FIELDS948,1629).
    hero(record).punishment.displayOrder = where === 'floor' ? ['chain', 'ball'] : [];
    return record;
}
check('floor, temporarily free and carried-ball punishment references stay valid', () => {
    for (const where of ['floor', 'free', 'carried']) accepted(punishment(where));
    const record = punishment('carried'), ball = hero(record).punishment.ball;
    hero(record).equipment.primaryWeapon = copy(ball);
    global(record).entities.objects[ball.$ref.split('/').at(-1)].wornMask = mask(['punishment ball', 'primary weapon']);
    accepted(record);
});
check('punishment slots require their bits and unique objects', () => {
    for (const slot of ['ball', 'chain']) {
        const record = punishment('free'), id = hero(record).punishment[slot].$ref.split('/').at(-1);
        global(record).entities.objects[id].wornMask = '0'; rejected(record);
    }
    const record = punishment('free'); add(record, 'heavy iron ball', mask(['punishment ball']), 'free'); rejected(record);
});
check('carried chain and inactive-level punishment reject', () => {
    const record = punishment('free'), id = hero(record).punishment.chain.$ref.split('/').at(-1);
    global(record).entities.objects[id].placement = { kind: 'hero-inventory' }; hero(record).inventory.push(id); rejected(record);
    const inactive = bare('quendor'), object = add(inactive, 'heavy iron ball', mask(['punishment ball']), { kind: 'floor', level: 'level:1' }, 'level:1');
    hero(inactive).punishment.ball = ref(object.id, 'level:1'); rejected(inactive);
});

check('suspended tutorial equipment uses separate free inventory and exact worn bits', () => {
    const record = copy(originals.base), saved = copy(hero(record));
    global(record).tutorial = { suspension: { moves: '1', hero: saved } };
    hero(record).inventory = []; hero(record).equipment = {};
    for (const id of saved.inventory)
        global(record).entities.objects[id].placement = { kind: 'free' };
    accepted(record);
    const id = saved.equipment.primaryWeapon.$ref.split('/').at(-1);
    const missing = copy(record); global(missing).entities.objects[id].wornMask = '0'; rejected(missing);
    const shared = copy(record); hero(shared).inventory.push(id);
    global(shared).entities.objects[id].placement = { kind: 'hero-inventory' }; rejected(shared);
    const duplicate = copy(record); global(duplicate).tutorial.suspension.hero.inventory.push(id);
    rejected(duplicate, /duplicate inventory/);
});

function monsterGear(name = 'base', part = 'level:1') {
    const record = copy(originals[name]), mon = Object.values(record.game.parts[part].entities.monsters)[0];
    mon.species = 'human'; mon.inventory = [];
    const objects = [];
    for (const [type, bits] of [['spear', ['primary weapon']], ['helmet', ['helmet']], ['leather cloak', ['cloak']]]) {
        const object = add(record, type, mask(bits), { kind: 'monster-inventory', monster: { $ref: '#/entities/monsters/' + mon.id } }, part);
        mon.inventory.push(object.id); objects.push(object);
    }
    mon.wielded = ref(objects[0].id); mon.wornMask = mask(['helmet', 'cloak']);
    return { record, mon, objects, part };
}
check('monster union excludes weapon and pending reassessment, including inactive levels', () => {
    for (const name of ['base', 'quendor']) {
        const { record, mon } = monsterGear(name); mon.gearRecheckPending = true; accepted(record);
    }
});
check('monster aggregate mismatch, weapon inclusion, unknown and I_SPECIAL bits reject', () => {
    for (const value of ['0', mask(['helmet', 'cloak', 'primary weapon']), mask(['helmet', 'cloak', 'embedded skin']), String(1n << 60n), '-1']) {
        const { record, mon } = monsterGear(); mon.wornMask = value; rejected(record);
    }
});
check('wielded pointer and primary-weapon bit agree in both directions', () => {
    const missing = monsterGear(); missing.objects[0].wornMask = '0'; rejected(missing.record);
    const orphan = monsterGear(); orphan.mon.wielded = null; rejected(orphan.record);
    const foreign = monsterGear(); foreign.mon.wielded = copy(hero(foreign.record).equipment.primaryWeapon);
    foreign.mon.wielded.$ref = 'global' + foreign.mon.wielded.$ref; rejected(foreign.record, /inventory/);
});
check('competing monster armor and multiple slots on one carried object reject', () => {
    const competing = monsterGear(); competing.objects[2].wornMask = mask(['helmet']); competing.mon.wornMask = mask(['helmet']); rejected(competing.record);
    const multiple = monsterGear(); multiple.objects[0].wornMask = mask(['primary weapon', 'helmet']); rejected(multiple.record);
    const quiver = monsterGear(); quiver.objects[0].wornMask = mask(['primary weapon', 'quiver']); rejected(quiver.record);
});
check('document export revalidates current worn state without mutating staged owners', () => {
    const state = decodeLivesnap(originals.base, contract), id = state.global.hero.inventory[0];
    state.global.entities.objects[id].wornMask = '0';
    const before = copy({ global: state.global, levels: state.levels });
    assert.throws(() => encodeLivesnap(state, contract), LivesnapError);
    assert.deepEqual({ global: state.global, levels: state.levels }, before);
});

console.log(JSON.stringify({ passed: results.filter(row => row.pass).length, checks: results.length,
    sourceConstructed: true, gameplay: false, results, details }, null, 2));
if (results.some(row => !row.pass)) process.exitCode = 1;
