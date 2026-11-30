// Ending-only helpers over the published retention fixture.
export { fixture, content, rng } from './stash-fixture.mjs';
import { game } from '../js/gstate.js';
import { done } from '../js/end.js';
export async function finish(how, disclosure='------') {
    game.flags.end_disclose = disclosure;
    const text = [];
    let reads = 0;
    game.nhDisplay.onEmptyQueue = () => {
        if (++reads > 40) throw Error('unexpected ending prompt loop');
        text.push(game.nhDisplay.grid.map(row => row.map(c => c.ch).join('')).join('\n'));
        return 32;
    };
    try { await done(how); } catch (error) { if (!error.__nh_gameover) throw error; }
    return { text:text.join('\n'), reads, money:game.done_money, score:game.u.urexp };
}
