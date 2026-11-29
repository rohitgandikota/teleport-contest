import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createSession } from '../phase2-adapter.mjs';
import { game } from '../js/gstate.js';
import { getRngLog } from '../js/rng.js';
import { create_des_coder, spo_push_room, spo_endroom, lspo_altar } from '../js/sp_lev.js';
import { fill_temple_of_the_gods } from '../js/themerms.js';
import { gamestate_encode, gamestate_decode } from '../js/save.js';
import { ALTAR } from '../js/const.js';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const example = read('../phase2/example/session.json');
const dungeon = read('../phase2/example/base.livesnap.json').game.parts.global.dungeon;
const names = { law: 'lawful', neutral: 'neutral', chaos: 'chaotic' };
async function base(action) {
    const { session } = await createSession(example.segments[0].config);
    try {
        for (const key of example.segments[0].keys) await session.step(key);
        return await action(session);
    } finally { await session.close(); }
}

test('ordinary base play retains the official per-dungeon theme alignment order', async () => {
    await base(() => {
        const align = game.luathemes?.[game.u.uz.dnum];
        assert.ok(align, 'the loaded theme context must retain its alignment table');
        assert.deepEqual(align.map(a => names[a]),
            dungeon.dungeons['The Dungeons of Doom'].themedRoomsAlignmentOrder);
        assert.notEqual(align, game.splev_align, 'core and theme scripts own distinct tables');
    });
});

test('the native temple reads the current dungeon theme, independently of core and level scripts', async () => {
    async function build(dnum, reference) {
        return base(() => {
            game.luathemes = { 0: ['neutral', 'chaos', 'law'], 1: ['chaos', 'law', 'neutral'] };
            game.splev_align = ['law', 'neutral', 'chaos'];
            game.nhlib_align = ['law', 'chaos', 'neutral'];
            game.u.uz.dnum = dnum;
            game.coder = null;
            create_des_coder();
            const room = game.level.rooms[0];
            spo_push_room(room);
            const start = getRngLog().length;
            if (reference) {
                // dat/themerms.lua:215-217: three native des.altar calls,
                // using the retained script's align[1], align[2], align[3].
                for (const align of game.luathemes[dnum]) lspo_altar({ align });
            } else fill_temple_of_the_gods(room);
            spo_endroom();
            const altars = [];
            for (let x = 1; x < 80; x++) for (let y = 0; y < 21; y++) {
                const cell = game.level.at(x, y);
                if (cell.typ === ALTAR) altars.push([x, y, cell.altarmask]);
            }
            assert.ok(altars.length);
            return { altars, rng: getRngLog().slice(start),
                contexts: structuredClone([game.coreCtx, game.dispCtx, game.luaCtx]) };
        });
    }
    for (const dnum of [0, 1]) assert.deepEqual(await build(dnum, false), await build(dnum, true));
});

test('traditional saves omit theme interpreter state while preserving the live table', async () => {
    await base(() => {
        const align = game.luathemes?.[game.u.uz.dnum];
        assert.ok(align);
        const saved = gamestate_decode(gamestate_encode({ luathemes: game.luathemes,
            _luathemes_loaded: { 0: true }, dungeons: game.dungeons }));
        assert.equal(saved.luathemes, undefined);
        assert.equal(saved._luathemes_loaded, undefined);
        assert.deepEqual(saved.dungeons, game.dungeons);
        assert.equal(game.luathemes[game.u.uz.dnum], align);
    });
});
