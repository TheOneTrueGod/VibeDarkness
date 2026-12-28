# Project Notes for Claude

## Minion Battles: turn based first, real time in parity

Minion Battles also has an experimental real time mode (a lobby setting). **Turn based is the primary mode**: focus on making sure it works. Keep real time in parity with it, and if something you implement would behave differently in real time, **ask the user** how each mode should behave before building it. Read "Two modes" in `app/js/games/minion_battles/AGENTS.md`.

## Testing

Tests use **Vitest**, not Jest. Never use `npx jest` — it will fail.

After file create/save/delete, follow **`.cursor/rules/post-change-test-hook.mdc`**: `npm run lint:changed`, then the smallest named Vitest set. Decision tree: **`.cursor/skills/scoped-testing/SKILL.md`**.

Scripts:

- **`npm run test`** — unit project
- **`npm run test:sim`** — headless AbilityTest / sim project
- **`npm run test:all`** — both projects (full suite; CI / when the user asks)

A whole `test` or `test:all` run (or a bare `npx vitest run`) stops with an error unless you pass `-- --really-run-full`; the check is `scripts/fullSuiteGuard.ts`. If you hit it, name your test files instead; confirm only when the user asked for the full suite.

Vitest discovery lives in `vitest.workspace.ts` (unit + sim). Root `vite.config.ts` keeps shared `globals` / `environment` / `setupFiles` only.

## Committing

**Commit only your own files, by path:** `git commit -m "<message>" -- <file> <file> …` (paths after `--` mean `--only`). Never `git add` then a bare `git commit`.

Other agents may be working in this same checkout while you commit, and may have their own changes staged. A bare `git commit` takes everything in the index, so it sweeps their half-finished work into your commit (often a commit that does not build on its own). With paths, git commits just those files from the working tree and leaves everyone else's staged changes staged.

- It is per file: if another agent also edited a file you list, their edits to it go in too. Check `git diff -- <file>` first when unsure.
- For a rename or move, list both the old and the new path.
- Check `git show --stat HEAD` afterwards. If something foreign got in, `git reset --soft HEAD~1` (only before pushing) and commit again with paths.

## Debugging behavior bugs

**Write a failing test first** before tracing code paths. Engine bugs show up as test failures. If the test passes, the engine is correct and the bug is in the BattleNet/UI layer. Deep static analysis of the engine is rarely the right first move for a "game isn't pausing" or "player can't act" report.

## Live app debugging

Read **`.cursor/skills/playwright-e2e/SKILL.md`** when checking the running app (lobby, battle, or UI).

Log in with the helper account in `.env.playwright.local` only (`PLAYWRIGHT_USERNAME` / `PLAYWRIGHT_PASSWORD`). Those credentials are for local debugging, including browser login. Use no other account. Do not commit that file or copy the password into notes, chat, or source.

That account is a **Manager**, so it can open the Ability Test, Ideas (including the Storybook), Bestiary and Lobby Archive tabs. Use them for testing: the Storybook for visual components, the Bestiary for enemies and their abilities. See **campaign-home-tabs** ("Testing with the staff tabs").

The Storybook also opens **without logging in** (signed-out visitors get a standalone page at `/campaign/ideas/storybook/...`). Its controls are URL parameters, so a link opens the exact case (`/campaign/ideas/storybook/research-cards?node=mighty&pin=1`). Never build a throwaway preview page; extend the Storybook entry instead (`app/js/components/minionBattlesHomePage/Ideas/storybook/AGENTS.md`).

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

## Code style: no magic constants

Avoid bare numeric or string literals anywhere they carry domain meaning — especially in tests. Export named constants from the source of truth and import them at use sites.

```ts
// BAD — a test that breaks silently when the base value changes
return rt.maxUses === 6;

// GOOD — the assertion is self-documenting and tracks the source
import { SWORD_BASE_MAX_USES } from '.../0112Ability';
import { SWING_EXTRA_USES } from '.../abilityUses';
return rt.maxUses === SWORD_BASE_MAX_USES + SWING_EXTRA_USES;
```

This applies equally to source code: if the same number appears in two files, one of them should import it from the other. The goal is that when a value changes, the compiler (or a single grep) finds every affected site rather than silent test drift.


## Frontend: component root `data-classname`

When creating a React component, the top-level element it renders must have `data-classname="<ComponentName>"` as its **first** attribute/prop, matching the component's name. This lets anyone inspecting the DOM trace a piece of UI back to the component that renders it.

```tsx
function QuestSlotList({ rows }: Props) {
    return (
        <ul data-classname="QuestSlotList" className="flex flex-col gap-1">
            ...
        </ul>
    );
}
```

Apply this to new components and add it when you substantially edit an existing one; don't sweep-edit unrelated components just to add it.
