// phase2/extensions/API.md:1756-1770,2063-2070. Native current-level actors.
import { game } from './gstate.js';
import { DEADMONSTER } from './monst.js';
import { NUMMONS } from './monst_data.js';
import { IS_DOOR } from './const.js';
import { monsndx, goodpos, remove_monster, place_monster } from './makemon.js';
import { newsym } from './display.js';
import { monsterView } from './extension-queries.js';
import { mapPoint } from './extension-map.js';
import { rloc_to } from './teleport.js';

function liveMonster(mid) {
    return game.level.monsters.find(mon => mon.m_id === mid && !DEADMONSTER(mon));
}

export function createMonsterAPI(owner) {
    return { current(mid) {
        const mon = liveMonster(mid);
        if (!mon) return null;
        const type = game.extensionHost.types.monsters[monsndx(mon.data) - NUMMONS];
        if (!type?.owners.includes(owner)) return null;
        return { ...monsterView(mon), hp: mon.mhp, max_hp: mon.mhpmax };
    } };
}

export async function step(mid, x, y) {
    mapPoint(x, y);
    const mon = liveMonster(mid);
    if (!mon || mon.wormno || mon.mtrapped || mon === game.u.usteed || mon === game.u.ustuck)
        return false;
    const ox = mon.mx, oy = mon.my;
    let bestX = ox, bestY = oy, bestDist = (ox - x) ** 2 + (oy - y) ** 2;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = ox + dx, ny = oy + dy;
        if (nx < 1 || nx > 79 || ny < 0 || ny > 20 || !goodpos(nx, ny, mon, 0)) continue;
        if (dx && dy && (IS_DOOR(game.level.at(ox, oy).typ) || IS_DOOR(game.level.at(nx, ny).typ)))
            continue;
        const distance = (nx - x) ** 2 + (ny - y) ** 2;
        if (distance >= bestDist) continue;
        bestX = nx; bestY = ny; bestDist = distance;
    }
    if (bestX === ox && bestY === oy) return false;
    remove_monster(ox, oy);
    place_monster(mon, bestX, bestY);
    newsym(ox, oy);
    newsym(bestX, bestY);
    return true;
}

// phase2/extensions/API.md:1775-1784. Native relocation includes perception,
// region membership, shop checks and occupation interruption.
export async function shove(mid, x, y) {
    if (!Number.isInteger(x) || !Number.isInteger(y)
        || x < 1 || x > 79 || y < 0 || y > 20) return false;
    const mon = liveMonster(mid);
    if (!mon || mon.wormno || mon.mtrapped || mon === game.u.usteed || mon === game.u.ustuck
        || (x === game.u.ux && y === game.u.uy) || (x === mon.mx && y === mon.my)
        || !goodpos(x, y, mon, 0)) return false;
    await rloc_to(mon, x, y);
    return true;
}
