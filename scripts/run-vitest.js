#!/usr/bin/env node
/**
 * Runs Vitest for the npm test scripts, adding one argument of our own: `--really-run-full`, which confirms a
 * full-suite run. Vitest rejects options it does not know, so it is passed on as an environment variable instead.
 * The check itself is in fullSuiteGuard.ts, so a plain `npx vitest run` is covered too.
 */

import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const FLAG = '--really-run-full';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
// When the `--` separator is missing (PowerShell can swallow it), npm takes the flag as its own config.
const confirmed = args.includes(FLAG) || process.env.npm_config_really_run_full === 'true';

const result = spawnSync(
    process.execPath,
    [path.join(rootDir, 'node_modules/vitest/vitest.mjs'), ...args.filter((arg) => arg !== FLAG)],
    {
        cwd: rootDir,
        stdio: 'inherit',
        env: confirmed ? { ...process.env, VIBE_REALLY_RUN_FULL: '1' } : process.env,
    },
);
process.exit(result.status ?? 1);
