---
name: jp-implement-plan
description: "Executes a jp-plan plan file: the invoking agent is the orchestrator only. It runs every ready step in parallel workers (Sonnet 5.5 by default, Opus for steps the plan marks tricky), owns the plan file, checks each wave, and reports completion to the user. Workers implement exactly one step, touch only that step's files, and never spawn agents. Use when the user says /jp-implement-plan <path-to-plan>."
---

# jp-implement-plan

You are executing a plan file. The plan path was passed as an argument.

The plan file is the **only shared memory** between agents. Everything a worker needs must be in it. Workers run side by side in **one shared checkout**, so the rules below keep them out of each other's files.

There are two roles. The agent that receives `/jp-implement-plan` is the **Orchestrator**. Agents spawned with "Step N only" in their prompt are **Workers**.

## What counts as a checklist item

Only **top-level `- [ ]` items directly under a `### Step N` heading** are tracked. Nested bullets, tables, and code blocks are instructions for that item, not separate items.

## Step header fields

Each step may carry these lines under its heading (see the jp-plan skill):

- `Depends on:` `none` or a list of steps.
- `Model:` `sonnet` or `opus` (with a reason).
- `Files:` every file the step creates or edits.

**Older plans without these fields:** treat each step as depending on the step before it (a sequential chain), with `Model: sonnet`, and take its files from its "Files" / "Touches" line if there is one.

## Orchestrator role (default)

**You coordinate; you do not implement.** Fresh context per step is the point. You own the plan file, the waves, and the final report.

1. **Read the plan file** and parse every step: its items, `Depends on`, `Model` and `Files`. If the plan has an **Agent Instructions** section, it takes precedence over generic habits, but not over the rules below. If no unchecked items remain → **Completion**.

2. **Sanity-check the layout once.** If two steps that could run at the same time list the same file, or a dependency is missing or circular, treat the later step as depending on the earlier one and note that in the plan. Don't stop to ask unless the plan cannot be run at all.

3. **Cheap baseline (once, at start).** Note any known pre-existing failures to pass to every worker. Do **not** run a start-of-plan `--changed` baseline or full `npm run lint` / `npm run test:all` unless the plan's Agent Instructions say otherwise.

4. **Run in waves.** A step is **ready** when it has unchecked items, every step it depends on is fully checked, and none of its files is in a step that is running. Then:
   - Spawn **every ready step at once**, one worker per step, as parallel subagent calls in a single message (at most 4 at a time; queue the rest for the next wave). The final verification step runs alone, after everything else.
   - **Model:** the step's `Model` line. Sonnet 5.5 (`model: "sonnet"`) by default; Opus (`model: "opus"`) only when the step says `opus`. If your tool cannot choose a model, use the default.
   - Use a general-purpose subagent. Do not mark workers as background jobs you can forget (for example `run_in_background: true`): you must still be running when they report. If your tool reports workers by notification, wait for every worker in the wave before you do anything that depends on them, and never guess a worker's result.
   - Prompt exactly:

   > Read `.claude/skills/jp-implement-plan/SKILL.md` and follow the **Worker role** for the plan at `<plan path>`. You are handling **Step N only**. Your files: `<the step's Files list>`. Other workers are editing other files in this checkout at the same time: touch only your files, and do not edit the plan file. When Step N is done, stop and report; do not spawn agents. Pre-existing test failures you are not responsible for: `<list or "none">`.

5. **Record each report.** When a worker returns, write its results into the plan yourself: `- [ ]` → `- [x]` for each finished item with the worker's one-line summary under it, plus any surprises or notes it reported. You are the only one who edits the plan file, so parallel workers never collide on it.
   - If a worker returned a **question**, surface it to the user **verbatim** and stop starting new steps (let running workers finish and record them first).
   - If a worker touched files outside its list, check that it didn't clash with another step before going on.

6. **Check the wave.** Once no worker is running, run `npm run lint:changed` and `npx tsc --noEmit` once. If something is red, find the owning step from the file and send a fix worker for that step (same model, or Opus if a Sonnet worker already failed at it once). Spot-check that each step's claimed work exists.

7. **Repeat** from step 4 until every step except final verification is checked, then run the final verification step as its own worker (its `Model`, `sonnet` by default). Then → **Completion**.

**Fallback:** if no subagent tool is available, implement the ready steps yourself one at a time (Worker role, then record the result as the orchestrator), in dependency order, within the same turn. Do not ask the user to paste prompts between steps unless you are blocked.

## Worker role

You handle **exactly** the step named in your prompt. Never start another step. **Never spawn agents.** Other workers are running in the same checkout right now.

1. **Read the plan file:** Context, Agent Instructions, and your step in full. Read the code of the steps you depend on (they are done) rather than assuming it.

2. **Stay in your files.** Create or edit only the files in your step's `Files` list. If you truly need to change another file, don't: report it as a note (or a question, if you're blocked) and the orchestrator will handle it. **Do not edit the plan file**; the orchestrator records your results.

3. **Spot-check what you build on.** If a step you depend on is checked but its claimed work is missing, **stop and report** instead of building on it.

4. **Implement your items in order.** Apply relevant project skills as needed.

5. **Verify once:** run ESLint on your own files (`npx eslint <your files>`), plus `npx tsc --noEmit` when the step crosses interface boundaries. Only errors in your files are yours; others may come from workers still mid-edit. **Do not run Vitest** in a regular step: write the step's tests and list them. Only the final verification step runs tests (its listed files, then `npm run test:sim` if it says so) and fixes failures; listed pre-existing failures are not yours.

6. **Pause on ambiguity.** Return the question as your final output so the orchestrator can surface it.

7. **Commit only if asked** (user or plan `commitPerStep: true`). Commits are made by the orchestrator between waves, never by a parallel worker.

8. **Report and stop.** Your final output is for the orchestrator:
   - one line per checklist item: the item, then a one-line summary of what changed (or why it isn't done);
   - files you changed;
   - surprises, notes for later steps, and any question.

## Completion (orchestrator only)

When no unchecked items remain:

1. Run final verification: `npm run lint:changed`, then the final step's listed tests. Do **not** run `npm run test:all` at Completion. Run `npm run test:sim` only when the plan's final step says so.
2. Write a short completion note at the top of the plan (date + one-paragraph summary, including follow-ups).
3. **Report plan complete to the user** in this chat: automated results, anything still needing a human (e.g. browser checklist), and open questions.
4. If the plan designed or reworked a level, ask whether to run the bot playthrough and tune it (see **mission-playthroughs**). Do not run it unasked, even if an older plan lists it.
5. Ask whether to archive the plan (e.g. `done/` next to it); do not move or delete it unprompted.

## Rules

- **Only the orchestrator spawns.** Workers never spawn workers.
- **Only the orchestrator edits the plan file.** Workers report; the orchestrator records.
- **Parallel only on disjoint files.** Never run two steps that share a file at the same time.
- **Dependencies first.** A step starts only when every step it depends on is fully checked.
- **Sonnet by default.** Opus only for steps the plan marks `opus`, or to retry a step a Sonnet worker already failed.
- **Wait for every worker.** Never end the plan, or start dependent work, while a worker is still running.
- **Never modify checked items.** Only unchecked → checked (summary line beneath is fine).
- **Lint before tests.** Always lint before any Vitest run (not full `npm run lint` unless the plan says so).
- **Tests once, at the end.** Regular steps lint and typecheck only; the final verification step runs the plan's named test files once. Completion does not imply `test:all`.
- **Surprises go in the plan.** The orchestrator writes each worker's notes into the plan, not only into chat.
