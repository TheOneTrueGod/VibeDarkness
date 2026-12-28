---
name: scoped-testing
description: How to pick the smallest Vitest run for a change. Use after code edits instead of the full suite; npm run ci handles periodic full-suite + lint + tsc.
---

# Scoped testing

**Vitest, not Jest.** Scripts: **`npm run test`** = unit project; **`npm run test:sim`** = headless AbilityTest / sim project; **`npm run test:all`** = both. **`npm run test:playthrough`** = bots playing whole missions; slow, **only when the user asks** (see **mission-playthroughs**), and in none of the other scripts. Full-suite backstop: **`npm run ci`** (30-minute loop: lint, `test:all`, `tsc`).

A whole `test` or `test:all` run (or a bare `npx vitest run`) stops with an error unless you pass `-- --really-run-full`; the check is `scripts/fullSuiteGuard.ts`. If you hit it, name your test files instead; confirm only when the user asked for the full suite.

After a code change, run the **smallest** set that still covers what you changed. For small and medium changes that set is **explicit test files** (`npx vitest run path/to/A.test.ts`). `npx vitest run --changed` and `npm run test` (unit project) stay available for deliberate broader **unit** checks; they are not the default when a smaller file list exists.

## Picking the minimal set (in order)

1. **Tests you added or edited** — always run them:
   ```bash
   npx vitest run path/to/MyFeature.test.ts
   ```

2. **Co-located test for a changed source** — if you changed `Foo.ts` and `Foo.test.ts` exists beside it (or you just created it), run **only** that file:
   ```bash
   npx vitest run path/to/Foo.test.ts
   ```
   **Do not also run `vitest related`** for the same leaf. Co-located coverage is enough for mission-local, item-local, and similar edits (e.g. dropping a `worldModifiers` entry). Widen only if the change alters a shared export used outside this module.

3. **No co-located test** — then use import-graph related, **except hubs / registry leaves** (see below):
   ```bash
   npx vitest related app/js/path/to/Changed.ts --run
   ```
   One `related` call per independent changed non-test file is usually enough. Limit `related` (and `--changed`) to **one** non-hub file with no co-located test.

4. **Deliberate changed-graph check** — not the default when several files changed or the import graph is unclear. Name the test files instead. Use this only when you mean to cover the work you actually changed, and only for one non-hub file with no co-located test:
   ```bash
   npx vitest run --changed
   ```
   Skip it when the dirty tree also has unrelated files (`package.json`, storage, and so on): the flag follows the whole tree, and a shared import can turn it into a near-suite. Multi-commit branch work: `npx vitest run --changed main` (or your base ref). Clean tree after commit: `npx vitest run --changed HEAD~1`.

5. **Known domain folders** (when only that area changed):
   - `game/battlenet/**` → `npx vitest run app/js/games/minion_battles/game/battlenet`
   - Card/ability → co-located `NNNNAbility.test.ts` and often `app/js/games/minion_battles/abilities`
   - New UI helper under `app/js/ci/` → `npx vitest run app/js/ci`

6. **Scripts — do not escalate for "cross-cutting" edits**:
   - Prefer named co-located files even for `GameEngine.ts`, `game/types.ts`, `storylines/index.ts`, serialization, tick loop, and shared types.
   - **`npm run test`** runs the **unit** project. Still not the default when you can name specific test files.
   - **`npm run test:sim`** only when the edit changes the scenario registry, `SimulationRunner`, or a file under `testing/scenarios/`.
   - **`npm run test:all`** only when the user explicitly asks for the full suite (unit + sim). **`npm run ci`** is the scheduled backstop.

## Hub files and registry leaves — do **not** use `vitest related`

Some modules sit in so many import graphs that `related` becomes a near-suite run (hundreds of tests, many minutes). **Never** use `npx vitest related <path> --run` for routine edits to:

**Hubs**
- `game/GameEngine.ts`
- `game/types.ts` (and other widely shared wire/runtime type modules)
- `app/js/debug/debugSettingsStore.ts`
- Large harness entrypoints (e.g. `SimulationRunner` when you only touched a leaf)
- `storylines/index.ts` (`MISSION_MAP` / storyline registry)

**Registry leaves** (imported only so a hub can register them — `related` still fans out through the hub)
- `storylines/**/missions/*.ts` (wired via `MISSION_MAP`)
- Other single-entry registry modules with a co-located `*.test.ts` (prefer that test only)

For those, prefer:

1. Co-located / newly written `*.test.ts` for the change
2. A **named** small set (e.g. `GameEngine.test.ts` only if engine behaviour changed)
3. `npx vitest run --changed` only when you intentionally want broad unit coverage (still not `test:all` unless the user asks)

On Windows PowerShell, do not pipe Vitest through `Select-Object -Last N` while waiting — it buffers until exit and looks hung.

## New feature checklist

| What you shipped | Minimal run |
|------------------|-------------|
| New module + new `*.test.ts` | That test file |
| Changed `X.ts`, existing `X.test.ts` | `npx vitest run X.test.ts` only — **not** `related` |
| Mission / registry leaf + co-located test | That mission test file only |
| Changed leaf `X.ts`, no dedicated test | `npx vitest related X.ts --run` (skip if hub/registry leaf) |
| Changed **hub** (Engine / shared types / `storylines/index` / debug store) | Co-located + named small set — **not** `related`, **not** `test:all` |
| React component + unit tests for helpers | Helper test files; skip full UI unless you changed integration behaviour |
| PHP API handler | No Vitest unless TS client types/tests exist; lint TS if types changed |
| Scenario registry / `SimulationRunner` / `testing/scenarios/` | Co-located or named unit tests as usual; **`npm run test:sim`** when you need the full scenario project |

## TypeScript

Interface or boundary changes: `npx tsc --noEmit` in addition to scoped Vitest (CI also runs `tsc`).

## Before running Vitest

**Immediately before** the first `npx vitest` or `npm run test` in a turn (only **after** `npm run lint:changed` succeeds with no errors), include this line in your **user-facing message** so the user sees it while tests run:

<span style="color: green">Starting unit tests — first pass on the code is done; feel free to run your own checks.</span>

Use that **exact** HTML (green text). Post it again before each Vitest re-run after a failed attempt. Do **not** post it for lint-only runs or when Vitest is skipped (skills-only edits, informational requests).

## Reporting

Tell the user how many tests **you actually ran**, e.g. `All (7) scoped tests have passed` — not the full-suite count unless you ran `npm run test:all`.
