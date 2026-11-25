# game/interaction/

Player-facing battle interaction: targeting tools and the **Interactive Targeting Session (ITS)** — local playahead for abilities with select `targetDef`s.

**Ended-early playahead:** an interrupt, fizzle or caster death of the preview cast does not rewind. The engine records `endedEarly` on `sequentialTargetingPreviewCast` from the `cast_ended_early` event, and the preview keeps playing. `getEndedEarlyPreviewStop` (`isITSPreviewComplete.ts`) decides when it stops for Done: caster dead, a frozen parallel pause, the caster able to act again (the normal order-pause predicate), or a frame cap after the interrupt. Until then cards are locked; only Undo (button or Esc) and Done work. At the stop the Undo rule decides, not Auto End (`shouldAutoCommitItsPreview`): if Undo is not allowed (`isItsUndoDisabled` / `ONLY_UNDO_AT_START`) the timeline auto-commits; if it is allowed, the player commits with Pass (button or Space) or Done. Commit sends the labels never picked as `missingSelectLabels`. The notice comes from the battle notice store (`ui/components/battleNotices.ts`), driven by `useInteractiveTargetingProgress`. History: lobby 3B8D37 made every retry identical when the old auto-rewind was used.

**Resume mode (missing-pick pause):** when a real-timeline cast reaches a select its order lacks, the owner is paused with `awaitingPickLabel` set. `InteractiveTargetingSession.beginResume` starts ITS from that pause (cursor up at once), and Done sends one `updateTargets` order; Pass (`handleWait`) sends `wait`, which fizzles the cast. Details and the saved-data-only rule: [`docs/interactive-sequential-targeting.md`](../../../../../../docs/interactive-sequential-targeting.md).

**Swap during a preview:** clicking another card while previewing (Undo allowed) rewinds to the mark with the quick `'swap'` reason and starts the new preview. `getItsSwapBlockReason` (`itsSwap.ts`) is the one predicate for the card row and `swapItsPreviewAbility`. `reset` rebuilds `PlayerInteractionManager`, so post-reset work continues on `session.getInteractionManager()` after `adoptOrderUiState`. Details: [`docs/interactive-sequential-targeting.md`](../../../../../../docs/interactive-sequential-targeting.md).

**Rewind view during a preview:** the cards show live state, but while a click would rewind they judge uses and costs at the ITS mark (`getRewindTargetUnit` / `getRewindUnusableCause` in `itsHandView.ts`, passed as `rewind` to `getAbilityDisabledReason`). Usable now but not at the mark is `unusable_at_rewind` (red use pips, "No Uses Before <ability>"); spent now but usable at the mark stays enabled. The swap check uses the same rule. Real decision frames (Combo / Entombed decision, reaction pause, missing-pick resume) judge live. Round progress is sent to the UI during previews too (`sessionEngineBinding.ts`).

**Combo auto-continue:** `followUpDefault` (`ConditionalCancelDef`) becomes `conditionalCancelFollowUp` on the paused cast, and `maybeAutoContinueCombo` starts the same ability's follow-up preview once per pause plane (memory on `InteractiveTargetingSession`). Pass in a follow-up preview (`isAtFollowUpPreview`) rewinds and continues the cast. Details: the doc above.

**ITS commit:** at commit time, `getCommitMode` returns `'in_place'` (keep the playahead state), `'plane'` (rewind only to the commit plane, the first dropped parallel pause, and form that pause as canon would) or `'rollback'` (restore the mark snapshot, with a rewind overlay). `wouldCommitInPlace` is a wrapper for `=== 'in_place'`. Host and non-host share the rules. Predicate and UX: [`docs/interactive-sequential-targeting.md`](../../../../../../docs/interactive-sequential-targeting.md). Plan that introduced commit-time in-place / rewind: [`docs/plans/done/sequential-targeting-rollback-ux.md`](../../../../../../docs/plans/done/sequential-targeting-rollback-ux.md).

| Path | Owns |
|------|------|
| `InteractiveTargetingSession.ts` | Preview lifecycle: begin / resolveTarget / reset / replay / commit |
| `selectTargetLookahead.ts` | Pre-tick select pause; deferred-first-select |
| `isITSPreviewComplete.ts` | Single predicate for preview Done (natural completion, conditional cancel, ended-early stop); auto-commit and missing-pick decision helpers |
| `ghostPlanRenderPolicy.ts` | Hold inbound peer ghost plans during local ITS; merge for render after rewind |
| `PlayerInteractionManager.ts` | Tool activation (skips upfront targeting when sequential flag is on) |
| `tools/` | `AbilityTargetingTool`, default / debug tools |
