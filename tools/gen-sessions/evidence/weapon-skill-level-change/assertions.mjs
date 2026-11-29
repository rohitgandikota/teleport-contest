// Unexecuted observer/assertion contract. No runtime import or gameplay entrypoint.
import { isDeepStrictEqual as equal } from 'node:util';

const own = (object, key) => ({ present: Object.hasOwn(object, key),
    ...(Object.hasOwn(object, key) ? { value: structuredClone(object[key]) } : {}) });

export function snapshot(g, step) {
    const u = g.u;
    return {
        step, turn: g.moves, xy: [u.ux, u.uy], dungeon: { ...u.uz },
        level: u.ulevel, peak: u.ulevelmax, xp: u.uexp,
        hp: u.uhp, hpmax: u.uhpmax, energy: u.uen, energymax: u.uenmax,
        form: u.umonnum, baseForm: u.umonster, mortality: u.umortality,
        wizard: !!g.wizard, role: g.urole?.name?.m, race: g.urace?.noun,
        roleplay: structuredClone(u.uroleplay),
        slots: own(u, 'weapon_slots'), advanced: own(u, 'skills_advanced'),
        record: own(u, 'skill_record'), skills: structuredClone(u.weapon_skills),
        intrinsic: structuredClone(u.intrinsic),
        extrinsic: structuredClone(u.uprops), blocked: structuredClone(u.blocked),
        inventory: (g.invent || []).map(o => ({ id: o.o_id, type: o.otyp,
            count: o.quan, worn: o.owornmask, artifact: o.oartifact })),
        monsters: (g.level.monsters || []).filter(m => m.mhp > 0).map(m => ({
            id: m.m_id, species: m.mnum, xy: [m.mx, m.my], hp: m.mhp,
            sleeping: m.msleeping, peaceful: m.mpeaceful, tame: m.mtame })),
        flags: { swallowed: !!u.uswallow, buried: !!u.uburied,
            mounted: !!u.usteed, trapped: u.utrap ?? 0, multi: g.multi ?? 0,
            gameover: !!(g.program_state?.gameover || g.program_state_gameover) },
    };
}

export function analyze(prediction, observed, plain, delayed) {
    // The future runner supplies decoded screen text and the original five
    // output streams. No C values or baseline outputs are manufactured here.
    const rows = [];
    const check = (group, label, passed, actual) =>
        rows.push({ group, label, passed: !!passed, ...(actual === undefined ? {} : { actual }) });
    const at = step => observed.states.find(s => s.step === step);
    const initial = at(1);
    const count = s => s?.advanced.present ? s.advanced.value : 0;
    const active = s => (s?.record.present ? s.record.value : []).slice(0, count(s));
    check('producer', 'all keys consumed without error', !observed.error
        && observed.texts.length === prediction.keys + 1 && !!at(prediction.keys));
    check('producer', 'actual human Tourist wizard pauper setup', initial?.wizard
        && initial.role === 'Tourist' && initial.race === 'human'
        && initial.roleplay?.pauper && initial.form === initial.baseForm
        && initial.level === 1 && initial.hp > 0 && !initial.mortality);
    check('producer', 'initial compensation and unrestricted dagger', initial?.slots.present
        && initial.slots.value === 2 && count(initial) === 0 && active(initial).length === 0
        && initial.skills?.[1]?.skill === 1 && initial.skills[1].max === 4
        && initial.skills[1].advance === 0 && initial.inventory.length === 0);
    const states = observed.states.filter(s => s.step >= 1);
    check('producer', 'commands cause no turns, movement or monster interference', !!initial
        && states.length > 0 && states.every(s => s.turn === initial.turn
            && equal(s.xy, initial.xy) && equal(s.dungeon, initial.dungeon)
            && equal(s.monsters, initial.monsters) && equal(s.inventory, initial.inventory)
            && s.form === s.baseForm && s.hp > 0 && !s.mortality
            && !s.flags.gameover && !s.flags.swallowed && !s.flags.buried
            && !s.flags.mounted && !s.flags.trapped && s.flags.multi >= 0));
    check('producer', 'no unrelated intrinsic transition below Tourist level10', !!initial
        && states.every(s => equal(s.intrinsic, initial.intrinsic)
            && equal(s.extrinsic, initial.extrinsic) && equal(s.blocked, initial.blocked)));

    for (const phase of prediction.phases) {
        const state = at(phase.after);
        const text = observed.texts.slice(phase.before, phase.after + 1).join('\n');
        check('producer', `${phase.name}: actual level`, state?.level === phase.level, state?.level);
        if (phase.kind === 'level') {
            check('producer', `${phase.name}: command prompt`, text.includes(
                'To what experience level do you want to be set?'));
            check('producer', `${phase.name}: source level feedback`, phase.phrases.every(p => text.includes(p)));
        }
        if (phase.kind === 'advance') {
            check('producer', `${phase.name}: real wizard prompt and dagger selector`,
                text.includes('Advance skills without practice?') && /d -\s+dagger\s/.test(text));
            check('producer', `${phase.name}: real skill increment and history append`,
                state?.skills?.[1]?.skill === phase.dagger && count(state) === phase.advanced
                && equal(active(state), Array(phase.advanced).fill(1))
                && text.includes('You are now more skilled in dagger.'));
        }
        if (phase.kind === 'menu') {
            check('producer', `${phase.name}: normal enhancement menu reached`,
                text.includes('Advance skills without practice?') && text.includes('Current skills:')
                && text.includes('slot') && text.includes('available)'));
            check('source', `${phase.name}: exact C slot title`, text.includes(
                `Current skills:  (${phase.slots} slot${phase.slots === 1 ? '' : 's'} available)`));
        }
        check('source', `${phase.name}: C unused slots`, state?.slots.present
            && state.slots.value === phase.slots, state?.slots);
        check('source', `${phase.name}: C dagger skill, max and unchanged practice`,
            state?.skills?.[1]?.skill === phase.dagger && state.skills[1].max === 4
            && state.skills[1].advance === 0, state?.skills?.[1]);
        check('source', `${phase.name}: C active advancement history`, count(state) === phase.advanced
            && equal(active(state), Array(phase.advanced).fill(1)),
            { count: state ? count(state) : null, physicalRecord: state?.record });
        if (phase.tail !== undefined)
            check('source', `${phase.name}: loss leaves physical history tail intact`,
                state?.record.present && equal(state.record.value, phase.tail), state?.record);
    }
    if (prediction.negative) {
        const end = at(prediction.keys);
        check('source', 'same-level control preserves complete skill storage', !!initial && !!end
            && equal(initial.slots, end.slots) && equal(initial.advanced, end.advanced)
            && equal(initial.record, end.record) && equal(initial.skills, end.skills));
    }
    check('neutrality', 'observed equals plain five streams', !observed.error && !plain.error
        && equal(observed.output, plain.output));
    check('neutrality', 'deferred EOF equals plain five streams', !plain.error && !delayed.error
        && equal(plain.output, delayed.output));
    return { index: prediction.index, name: prediction.name,
        producerQualified: rows.filter(r => r.group === 'producer').every(r => r.passed),
        firstUnmetProducer: rows.find(r => r.group === 'producer' && !r.passed)?.label ?? null,
        checks: rows, passed: rows.filter(r => r.passed).length, total: rows.length };
}
