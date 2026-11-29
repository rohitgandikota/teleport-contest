// gen-datafiles.mjs: update the text data files NetHack reads at runtime.
//
// src/rumors.c and src/engrave.c pick a random *byte offset* into dat/rumors
// and dat/engrave and then read forward to the next line. The number of PRNG
// draws depends on where those offsets land, because get_rnd_line() retries up
// to 10 times when it lands on a line longer than MD_PAD_RUMORS. So the port
// cannot approximate this: it needs the files byte for byte.
//
// The judge overlays only js/isaac64.js, js/terminal.js and js/storage.js, and
// there is no build step, so the data has to arrive as an ES module.
//
// Usage: node tools/gen-datafiles.mjs

import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as baseline from '../js/dat_files.js';

const PROJECT_ROOT = fileURLToPath(new URL('..', import.meta.url));
const RECORDER = join(PROJECT_ROOT, 'nethack-c/recorder');
const OUT = join(PROJECT_ROOT, 'js/dat_updates.js');

/* 'data' is the makedefs-built lookup file src/pager.c checkfile() walks for
   farlook "More info?" and the '/'-command typed-word path: line 1 is a
   comment record, line 2 the hex offset of the text section, then index
   patterns with "offset,count" lines, '.' ending the index. Byte offsets
   matter (checkfile fseeks), so it ships verbatim like the rumor files.
   The rest are the '?' help-menu viewers: display_file() pages them as
   NHW_TEXT verbatim (help/hh/history/opthelp/optmenu/usagehlp/license),
   and dowhatdoes() greps cmdhelp for a key's description. */
const FILES = ['rumors', 'engrave', 'epitaph', 'bogusmon', 'data', 'tribute', 'oracles',
               'help', 'hh', 'history', 'opthelp', 'optmenu', 'usagehlp',
               'license', 'cmdhelp', 'keyhelp', 'wizhelp', 'symbols'];

function readDat(name) {
    const path = join(RECORDER, 'dat', name);
    if (!existsSync(path)) return null;
    const buf = readFileSync(path);
    /* dat/symbols is parsed line by line (src/symbols.c parse_sym_line());
       its comments carry UTF-8 samples, and no byte offsets are taken */
    if (name === 'symbols')
        return buf.toString('utf8');
    /* Byte offsets must equal string indices, so anything non-ASCII would
       silently shift every fseek. Check rather than assume. */
    for (const b of buf)
        if (b > 0x7f)
            throw new Error(`${name}: non-ASCII byte 0x${b.toString(16)}; `
                + 'the offset model in js/rumors.js assumes 1 byte = 1 char');
    return buf.toString('latin1');
}

// src/rumors.c:96 init_rumors() — the second line carries the ranges.
//   "%d,%ld,%lx;%d,%ld,%lx;0,0,%lx"
function parseRumorsHeader(text) {
    const nl1 = text.indexOf('\n');
    const nl2 = text.indexOf('\n', nl1 + 1);
    const header = text.slice(nl1 + 1, nl2);
    const m = /^(\d+),(\d+),([0-9a-f]+);(\d+),(\d+),([0-9a-f]+);0,0,([0-9a-f]+)$/
        .exec(header.trim());
    if (!m) throw new Error(`rumors: unparsable header ${JSON.stringify(header)}`);
    const true_rumor_size = Number(m[2]);
    const true_rumor_start = parseInt(m[3], 16);
    const false_rumor_size = Number(m[5]);
    const false_rumor_start = parseInt(m[6], 16);
    return {
        true_count: Number(m[1]),
        true_rumor_size,
        true_rumor_start,
        true_rumor_end: true_rumor_start + true_rumor_size,
        false_count: Number(m[4]),
        false_rumor_size,
        false_rumor_start,
        false_rumor_end: false_rumor_start + false_rumor_size,
        eof_offset: parseInt(m[7], 16),
    };
}

// Keep the original data once, with readable whole-line replacements for
// upstream edits. Validate the result against every byte of the current C file.
function textUpdate(name, text) {
    let current = baseline[name];
    if (current === text) return null;
    const updates = [], after = text.split('\n');
    while (current !== text) {
        const before = current.split('\n');
        let first = 0, oldEnd = before.length, newEnd = after.length;
        while (first < oldEnd && first < newEnd && before[first] === after[first]) first++;
        if (before.length === after.length) {
            oldEnd = newEnd = first + 1;
        } else {
            while (oldEnd > first && newEnd > first && before[oldEnd - 1] === after[newEnd - 1]) {
                oldEnd--; newEnd--;
            }
        }
        // Include surrounding lines until the replacement has one exact target.
        let removed = before.slice(first, oldEnd).join('\n');
        while (!removed || current.indexOf(removed) !== current.lastIndexOf(removed)) {
            if (first > 0) first--;
            else if (oldEnd < before.length) { oldEnd++; newEnd++; }
            else throw new Error(`${name}: cannot identify one replacement`);
            removed = before.slice(first, oldEnd).join('\n');
        }
        const added = after.slice(first, newEnd).join('\n');
        current = current.replace(removed, () => added);
        updates.push(`    .replace(${JSON.stringify(removed)},\n        () => ${JSON.stringify(added)})`);
    }
    return `export const ${name} = baseline.${name}\n${updates.join('\n')};`;
}

function main() {
    if (!existsSync(RECORDER))
        throw new Error('nethack-c/recorder/ not found — run '
            + '`bash nethack-c/build-recorder.sh` first');

    const data = {};
    for (const name of FILES) {
        const text = readDat(name);
        if (text !== null) data[name] = text;
    }
    if (!data.rumors) throw new Error('dat/rumors not found');

    const hdr = parseRumorsHeader(data.rumors);
    if (hdr.eof_offset !== data.rumors.length)
        throw new Error(`rumors: header eof ${hdr.eof_offset} != file length `
            + `${data.rumors.length}`);

    const updates = Object.entries(data).map(([name, text]) => textUpdate(name, text)).filter(Boolean);
    if (JSON.stringify(hdr) !== JSON.stringify(baseline.RUMOR_RANGES))
        updates.push(`export const RUMOR_RANGES = ${JSON.stringify(hdr, null, 1)};`);
    const out = `// Generated by tools/gen-datafiles.mjs from the current C dat/ files.
// The original embedded data stays in dat_files.js. These explicit edits
// reproduce the current files byte for byte, including byte-offset tables.
export * from './dat_files.js';
import * as baseline from './dat_files.js';

${updates.join('\n\n')}
`;

    writeFileSync(OUT, out);
    console.log(`wrote ${OUT}`);
    for (const [k, v] of Object.entries(data))
        console.log(`  ${k}: ${v.length} bytes`);
    console.log(`  true rumors  ${hdr.true_count} @ ${hdr.true_rumor_start}`
        + `..${hdr.true_rumor_end} (${hdr.true_rumor_size})`);
    console.log(`  false rumors ${hdr.false_count} @ ${hdr.false_rumor_start}`
        + `..${hdr.false_rumor_end} (${hdr.false_rumor_size})`);
}

main();
