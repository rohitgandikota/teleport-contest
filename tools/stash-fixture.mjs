import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setup, clearMessages } from './half-damage-intrinsic-setup.mjs';
import { game } from '../js/gstate.js';
import { prepareModules, parseMods } from '../js/extensions.js';
import { installGameExtensions } from '../js/extension-host.js';
import { init_objects } from '../js/o_init.js';
import { reset_mons } from '../js/role.js';
import { reset_mvitals } from '../js/makemon.js';
import { init_dungeons, find_level } from '../js/dungeon.js';
import { mksobj, add_to_container, place_object } from '../js/mkobj.js';
import { getRngLog } from '../js/rng.js';

const source = new URL('../phase2/extensions/quendor/', import.meta.url);
export const files = Object.fromEntries(fs.readdirSync(source, { recursive:true })
    .filter(name => name.endsWith('.mjs') || name === 'module.json')
    .map(name => [name, fs.readFileSync(new URL(name, source), 'utf8')]));
export const module = { id:'quendor', entry:'index.mjs', files };
export const rng = () => structuredClone([game.coreCtx, game.dispCtx, game.luaCtx, getRngLog()]);
export async function fixture() {
    const run = await setup('Wizard', 'OPTIONS=!bones,disclose:none\n');
    game.extensionChoices = prepareModules([module]);
    assert.deepEqual(parseMods(game.extensionChoices, 'quendor'), []);
    const host = await installGameExtensions();
    init_objects(); reset_mons(); reset_mvitals(); init_dungeons();
    const address = { ...find_level('white-house').dlevel };
    game.u.uz = { ...address };
    const type = host.types.objects.find(t => t.id === 'quendor:trophy_case').index;
    const box = mksobj(type, false, false);
    await place_object(box, 31, 10);
    const state = host.apis.get('quendor').state;
    state.set('trophy_case', box.o_id);
    clearMessages();
    return { box, state, address, run, host };
}
export async function content(box, type, quantity=1) {
    const obj = mksobj(type, false, false); obj.quan = quantity;
    return await add_to_container(box, obj);
}
