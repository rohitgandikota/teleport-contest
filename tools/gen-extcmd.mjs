// gen-extcmd.mjs — scrape src/cmd.c's extcmdlist[] into js/extcmd_data.js.
//
// The table drives two things a session depends on: which names #-completion
// will expand a prefix to, and which names an exact match accepts. Completion
// filters by AUTOCOMPLETE; exact matching also accepts names without that flag.
//
//     src/cmd.c:1667  struct ext_func_tab extcmdlist[] = {
//         { '#', "#", "enter and perform an extended command",
//           doextcmd, IFBURIED | GENERALCMD | CMD_M_PREFIX, NULL },
//
// Entries span a variable number of lines, so this splits the initialiser on
// top-level braces rather than trying to match line by line.

import { readFileSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let src = readFileSync(join(ROOT, 'nethack-c/upstream/src/cmd.c'), 'utf8');

// Apply only patch 007's command-table hunks to the upstream source. The
// descriptions, order and flags come from the same patch as the C recorder.
const patch = readFileSync(join(ROOT, 'nethack-c/patches/007-phase2-visible-deviations.patch'), 'utf8');
const cmdPatch = patch.split(/^diff -u /m).find(part => part.startsWith('a/src/cmd.c b/src/cmd.c\n'));
let tableHunks = 0;
for (const hunk of (cmdPatch || '').split(/^@@[^\n]*\n/m).slice(1)) {
    const lines = hunk.split('\n').filter(line => /^[ +\-]/.test(line));
    if (!lines.some(line => /^\+\s+\{.*"(?:undo|redo)"/.test(line))) continue;
    const before = lines.filter(line => line[0] !== '+').map(line => line.slice(1)).join('\n');
    const after = lines.filter(line => line[0] !== '-').map(line => line.slice(1)).join('\n');
    if (!src.includes(before) || src.indexOf(before) !== src.lastIndexOf(before))
        throw new Error('patch 007 command-table context is not unique');
    src = src.replace(before, after);
    tableHunks++;
}
if (tableHunks !== 2) throw new Error('patch 007 undo/redo table hunks not found');

// include/defsym.h — the OBJCLASS expansions define basename##_SYM = ch
// (WEAPON_SYM ')' ...); OBJCLASS2 carries an explicit sname (GOLD_SYM).
// Some extcmdlist entries use these as their default key.
const CLASS_SYMS = {};
{
    const dsh = readFileSync(join(ROOT, 'nethack-c/upstream/include/defsym.h'), 'utf8');
    const CH2 = String.raw`'(\\.|[^'\\])'`;
    for (const m of dsh.matchAll(new RegExp(
            String.raw`^\s+OBJCLASS\(\s*\d+,\s*(${CH2}),\s*(\w+)`, 'gm'))) {
        let ch = m[1].slice(1, -1);
        if (ch.startsWith('\\')) ch = ({ "\\'": "'", '\\\\': '\\' })[ch] ?? ch[1];
        CLASS_SYMS[`${m[3]}_SYM`] = ch;
    }
    for (const m of dsh.matchAll(new RegExp(
            String.raw`^\s+OBJCLASS2\(\s*\d+,\s*(${CH2}),\s*(\w+),\s*(\w+)`, 'gm'))) {
        let ch = m[1].slice(1, -1);
        if (ch.startsWith('\\')) ch = ({ "\\'": "'", '\\\\': '\\' })[ch] ?? ch[1];
        CLASS_SYMS[`${m[3]}_SYM`] = ch;
        CLASS_SYMS[m[4]] = ch;
    }
}

const start = src.indexOf('struct ext_func_tab extcmdlist[] = {');
if (start < 0) throw new Error('extcmdlist[] not found');
const open = src.indexOf('{', start + 'struct ext_func_tab extcmdlist[] ='.length);

// Walk to the matching close brace of the initialiser.
let depth = 0, end = open;
for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
}
const body = src.slice(open + 1, end);

// Split into top-level { ... } entries.
const entries = [];
depth = 0;
let cur = '';
for (const ch of body) {
    if (ch === '{') { depth++; if (depth === 1) { cur = ''; continue; } }
    if (ch === '}') { depth--; if (depth === 0) { entries.push(cur); continue; } }
    if (depth >= 1) cur += ch;
}

// include/func_tab.h flag bits, read from the header so they cannot drift.
const hdr = readFileSync(join(ROOT, 'nethack-c/upstream/include/func_tab.h'), 'utf8');
const FLAGS = {};
for (const m of hdr.matchAll(/^#define\s+([A-Za-z0-9_]+)\s+(0x[0-9a-fA-F]+|\d+)\s*(?:\/\*|$)/gm))
    FLAGS[m[1]] = Number(m[2]);
/* CMD_MOVE_PREFIXES is (CMD_M_PREFIX | CMD_gGF_PREFIX): resolve the
   composite defines from the names they combine */
for (const m of hdr.matchAll(/^#define\s+([A-Za-z0-9_]+)\s+\(([A-Za-z0-9_ |]+)\)/gm)) {
    let v = 0, ok = true;
    for (const part of m[2].split('|').map(x => x.trim()))
        if (FLAGS[part] !== undefined) v |= FLAGS[part]; else ok = false;
    if (ok) FLAGS[m[1]] = v;
}

const out = [];
for (const eRaw of entries) {
    /* strip block comments first: the "down" entry's comment says the word
       MOVEMENTCMD, which the flag scrape below must not read as a flag */
    /* then resolve the "#ifdef X ... [#else ...] #endif" and "#ifndef X"
       blocks inside an entry the way the recorder's build does: it is a
       UNIX build with SHELL and SUSPEND defined (include/unixconf.h), so an
       entry's "#ifndef SHELL | CMD_NOT_AVAILABLE #endif" block is not
       compiled in; DEBUG comes from include/patchlevel.h and brings
       DEBUG_MIGRATING_MONS (include/config.h:620) with it, so "migratemons"
       takes the description of that branch */
    const DEFINED = new Set(['SHELL', 'SUSPEND', 'UNIX', 'MAIL', 'MAIL_STRUCTURES',
                             'DEBUG', 'DEBUG_MIGRATING_MONS']);
    const e = eRaw.replace(/\/\*[\s\S]*?\*\//g, ' ')
        .replace(/#ifdef\s+(\w+)[^\n]*\n([\s\S]*?)(?:#else[^\n]*\n([\s\S]*?))?#endif[^\n]*\n?/g,
                 (m, name, a, b) => DEFINED.has(name) ? a : (b ?? ''))
        .replace(/#ifndef\s+(\w+)[^\n]*\n([\s\S]*?)(?:#else[^\n]*\n([\s\S]*?))?#endif[^\n]*\n?/g,
                 (m, name, a, b) => DEFINED.has(name) ? (b ?? '') : a);
    // ef_txt is the second field: a string literal after the key.
    const stringFields = [...e.matchAll(/"((?:[^"\\]|\\.)*)"/g)];
    const strs = stringFields.map(m => m[1]);
    if (strs.length < 1) continue;
    const ef_txt = strs[0];

    // The first field is the default key binding, written as a character
    // literal, C('x') for a control key, M('x') for meta, or '\0' for none.
    // rhack() needs it to tell "bound but not ported yet" from "genuinely not
    // a command", which is the difference between silence and C's
    // "Unknown command '%s'." message.
    let key = 0;
    /* the key patterns below are all anchored, so match against the entry
       itself — slicing at the first comma broke on the ',' char literal
       ("pickup"'s default key) */
    const head = e;
    let km;
    if ((km = /^\s*C\('(.)'\)/.exec(head)))      key = km[1].charCodeAt(0) & 0x1f;
    else if ((km = /^\s*M\('(.)'\)/.exec(head))) key = 0x80 | km[1].charCodeAt(0);
    else if (/^\s*'\\\\'/.test(head))            key = 92;  /* '\\' backslash */
    else if ((km = /^\s*'\\([0-7]{1,3})'/.exec(head))) key = parseInt(km[1], 8);
    else if ((km = /^\s*'\\(.)'/.exec(head)))    key = { n: 10, r: 13, t: 9 }[km[1]] ?? 0;
    else if ((km = /^\s*'(.)'/.exec(head)))       key = km[1].charCodeAt(0);
    else if ((km = /^\s*([A-Z_]+_SYM)\b/.exec(head))) {
        /* include/objclass.h class display characters (AMULET_SYM '"', ...) */
        const sym = CLASS_SYMS[km[1]];
        if (sym === undefined)
            throw new Error(`extcmdlist: unknown symbol key ${km[1]}`);
        key = sym.charCodeAt(0);
    }

    // flags is the field after the function pointer; collect the ALL_CAPS
    // identifiers that name known bits.
    let flags = 0;
    for (const m of e.matchAll(/\b([A-Z][A-Za-z0-9_]{2,})\b/g))
        if (FLAGS[m[1]] !== undefined) flags |= FLAGS[m[1]];

    /* ef_desc is the third field, the human description dowhatdoes,
       dokeylist and doextlist print */
    const ef_desc = strs.length > 1 ? strs[1] : '';

    /* ef_funct is the fourth field, the command function; the port keeps
       its name so ext_func_tab_from_func() can find an entry by function */
    const desc = stringFields[Math.min(1, stringFields.length - 1)];
    const fm = /^\s*,\s*(?:NULL\s*,\s*)?([A-Za-z_][A-Za-z0-9_]*)/
        .exec(e.slice(desc.index + desc[0].length));
    const ef_funct = fm ? fm[1] : '';

    const f_text = strs[2] ?? null;
    out.push({ ef_txt, ef_desc, ef_funct, key, flags, f_text });
}

const names = Object.keys(FLAGS).sort();
writeFileSync(join(ROOT, 'js/extcmd_data.js'),
`// GENERATED by tools/gen-extcmd.mjs from src/cmd.c extcmdlist[] — do not edit.
// C ref: src/cmd.c:1667, include/func_tab.h, recorder patch 007

export const EXTCMD_FLAGS = {
${names.map(n => `    ${n}: ${FLAGS[n]},`).join('\n')}
};

// src/cmd.c extcmdlist[] — ef_txt and flags, in table order. extcmds_match()
// walks this in order and returns the indices that matched.
export const extcmdlist = [
${out.map(e => `    { ef_txt: ${JSON.stringify(e.ef_txt)}, ef_desc: ${JSON.stringify(e.ef_desc)}, ef_funct: ${JSON.stringify(e.ef_funct)}, key: ${e.key}, flags: ${e.flags}, f_text: ${JSON.stringify(e.f_text)} },`).join('\n')}
];
`);
console.log(`wrote ${out.length} extended commands, ${names.length} flag bits`);
