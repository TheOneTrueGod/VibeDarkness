import { parseCLI } from 'vitest/node';

/** Set by `scripts/run-vitest.js` when it is given `--really-run-full`. */
const CONFIRM_ENV = 'VIBE_REALLY_RUN_FULL';

/** Projects that may run whole without confirmation: each has its own script and its own rules for when to use it. */
const UNGUARDED_PROJECTS = new Set(['sim', 'playthrough']);

/** Folders holding nearly every test: naming one is the full suite under another name. */
const WHOLE_TREE_FILTERS = new Set(['.', 'app', 'app/js', 'app/js/games', 'app/js/games/minion_battles']);

const MESSAGE = `
Are you sure you want to run the full test suite?

It's expensive (many minutes), and in most situations you should be running only the relevant tests:

    npx vitest run path/to/Changed.test.ts

A -t name filter alone does not help: every test file still gets loaded. Name the files.
See .cursor/skills/scoped-testing/SKILL.md for how to pick them.

If you really want to run it (for example, the user asked for it), use the --really-run-full argument:

    npm run test -- --really-run-full        (unit project)
    npm run test:all -- --really-run-full    (unit + sim)
`;

function isWholeTree(filter: string): boolean {
    const normalized = filter.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');
    return WHOLE_TREE_FILTERS.has(normalized);
}

/** Whether these Vitest arguments (without the leading `vitest`) would run the whole unit project. */
export function isFullSuiteRun(args: string[]): boolean {
    if (args[0] === 'list') return false;
    const { filter, options } = parseCLI(['vitest', ...args], { allowUnknownOptions: true });
    if (options.related || options.changed) return false;
    if (filter.length > 0 && !filter.some(isWholeTree)) return false;

    const projects = [options.project ?? []].flat();
    return projects.length === 0 || projects.some((project) => !UNGUARDED_PROJECTS.has(project));
}

/** Stops an unconfirmed full run. Does nothing when something other than the Vitest CLI loads the workspace. */
export function guardFullSuite(): void {
    const [, script = '', ...args] = process.argv;
    if (!/vitest(\.mjs)?$/.test(script)) return;
    if (process.env[CONFIRM_ENV] === '1' || !isFullSuiteRun(args)) return;
    console.error(MESSAGE);
    process.exit(1);
}
