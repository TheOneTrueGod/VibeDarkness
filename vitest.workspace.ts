import { defineWorkspace } from 'vitest/config';
import { guardFullSuite } from './scripts/fullSuiteGuard';

guardFullSuite();

/** Sim-only files: keep out of the unit project via matching exclude globs. */
const SIM_INCLUDE = [
    'app/**/*.scenarios.test.ts',
    'app/**/testing/runner/SimulationRunner.test.ts',
    'app/**/testing/runner/exposedDurationExtension.test.ts',
] as const;

/**
 * Bots playing whole missions, for tuning (the mission-playthroughs skill). Minutes long, so this project only exists
 * when the command line names it: `npm run test:playthrough`. No other run picks these files up, not even one that
 * names their folder, `vitest related` or `--changed`.
 */
const PLAYTHROUGH_INCLUDE = ['app/**/*.playthrough.test.ts'] as const;
const isPlaythroughRun = process.argv.some((arg) => arg.includes('playthrough'));

const SHARED_EXCLUDE = [
    '**/node_modules/**',
    '**/.claude/worktrees/**',
    'dist/**',
    'app/js-out/**',
] as const;

export default defineWorkspace([
    {
        extends: './vite.config.ts',
        test: {
            name: 'unit',
            include: ['app/**/*.{test,spec}.{ts,tsx}'],
            exclude: [...SHARED_EXCLUDE, ...SIM_INCLUDE, ...PLAYTHROUGH_INCLUDE],
        },
    },
    {
        extends: './vite.config.ts',
        test: {
            name: 'sim',
            include: [...SIM_INCLUDE],
            exclude: [...SHARED_EXCLUDE],
        },
    },
    ...(isPlaythroughRun
        ? [
              {
                  extends: './vite.config.ts',
                  test: {
                      name: 'playthrough',
                      include: [...PLAYTHROUGH_INCLUDE],
                      exclude: [...SHARED_EXCLUDE],
                  },
              },
          ]
        : []),
]);
