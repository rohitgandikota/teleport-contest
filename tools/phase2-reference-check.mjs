// Compare incremental engine observations with new-reference C recordings.
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { isDeepStrictEqual as equal } from 'node:util';
import { createSession } from '../phase2-adapter.mjs';
import { DEC_TO_UNICODE } from '../js/terminal.js';
import { InMemoryStorage } from '../js/storage.js';

// The legacy decoder uses 8 for both default and ANSI bright black. Keep the
// Phase Two color domains distinct, including inside animation frames.
function decodeReferenceScreen(text, cursor) {
    const cells = Array.from({ length: 24 }, () => Array.from({ length: 80 },
        () => ({ ch: ' ', color: 'default', attr: 0 })));
    let row = 0, col = 0, color = 'default', attr = 0, dec = false;
    for (const token of text.matchAll(/\x1b\[([0-9;]*)([Cm])|[\s\S]/gu)) {
        if (token[2] === 'C') { col += Number(token[1]) || 1; continue; }
        if (token[2] === 'm') {
            const codes = token[1].split(';').map(Number);
            for (let i = 0; i < codes.length; i++) {
                const n = codes[i];
                if (n === 0) { color = 'default'; attr = 0; }
                else if (n === 1) attr |= 2;
                else if (n === 4) attr |= 4;
                else if (n === 7) attr |= 1;
                else if (n === 22) attr &= ~2;
                else if (n === 24) attr &= ~4;
                else if (n === 27) attr &= ~1;
                else if (n === 39) color = 'default';
                else if (n >= 30 && n <= 37) color = n - 30;
                else if (n >= 90 && n <= 97) color = n - 90 + 8;
                else if (n === 38 && codes[i + 1] === 5) { color = codes[i + 2]; i += 2; }
                else if (n === 38 && codes[i + 1] === 2) {
                    color = '#' + codes.slice(i + 2, i + 5)
                        .map(v => v.toString(16).padStart(2, '0')).join('');
                    i += 4;
                }
            }
            continue;
        }
        const ch = token[0];
        if (ch === '\n') { row++; col = 0; continue; }
        if (ch === '\x0e') { dec = true; continue; }
        if (ch === '\x0f') { dec = false; continue; }
        if (row < 24 && col < 80)
            cells[row][col] = { ch: dec ? (DEC_TO_UNICODE[ch] || ch) : ch, color, attr };
        col++;
    }
    return { cells, cursor: { row: cursor[1], col: cursor[0], visible: true } };
}

const reports = [];
for (const path of process.argv.slice(2)) {
    const bytes = await readFile(path);
    const document = JSON.parse(path.endsWith('.gz') ? gunzipSync(bytes) : bytes);
    // Recorder segments share disk saves, but each starts a fresh C process.
    const storage = new InMemoryStorage();
    for (const segment of document.segments) {
        const config = {};
        for (const key of ['seed', 'datetime', 'tzOffset', 'nethackrc', 'jsModules',
            'unix_username', 'configfile_path', 'historyLimit'])
            if (Object.hasOwn(segment, key)) config[key] = segment[key];
        const { session, observation } = await createSession(config, { storage });
        let current = observation;
        const report = { name: segment.name, boundaries: segment.steps.length,
            screens: 0, cursors: 0, rng: 0, animationBatches: 0, animationFrames: 0,
            firstDifference: null };
        try {
            const keys = [...segment.moves];
            for (let i = 0; i < segment.steps.length; i++) {
                const step = segment.steps[i];
                const expected = decodeReferenceScreen(step.screen, step.cursor);
                const calls = step.rng.map(call => call.split(' @')[0]);
                const frames = (step.animation_frames || [])
                    .map(frame => decodeReferenceScreen(frame.screen, frame.cursor));
                const checks = {
                    screens: equal(current.screen.cells, expected.cells),
                    cursors: equal(current.screen.cursor, expected.cursor),
                    rng: equal(current.rng, calls),
                    animationBatches: equal(current.animationFrames, frames),
                };
                report.animationFrames += frames.length;
                for (const [key, pass] of Object.entries(checks)) if (pass) report[key]++;
                if (!Object.values(checks).every(Boolean) && !report.firstDifference) {
                    const cells = [];
                    for (let y = 0; y < 24; y++) for (let x = 0; x < 80; x++) {
                        if (cells.length < 4 && !equal(current.screen.cells[y][x], expected.cells[y][x]))
                            cells.push({ x, y, expected: expected.cells[y][x], actual: current.screen.cells[y][x] });
                    }
                    report.firstDifference = { boundary: i, checks, cells };
                }
                if (i < keys.length) current = await session.step(keys[i]);
            }
        } finally { await session.close(); }
        reports.push(report);
    }
}
const passed = reports.length > 0 && reports.every(report => report.firstDifference === null);
console.log(JSON.stringify({ passed, reports }, null, 2));
if (!passed) process.exitCode = 1;
