---
name: jp-plan
description: Creates an implementation plan file that breaks work into numbered steps with checklist items, per-step file lists, dependencies, a parallel layout, a model choice per step, agent instructions, and high-level AbilityTest coverage, formatted for /jp-implement-plan to run as parallel workers under one orchestrator. Use when the user says /jp-plan or asks to turn a design or discussion into a plan file. If the user asks for a "plan", assume they mean a /jp-plan. If they ask for a "browser plan", use /jp-browser-plan instead (a prioritized report shown in the Ideas tab).
---
> **Plan vs browser plan:** "plan" means this skill (an executable plan in `docs/plans/`). A "browser plan" is a different thing: a prioritized P0/P1/P2 report shown in the Ideas tab. See the **jp-browser-plan** skill.

Save the plan file to `docs/plans/<kebab-name>.md` (not `app/js/games/minion_battles/PLANS/`, a legacy folder that no longer exists; all plans live under `docs/plans/`, finished ones in `docs/plans/done/`).

Create a plan file and break the work down into individual changes. Keep changes to a minimal number of files. Use a checklist item for each change so it can be checked off after verification. Only top-level `- [ ]` items directly under a `### Step N` heading count as checklist items; nested bullets are instructions for the item above.

## Split the work for parallel workers

`/jp-implement-plan` runs steps **in parallel** wherever the plan allows, each step in its own worker. Every worker shares one checkout and starts cold: it knows only the plan file and the repo. Design the steps so they can run side by side:

- **Disjoint files.** Two steps that may run at the same time must not touch the same file, including test files and docs. If two pieces of work need the same file, either put them in one step or make one depend on the other.
- **Contracts first.** When several steps need a shared type, interface, helper signature or def field, put it in an early, small step that the others depend on. Write the exact names and signatures into the plan so later workers code against them without seeing each other's work.
- **One test file per step.** Each step writes its tests in its own new test file (next to the code it tests), not in a large shared test file. If a shared harness is needed, a contracts step extracts it first.
- **Self-contained steps.** Each step says everything its worker needs: what to build, the names it must use, and where the code it depends on lives. A worker never reads another worker's chat, only the plan and the code.
- **Don't split for its own sake.** A change that genuinely has to land in one place stays one step. Aim for steps a single worker can finish in one sitting.

### Step header fields

Every `### Step N: <title>` is followed by these lines, before its checklist items:

```markdown
### Step 3: Commit modes
Depends on: Step 1, Step 2
Model: opus (cross-cutting commit ordering with network persistence; easy to get subtly wrong)
Files: `game/interaction/itsCommit.ts`, `game/sessionOrders.ts`, `game/interaction/itsCommit.planMode.test.ts` (new)
```

- **Depends on:** `none`, or the steps whose code this one builds on or whose files it touches. A step starts only after all of them are done.
- **Model:** `sonnet` (the default: Sonnet 5.5) or `opus` with a short reason. Choose `opus` only for a particularly tricky step: determinism or sync-sensitive engine changes, subtle ordering or concurrency, a refactor across many call sites, or a step where the design is still partly open and the worker must make judgement calls. Routine edits, new defs, UI wiring, tests against a clear spec, and docs are `sonnet`.
- **Files:** every file the step creates or edits. The orchestrator uses this list to avoid running two steps on the same file.

### Parallel layout section

After the steps, add a **Parallel layout** table that groups the steps into waves from their dependencies, so a reader can see at a glance what runs together:

```markdown
## Parallel layout

| Wave | Steps | Notes |
|------|-------|-------|
| 1 | Step 1 | Contracts: types and helper signatures |
| 2 | Steps 2, 3, 4 | Independent; disjoint files |
| 3 | Step 5 | Needs 2 and 4 |
| 4 | Step 6 | Final verification |
```

The table is a summary; `Depends on:` lines are what the runner follows. Make sure they agree, and that no two steps in a wave share a file.

## Agent Instructions section

Include an **Agent Instructions** section that says the plan is executed by `/jp-implement-plan`: the **invoking agent is the orchestrator only**. It runs ready steps in parallel workers (Sonnet 5.5 unless the step says `opus`), owns the plan file (it checks items off from the workers' reports), checks each wave, and reports completion to the user. Each worker implements exactly one step, edits only its step's files, **does not edit the plan file**, reports a one-line summary per item, and **stops without spawning agents**. Reference `.claude/skills/jp-implement-plan/SKILL.md` rather than restating its workflow, and list the project skills relevant to this plan.

## Verification cadence — tests run once, at the end

Plans were taking too long because every step re-ran test suites. Follow this split:

- **Per step:** write the step's test files, but **do not run Vitest**. Run only ESLint on the step's own files, plus `npx tsc --noEmit` when the step crosses interface boundaries (judging only errors in the step's files, since other workers may be mid-edit). Each step still ends with a `Verify:` line naming its test files; those are what the final step runs.
- **Between waves:** the orchestrator runs `npm run lint:changed` and `npx tsc --noEmit` once all running workers have stopped.
- **Final step:** one dedicated verification step at the end (depending on every other step) runs every test file the steps listed, once, then `npm run test:sim` when the plan needs a scenario run, and fixes failures (in the files of the step that owns them). Never `npm run test:all`. Include any manual browser checklist when needed.
- **No bot playthroughs in a plan** unless the user asked for them: no step plays a mission with bots or tunes numbers from it. When the plan designs or reworks a level, say in the plan that the orchestrator offers a run at completion (see **mission-playthroughs**).
- Say this in the plan's **Agent Instructions** so workers follow it.

## AbilityTest coverage

Consider what AbilityTests need to exist to cover the work. Keep them high level: they must run deterministically and quickly, and cover high-level features and systems, not low-level number checks. Think of them like E2E tests — powerful, but expensive, which is why they run once in the final verification step (via `npm run test:sim` when the plan says so), not per step.
