import assert from 'node:assert/strict';
// display.c:2635 resolves the selected glyph at its destination. The old
// underlay-color assertions are preserved in the source audit as history.
const root = new URL('../', import.meta.url);
const variant = 'installed';
const load = n => import(new URL(`js/${n}.js`, root));
await load('jsmain');
const { setup } = await import(new URL('tools/half-damage-intrinsic-setup.mjs', root));
const state = await load('gstate');
const { prepareModules } = await load('extensions');
const { installGameExtensions } = await load('extension-host');
const { reset_mons } = await load('role');
const { glyphmap, reset_glyphmap, show_glyph_cell, flush_screen, gbuf_at,
    cmap_to_glyph, map_background } = await load('display');
const { make_hallucinated } = await load('potion');
const { cmap_names: CM } = await load('drawing_data');
const { showsym, gs_symset, gc_currentgraphics, ROGUESET, H_IBM } = await load('symbols');
const { NUMMONS } = await load('monst_data');
const { gm_levelchange, NH_BASIC_COLOR, ROOM } = await load('const');
const { set_levltyp } = await load('mkmaze');
const { getRngLog } = await load('rng');
const moduleFiles = {
    'module.json': JSON.stringify({ id: 'glass', version: 1, name: 'Glass',
        description: 'Native reflection color controls', defaultEnabled: true, entry: 'index.mjs' }),
    'index.mjs': `export const content={namespace:'glass',objects:[],monsters:[
        {id:'glass:spider',like:'cave spider',color:'orange'}]};
        export function install(api){}`,
};
await setup('Wizard', 'OPTIONS=!bones\n');
const g = state.game;
g.extensionChoices = prepareModules([{ id: 'glass', entry: 'index.mjs', files: moduleFiles }]);
const host = await installGameExtensions(), api = host.apis.get('glass');
reset_mons(); reset_glyphmap(gm_levelchange);
const spider = await api.des.monster({ id: 'cave spider', x: 29, y: 9, female: true });
const red = await api.des.monster({ id: 'red dragon', x: 30, y: 9 });
const custom = await api.des.monster({ id: 'glass:spider', x: 28, y: 9 });
const human = await api.des.monster({ id: 'human', x: 29, y: 11 });
const object = await api.createObject({ id: 'apple' }, 30, 11);
assert.ok(spider && red && custom && human && object);
assert.equal(g.level.monAt.get('28,9').mnum, NUMMONS);
const x = 34, y = 10, loc = g.level.at(x, y);
const cell = () => gbuf_at(x, y);
const nativeSnapshot = () => structuredClone({ core: g.coreCtx, display: g.dispCtx,
    lua: g.luaCtx, rngLog: getRngLog(), memory: loc.remembered_glyph,
    turn: g.moves, monsters: g.level.monsters.map(m => [m.m_id, m.mx, m.my, m.mhp]),
    objects: g.level.objects.map(o => [o.o_id, o.otyp, o.dknown, o.known]) });
const background = (cmap = CM.S_darkroom, color = 0) => {
    const sym = showsym(cmap);
    show_glyph_cell(x, y, sym.ch, color, !!sym.dec, 0, { kind: 'cmap', cmap });
};
const results = [];
async function check(name, fn, negative = false) {
    host.reflections.clear(); g.flags.color = true; g.flags.showrace = false;
    g.level.mapDescriptions = [];
    set_levltyp(x, y, ROOM); loc.seenv = 255; loc.lit = loc.waslit = 1;
    map_background(x, y, 0); reset_glyphmap(gm_levelchange); background();
    try { const value = await fn(); results.push({ name, negative, pass: true, ...value }); }
    catch (e) { results.push({ name, negative, pass: false, error: e.stack }); }
}
async function reflection(sx, sy, expectedColor, tx = x, ty = y) {
    const before = nativeSnapshot();
    assert.equal(await api.map.reflect(sx, sy, tx, ty), true);
    assert.deepEqual(nativeSnapshot(), before);
    const c = gbuf_at(tx, ty);
    assert.equal(c.disp_color, expectedColor);
    return { glyph: c.disp_glyphnum, color: c.disp_color, customcolor: c.disp_customcolor };
}
await check('gray female spider replaces dark-room black with native gray', () => reflection(29, 9, 7));
await check('red dragon uses species color over dark-room memory', () => reflection(30, 9, 1));
await check('real floor apple uses object color without identification', () => reflection(30, 11, 1));
await check('literal terrain landmark color cannot stain a reflected monster', async () => {
    g.level.mapDescriptions = [{ position: [x, y], text: 'a landmark', glyph: '^', color: 'red' }];
    background(); assert.equal(cell().disp_color, 1);
    return reflection(29, 9, 7);
});
await check('background glyph custom color cannot stain a reflected monster', async () => {
    const gm = glyphmap()[cmap_to_glyph(CM.S_darkroom)], old = gm.customcolor;
    try {
        gm.customcolor = NH_BASIC_COLOR | 1; background();
        const result = await reflection(29, 9, 7);
        assert.equal(cell().disp_customcolor, 0); return result;
    } finally { gm.customcolor = old; }
});
await check('reflected glyph keeps its own custom color and palette index', async () => {
    await api.map.reflect(29, 9, x, y);
    const gm = glyphmap()[cell().disp_glyphnum], old = [gm.customcolor, gm.color256idx];
    try {
        gm.customcolor = NH_BASIC_COLOR | 4; gm.color256idx = 4; background();
        assert.equal(cell().disp_customcolor, NH_BASIC_COLOR | 4);
        assert.equal(cell().disp_color256idx, 4);
    } finally { [gm.customcolor, gm.color256idx] = old; }
});
await check('custom species at source uses prototype color at empty destination', () => reflection(28, 9, 7));
await check('matching custom species at destination supplies its position color', () => reflection(29, 9, 9, 28, 9));
await check('nonmatching custom species at destination cannot recolor a dragon', () => reflection(30, 9, 1, 28, 9));
await check('human at source has native white color away from hero', () => reflection(29, 11, 15));
await check('showrace hero square retains native domestic color adjustment', async () => {
    g.flags.showrace = true;
    return reflection(29, 11, 15, g.u.ux, g.u.uy);
});
await check('disabled color gives NO_COLOR for an occupied reflection', async () => {
    g.flags.color = false; reset_glyphmap(gm_levelchange); background();
    return reflection(29, 9, 8);
}, true);
await check('Rogue without IBM colors suppresses reflected species colors', async () => {
    const old = g.rogue_level;
    try { g.rogue_level = { ...g.u.uz }; reset_glyphmap(gm_levelchange);
        background(); return await reflection(30, 9, 8);
    } finally { g.rogue_level = old; reset_glyphmap(gm_levelchange); }
}, true);
await check('Rogue IBM color uses native female monster policy', async () => {
    const old = [g.rogue_level, gc_currentgraphics.set, { ...gs_symset[ROGUESET] }];
    try {
        g.rogue_level = { ...g.u.uz }; gc_currentgraphics.set = ROGUESET;
        Object.assign(gs_symset[ROGUESET], { handling: H_IBM, nocolor: 0 });
        reset_glyphmap(gm_levelchange); background();
        return await reflection(29, 9, 8);
    } finally {
        [g.rogue_level, gc_currentgraphics.set] = old;
        Object.assign(gs_symset[ROGUESET], old[2]); reset_glyphmap(gm_levelchange);
    }
});
await check('no overlay keeps complete ordinary dark-room image', () => {
    const before = structuredClone(cell()), native = nativeSnapshot(); background();
    assert.deepEqual(cell(), before); assert.deepEqual(nativeSnapshot(), native);
    return { image: before };
}, true);
await check('empty source keeps complete underlay and consumes no RNG', async () => {
    const before = structuredClone(cell()), native = nativeSnapshot();
    assert.equal(await api.map.reflect(70, 19, x, y), false);
    assert.deepEqual(cell(), before); assert.deepEqual(nativeSnapshot(), native);
    return { image: before };
}, true);
await check('flush recomputes reflected native color without memory or RNG change', async () => {
    await api.map.reflect(29, 9, x, y);
    const before = nativeSnapshot(); await flush_screen(0);
    assert.equal(cell().disp_color, 7); assert.deepEqual(nativeSnapshot(), before);
});
await check('hallucinated glyph consumes display RNG only and uses selected native color', async () => {
    await make_hallucinated(20, false);
    const before = nativeSnapshot();
    try {
        await api.map.reflect(29, 9, x, y);
        const after = nativeSnapshot();
        assert.deepEqual(after.core, before.core); assert.deepEqual(after.lua, before.lua);
        assert.notDeepEqual(after.display, before.display);
        assert.deepEqual(after.memory, before.memory);
        assert.equal(cell().disp_color, glyphmap()[cell().disp_glyphnum].sym.color);
    } finally { await make_hallucinated(0, false); }
});
const report = { variant, checks: results.length, passed: results.filter(r => r.pass).length, results };
console.log(JSON.stringify(report));
if (results.some(r => !r.pass)) process.exitCode = 1;
