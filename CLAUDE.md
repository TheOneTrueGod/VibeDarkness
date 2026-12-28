# Project Notes for Claude

## Minion Battles: build the engine, not the feature

Treat every Minion Battles gameplay change as engine work: reusable properties, definitions, presets and building blocks rather than one-off behaviour. Read "Build the engine, not the feature" in `app/js/games/minion_battles/AGENTS.md` before designing, planning or implementing a change.

## Minion Battles: turn based first, real time in parity

Minion Battles also has an experimental real time mode (a lobby setting). **Turn based is the primary mode**: focus on making sure it works. Keep real time in parity with it, and if something you implement would behave differently in real time, **ask the user** how each mode should behave before building it. Read "Two modes" in `app/js/games/minion_battles/AGENTS.md`.

## Testing

Tests use **Vitest**, not Jest. Never use `npx jest` — it will fail.

After file create/save/delete, follow **`.cursor/rules/post-change-test-hook.mdc`**: `npm run lint:changed`, then the smallest named Vitest set. Decision tree: **`.cursor/skills/scoped-testing/SKILL.md`**.

**Run only the affected test files, not the whole suite.** Pass the changed test files (and the tests of code you touched) to `npx vitest run --project unit <files…>`. The full unit suite takes many minutes; run it at most once at the end, or when the user asks. Never rerun the full suite just to read a summary line: capture the output once (e.g. filter with `grep -E "Tests|Test Files|×"`) and reuse it.

Scripts:

- **`npm run test`** — unit project
- **`npm run test:sim`** — headless AbilityTest / sim project
- **`npm run test:all`** — both projects (full suite; CI / when the user asks)
- **`npm run test:playthrough`** — bots play whole missions, for tuning. Slow: **only when the user asks**. When you finish designing or reworking a level, offer a run; after a small balance change, don't offer, run or tune. See the **mission-playthroughs** skill.

**Test functionality, not content.** Don't write tests that pin authored content: story text, the number of narrator pages or phrases, a mission's `preMissionStory` shape. Content changes as it is written, so those tests break on every edit without catching bugs. When wiring story content into a mission, rely on the type-check and existing tests; add tests only for mechanics (helpers, engine behaviour, objectives, spawns).

A whole `test` or `test:all` run (or a bare `npx vitest run`) stops with an error unless you pass `-- --really-run-full`; the check is `scripts/fullSuiteGuard.ts`. If you hit it, name your test files instead; confirm only when the user asked for the full suite.

Vitest discovery lives in `vitest.workspace.ts` (unit + sim, plus playthrough when named). Root `vite.config.ts` keeps shared `globals` / `environment` / `setupFiles` only.

## Committing

**Commit only your own files, by path:** `git commit -m "<message>" -- <file> <file> …` (paths after `--` mean `--only`). Never `git add` then a bare `git commit`.

Other agents may be working in this same checkout while you commit, and may have their own changes staged. A bare `git commit` takes everything in the index, so it sweeps their half-finished work into your commit (often a commit that does not build on its own). With paths, git commits just those files from the working tree and leaves everyone else's staged changes staged.

- It is per file: if another agent also edited a file you list, their edits to it go in too. Check `git diff -- <file>` first when unsure.
- For a rename or move, list both the old and the new path.
- Check `git show --stat HEAD` afterwards. If something foreign got in, `git reset --soft HEAD~1` (only before pushing) and commit again with paths.

## Checking UI visually

To see a UI change in the browser, use the **Storybook**: open `/campaign/ideas/storybook/<entryId>` on the Vite dev server (`vite-dev` in `.claude/launch.json`; the user may already have it running on port 5173). **No login is needed**: signed-out visitors get a standalone Storybook page at those URLs.

- Every Storybook control is a URL parameter, so link straight to the case: `/campaign/ideas/storybook/research-cards?node=mighty&pin=1` (one node, tooltips pinned open), `/campaign/ideas/storybook/resources?resource=water`.
- **Never create a throwaway preview page or entry file.** If the Storybook cannot show the case, extend the entry for that component (or add one) under `app/js/components/minionBattlesHomePage/Ideas/storybook/`; see its `AGENTS.md`.

## TypeScript

After adding new fields to interfaces or crossing an interface/class boundary, run:
```
npx tsc --noEmit
```
Vite's dev server does not surface TS errors at runtime — type gaps fail silently.

## Debugging behavior bugs

**Write a failing test first** before tracing code paths. Engine bugs show up as test failures. If the test passes, the engine is correct and the bug is in the BattleNet/UI layer. Deep static analysis of the engine is rarely the right first move for a "game isn't pausing" or "player can't act" report.

## Order-submission architecture

In the **live game**, player orders flow through:
```
BattlePhase (UI)
  → BattleSession.submitPlayerOrder
  → BattleNet.submitOrder          ← network layer; can defer, drop, or delay
  → session.applyRemoteOrders
  → engine.state.orderMgr.queueOrder
  → engine.tryResumeParallel
```

**Tests bypass BattleNet entirely** and call `engine.state.orderMgr.applyOrder` (or `queueOrder`) directly. A test that passes does not rule out BattleNet as the source of a live-game bug. When a behavior works in tests but not in the live game, check `BattleNet.submitOrder` first — it has several early-return paths (recovering, awaiting ack, client ahead of host heartbeat) that silently drop orders.
