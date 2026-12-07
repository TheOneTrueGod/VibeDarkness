#!/usr/bin/env node
/* global process, console -- Node script living under app/js, which ESLint lints as browser code */
/**
 * Prepare story background images for the web.
 *
 *   node app/js/games/minion_battles/assets/story/process_images.mjs [--dry-run]
 *
 * 1. Renames every *.jfif in this folder to *.jpg (same bytes; JFIF is JPEG).
 * 2. Runs ImageMagick on every image not yet listed in processed_images.txt,
 *    in place (same name and format, so existing imports keep working):
 *    applies EXIF rotation, shrinks to fit MAX_SIZE (never enlarges),
 *    strips metadata and re-encodes (JPEG/WebP at quality 82, PNG lossless).
 *    If the result is not smaller than the original, the original is kept
 *    (it was already better compressed than ImageMagick can manage).
 * 3. Records each processed file in processed_images.txt as "<name>\t<sha1>".
 *    The hash is of the processed file, so a file later replaced under the
 *    same name is processed again, while an untouched one is never
 *    re-encoded (which would lose quality each time). Entries for files that
 *    no longer exist (renamed or deleted) are pruned at the start of each run.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = dirname(fileURLToPath(import.meta.url));
const LOG_FILE = join(DIR, 'processed_images.txt');
const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
/** Longest side, in px. Story backgrounds are shown at about 960px wide; this leaves headroom. */
const MAX_SIZE = 1280;
const MAGICK_ARGS = ['-auto-orient', '-resize', `${MAX_SIZE}x${MAX_SIZE}>`, '-strip'];
/** Lossy quality for JPEG/WebP. PNG is lossless; its -quality means zlib settings, so it is left default. */
const LOSSY_QUALITY = '82';
const dryRun = process.argv.includes('--dry-run');

/** Find `magick`: on PATH, else the newest C:\Program Files\ImageMagick-* install. */
function findMagick() {
    try {
        execFileSync('magick', ['-version'], { stdio: 'ignore' });
        return 'magick';
    } catch {
        // not on PATH (e.g. terminal opened before installing)
    }
    const programFiles = process.env.ProgramFiles ?? 'C:\\Program Files';
    if (existsSync(programFiles)) {
        const installs = readdirSync(programFiles)
            .filter((name) => name.startsWith('ImageMagick-'))
            .sort()
            .reverse();
        for (const install of installs) {
            const exe = join(programFiles, install, 'magick.exe');
            if (existsSync(exe)) return exe;
        }
    }
    throw new Error('ImageMagick not found. Install it (winget install ImageMagick.ImageMagick) and reopen the terminal.');
}

function argsFor(ext) {
    return ext.toLowerCase() === '.png' ? MAGICK_ARGS : [...MAGICK_ARGS, '-quality', LOSSY_QUALITY];
}

function sha1(file) {
    return createHash('sha1').update(readFileSync(file)).digest('hex');
}

/** @returns {Map<string, string>} file name -> sha1 of its processed bytes */
function readLog() {
    const log = new Map();
    if (!existsSync(LOG_FILE)) return log;
    for (const line of readFileSync(LOG_FILE, 'utf8').split(/\r?\n/)) {
        const [name, hash = ''] = line.trim().split('\t');
        if (name) log.set(name, hash);
    }
    return log;
}

function writeLog(log) {
    const lines = [...log.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([name, hash]) => `${name}\t${hash}`);
    writeFileSync(LOG_FILE, `${lines.join('\n')}\n`);
}

function renameJfifs() {
    for (const name of readdirSync(DIR)) {
        if (extname(name).toLowerCase() !== '.jfif') continue;
        const target = `${name.slice(0, -extname(name).length)}.jpg`;
        if (existsSync(join(DIR, target))) {
            console.warn(`skip rename: ${target} already exists (left ${name} alone)`);
            continue;
        }
        console.log(`rename  ${name} -> ${target}`);
        if (!dryRun) renameSync(join(DIR, name), join(DIR, target));
    }
}

function kb(bytes) {
    return `${Math.round(bytes / 1024)} KB`;
}

/** Drop log entries for files that were renamed or deleted since they were processed. */
function pruneLog(log) {
    const gone = [...log.keys()].filter((name) => !existsSync(join(DIR, name)));
    if (gone.length === 0) return;
    for (const name of gone) {
        console.log(`${dryRun ? 'would prune' : 'prune  '} ${name} (no longer in folder)`);
        log.delete(name);
    }
    if (!dryRun) writeLog(log);
}

function processImages() {
    const log = readLog();
    pruneLog(log);
    const pending = readdirSync(DIR).filter((name) => {
        if (name.includes('.processing.')) return false; // leftover temp from an interrupted run
        // In a dry run the .jfif files were not really renamed, so count them as the .jpg they would become.
        if (dryRun && extname(name).toLowerCase() === '.jfif') return true;
        if (!IMAGE_EXTENSIONS.has(extname(name).toLowerCase())) return false;
        const logged = log.get(name);
        return logged === undefined || logged !== sha1(join(DIR, name));
    });

    if (pending.length === 0) {
        console.log('No unprocessed images.');
        return;
    }
    if (dryRun) {
        for (const name of pending) console.log(`would process  ${name}`);
        return;
    }

    const magick = findMagick();
    let failures = 0;
    for (const name of pending) {
        const file = join(DIR, name);
        const ext = extname(name);
        const temp = join(DIR, `${name.slice(0, -ext.length)}.processing${ext}`);
        const before = statSync(file).size;
        try {
            execFileSync(magick, [file, ...argsFor(ext), temp], { stdio: ['ignore', 'ignore', 'pipe'] });
            const after = statSync(temp).size;
            if (after < before) {
                renameSync(temp, file);
                console.log(`process ${name}  ${kb(before)} -> ${kb(after)}`);
            } else {
                // Already better compressed than ImageMagick manages: re-encoding would only grow it.
                unlinkSync(temp);
                console.log(`keep    ${name}  ${kb(before)} (re-encoded was ${kb(after)})`);
            }
        } catch (err) {
            failures++;
            if (existsSync(temp)) unlinkSync(temp);
            console.error(`FAILED  ${name}: ${err.stderr?.toString().trim() || err.message}`);
            continue;
        }
        log.set(name, sha1(file));
        writeLog(log); // after each file, so an interrupted run keeps its progress
    }
    if (failures > 0) process.exitCode = 1;
}

renameJfifs();
processImages();
