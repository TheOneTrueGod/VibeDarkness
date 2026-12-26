# Tutorials

Guided step sequences shown to one player in a battle, or on a screen outside battle (`screen` trigger). UI only: they never touch the simulation, and every
player sees their own.

## Where things live

| Piece | File |
|-------|------|
| Types (`TutorialDef`, triggers, pointer targets, advance conditions) | `tutorialTypes.ts` |
| Pure rules (which tutorial to show, step advancing, progress) | `tutorialLogic.ts` |
| Content | `storylines/<Storyline>/tutorials.ts`, listed in `storylines/tutorialRegistry.ts` |
| Battle hook (pick, advance, save) | `ui/pages/battlePhase/useBattleTutorial.ts` |
| Panel + pointer overlay | `ui/components/tutorial/TutorialOverlay.tsx` (battle), `ScreenTutorialOverlay.tsx` (screens, DOM targets only); shared panel / pointer in `TutorialPanelParts.tsx` |
| Next / Skip + saving progress | `ui/components/tutorial/useTutorialRunner.ts` (used by both hooks) |
| Screen hook | `ui/components/tutorial/useScreenTutorial.ts`; content in `storylines/screenTutorials.ts` |

## Knowledge and progress

- Every tutorial names a `knowledgeKey`. One knowledge key carries zero, one or many tutorials
  (`tutorialsForKnowledge`).
- Progress is stored on the account: `knowledge[key].tutorials[tutorialId] = { step, done, updatedAt }`
  (`readTutorialProgress` in `app/js/accountKnowledge.ts`). No entry means not started; `done` means never
  show again. Removing the knowledge from an account (admin tools) resets its tutorials.
- The client saves through `POST /api/account/tutorial-progress`. The server accepts only keys in
  `backend/TutorialKnowledge.php`, which must match `PLAYER_RECORDABLE_KNOWLEDGE_KEYS` (every
  `type: 'tutorial'` knowledge; `app/js/tutorialKnowledgeSync.test.ts` checks this). New tutorial knowledge
  needs both entries.

## Adding a tutorial

1. Reuse a knowledge key, or add a `type: 'tutorial'` key to `accountKnowledge.ts` and `TutorialKnowledge.php`.
2. Write the `TutorialDef` in the storyline's `tutorials.ts` and list it in the storyline's export.
3. Pick a trigger: `battleStart` (one mission's opening turn) or `unitOnScreen` (any turn in any mission
   while a unit matching a `TutorialUnitFilter` — characterId, `minStackSize`, `hostile` — is visible on
   screen; enemies hidden in full darkness don't count). Use `unitOnScreen` to explain a unit or mechanic
   the first time the player meets it, wherever that is.
4. Steps point at things with `pointAt` (`unit` by a `TutorialUnitFilter`, `specialTile` by defId,
   `abilityCard` by ability ids, or any `hudAnchor`), and advance on a button (`next`) or a local order
   (`localOrder`, optionally requiring a move and/or specific abilities). A missing target just shows no
   pointer. Step text may use `{stackSize}` (the pointed unit's stack count; `formatTutorialStepText`).
   Live unit lookups (on screen, nearest, darkness) are in `tutorialUnits.ts`.

   A third trigger, `reactionPause`, fires while the local player is a waiter with `reactionPending`
   (`reactionPauseQuery.ts`). `requiresKnowledge` on a tutorial limits it to players holding another
   (e.g. systems) knowledge key, while progress stays under its own `tutorial` key.

   `localUnitGrabbed` fires while the local player's unit holds a `GrabbedBuff`, optionally only for one
   grab def (`grabDefId`; `tutorialGrab.ts`). Grabs are short, so pair it with `pauseGame: true` (Husk Grasp).

   `localUnitChained` fires while a live chain holds the local player's unit (`tutorialChain.ts`). A chain can
   start on any frame, so pair it with `pauseGame: true` (the Iron Warden's and the Jailor's shackle).

5. Options on a tutorial:
   - `pauseGame: true` holds this player's simulation (`GameState.localSimulationHold`, local only, never
     synced) while the tutorial is up and lets it start on any frame, not just on their turn (the hook polls
     every 50 ms for these). The game resumes on Next / Skip. Use it for mechanics that only appear mid-fight.
   - `TutorialUnitFilter.inJuggernautWindow` matches units whose juggernaut border is showing (same rule as
     the renderer). Combine with `unitOnScreen` for "first time you see X".
   - Step text: `\n` is a line break; `{Juggernaut}` renders the word in the juggernaut colour
     (`TUTORIAL_TEXT_TERM_COLORS`; add a term there and in `TutorialTextTerm`).
   - `hudAnchor` pointers: `bossCcArmour` is the boss CC protection circles / Exposed timer. The panel moves
     below its pointer target when they would overlap.
   - `panelPosition` on a step (battle only): `top` (default, top centre, moves below an overlapping target),
     `bottomCenter` or `bottomLeft` (14px from the battle display's edges). Place the panel near what the step
     points at; resource cost tutorials use `bottomCenter` for the card and `bottomLeft` for the resource rows.

## Resource cost tutorials

`abilityCostInHand` fires on the local player's turn, in any mission, while a card in their hand costs a
resource: its own cost or its `comboFollowUpCost` (`tutorialHand.ts`: `abilityCostResourceIds`,
`handCostResourceIds`). The `abilityCardCosting` pointer finds the first such card; every resource row on the
HUD registers a `resourceBar:<id>` anchor (`resourceBarHudAnchorId`). Build one per resource with
`defineResourceCostTutorial({ resourceId, howToGetMore })` (`resourceCostTutorial.ts`): step 1 points at the
card's cost badge, step 2 at the resource row with the "how to get more" line. Pass `steps` instead for a
resource that works differently (Momentum explains the combo toll). Content is in
`storylines/resourceCostTutorials.ts`, all under the `TutorialAbilityCosts` knowledge key. A new core whose cards
cost something gets its entry there; a resource with no entry (Movement Points, Ammo) gets no tutorial.

## Screen tutorials (outside battle)

A `screen` trigger names a `TutorialScreenId` (`tutorialTypes.ts`). It never matches in battle; the screen
itself calls `useScreenTutorial({ screen, enabled })` with `enabled` true while its situation holds, and
renders `ScreenTutorialOverlay`. Point steps at `hudAnchor`s the screen registers (`useHudAnchorRef`). The
panel sits above its target (below when there is no room) and the page stays clickable underneath.
Example: `prepKnownAbilities` on the Prepare screen (`PrepKnownAbilitiesTutorial.tsx`), shown while the
Known Abilities picker is up; anchors `prepFirstUnprepared` and `prepAbilitySlotBar`.

## Extending

- **New trigger:** add a variant to `TutorialTrigger` and a case in `triggerMatches`; feed the context it
  needs through `TutorialBattleContext`.
- **New advance condition:** add a `TutorialAdvance` and a `TutorialEvent` variant, handle it in
  `stepAdvancedBy`, and raise the event from `useBattleTutorial` (order events come from the
  `local_order_submitted` BattleSession event).
- **New pointer target:** add a `TutorialPointerTarget` variant and resolve it in `TutorialOverlay`'s
  `resolvePointer`. For DOM elements, register a `hudAnchors.ts` anchor rather than querying the DOM.

The hook checks triggers each time the player can act (their turn, with the objectives intro docked) and no
tutorial is up, shows at most one at a time and only while they can act, and never repeats a tutorial
within one battle mount (even before the account reload marks it done).
