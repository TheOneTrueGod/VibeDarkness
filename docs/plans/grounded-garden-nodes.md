# Grounded garden nodes: Garden Heart nodes as standalone enemies

> **Completed 2026-12-03.** Garden Heart nodes can now be tethered to the ground, alone or in chains, with no Severance or other damage passed on. `growGroundedGardenTree` grows them, castle missions place them with `groundedNodeTrees`, and the new `castle_garden` preset stacks swarmlings at 2. Tag-based objective blocks (`noLivingUnitWithTag`, `unitsWithTagKilled`, `nearestUnitTag`) drive The Overgrown Garden's new "Clean up the garden (#/#)" objective, with 8 plants across the herb garden and orchard. 137 unit tests and 211 sim tests pass. Follow-ups: a manual playtest of the mission (not done), tuning the plant mix and spots, and syncing the stale `.cursor/skills/missions/SKILL.md` mirror.

Take the Garden Heart's node kinds (Thornspitter, Pod Mortar, Hive Gourd, Creeper, Gloam Lily) out of the boss fight so
lead-up missions can use them as ordinary enemies. A node, or a chain of nodes, can be **grounded**: its top node's Stem
is tethered to a fixed point on the ground instead of to the Heart. The Overgrown Garden is the first user: its
objective becomes "Clean up the garden (#/#)", with 8 plants scattered across the map and a "!" over the closest one.

## Design

Engine pieces (each reusable beyond this mission):

1. **Ground anchor on `nodeTree`.** A node with no parent can carry a `groundAnchor` (`{ x, y, stemDeath }`). Its Stem
   runs from that point to the node: drawn, leashed and walk-blocking like any other Stem. When the node dies the
   Stem breaks the same way a killed node's Stem breaks in the boss fight (`stemDeath: 'wither'`, default) or turns
   to Briar (`'briar'`). Children can hang off a grounded node exactly as they hang off the Heart, so chains work
   unchanged: `Bud -> Knot -> ground`.
2. **No pass-through damage.** Severance (a killed node costs its root health) is the only path where node damage
   reaches another unit. A grounded tree's top is a node whose def declares no `severance`, and `resolveNodeDeath`
   additionally never applies Severance when the tree's top is grounded. Nothing in a grounded tree passes damage on.
3. **Grounded tree grower.** `growGroundedGardenTree` grows any `GardenNodeSpec[]` layout from a ground point, sharing
   the spawn code with `growGardenTree` (which keeps its behaviour). It never touches the growth-phase battle variable,
   so Thorn Fans fires its default 2 fans.
4. **Tag-based objectives.** A new `UnitTag.GardenNode` on the five node kinds (not the Heart, not the Gourd's
   swarmlings and slimes). New mission building blocks keyed by tag: a `noLivingUnitWithTag` condition, a
   `unitsWithTagKilled` progress counter (total = tagged units seen, so missions need not hard-code it) and a
   `nearestUnitTag` objective-marker target (one "!" over the living tagged unit nearest the local hero; it moves on
   as that one dies or the hero walks).
5. **Castle mission wiring.** `CastleMissionConfig.groundedNodeTrees` spawns grounded trees at battle start, and a new
   `castle_garden` spawn preset is `castle_standard` with the per-round swarmling as a stack of 2 (wolves already come
   as stacks of 2).

Independence (item 2): nodes already wake on sight (`gardenNode` AI), cast their own abilities, and hop on their own
timer. The only Heart-relative piece is the hop point rule `betweenRootAndParty`, which reads the tree's root; for a
grounded tree the "root" point becomes the anchor, so hops stay between the anchor and the party within the leash.

Decisions taken (change in the plan if you disagree):
- The Overgrown Garden **drops its reach-the-exit objective**; cleaning up the garden is the only objective and wins
  the mission. Waves keep coming until then.
- A grounded node's Stem **withers** on death (what players see in the boss fight while the Heart can regrow), rather
  than leaving Briar. Each tree can opt into `'briar'`.
- "Closest" = closest to the **local** hero (each client draws its own marker), falling back to the party's first
  living hero.
- Plant mix (8): Herb garden: a Thornspitter, a Pod Mortar, and a chain Thornspitter -> Creeper -> ground. Orchard: a
  Gloam Lily, and a chain Thornspitter -> Pod Mortar -> Hive Gourd -> ground. That is 4 nodes per room, 8 in all,
  covering every kind, with a 2-long and a 3-long chain.

## Steps

### Step 1: Ground anchors on node trees
Depends on: none
Model: opus (cross-cutting change to tethers, the leash, death resolution, hop rules and serialization; determinism-sensitive)
Files: `app/js/games/minion_battles/game/units/components/nodeTree.ts`, `app/js/games/minion_battles/game/units/components/nodeTreeHooks.ts`, `app/js/games/minion_battles/game/tethers/tether.ts`, `app/js/games/minion_battles/game/units/components/burrowHopHooks.ts`, `app/js/games/minion_battles/game/GameRenderer/renderers/TetherRenderer.ts`, `app/js/games/minion_battles/game/units/components/nodeTreeGroundAnchor.test.ts` (new)

- [x] Add the ground anchor to `nodeTree.ts` with exactly this API (later steps code against it):
  ```ts
  /** What a grounded node's Stem does when the node dies. */
  export type GroundStemDeath = 'wither' | 'briar';
  export interface NodeGroundAnchor { x: number; y: number; stemDeath: GroundStemDeath }
  export interface AnchorNodeToGroundOptions { tetherMaxLength: number; stemDeath?: GroundStemDeath /* default 'wither' */ }
  /** Tether a parentless node to a fixed ground point. Throws if the unit already has a parent. */
  export function anchorNodeToGround(unit: Unit, at: { x: number; y: number }, options: AnchorNodeToGroundOptions): void;
  /** The node's ground anchor, or null. */
  export function getNodeGroundAnchor(unit: Unit): NodeGroundAnchor | null;
  /** The point a tree hangs from: the top node's ground anchor when grounded, else the top unit's position. */
  export function nodeTreeTopPoint(unit: Unit, getUnit: (id: string) => Unit | undefined): { x: number; y: number };
  ```
  - New state field `groundAnchor: NodeGroundAnchor | null` (create: null). `anchorNodeToGround` sets it and `tetherMaxLength`. `linkNodeChild` clears it (a node has one Stem up). `unlinkNodeChild` is unchanged.
  - Serialize as `nodeGroundAnchor: { x, y, stemDeath }` only when set; `fromJSON` validates the shape.
  - Update the file header ("Model" section) to describe grounded nodes and chains.
  - Done: API as specified; `groundAnchor` state, cleared by `linkNodeChild`, serialized as `nodeGroundAnchor` (fromJSON validates, stemDeath falls back to 'wither'); header updated.
- [x] `tether.ts`: `TetherSegment.parentId` becomes `string | null` (null = ground). `getTetherSegment` returns a segment from the anchor point for a grounded node (child alive and active). `isTetherStepBlocked`'s exemption still compares `seg.parentId === walker.id` (null never matches). Update the header.
  - Done: `parentId: string | null`; grounded segment from the anchor; header updated.
- [x] `TetherRenderer.ts`: draw a grounded Stem (no parent unit); visibility check uses the child only when `seg.parentId` is null.
  - Done: grounded Stems drawn; visibility uses the child only when parentId is null.
- [x] `nodeTreeHooks.ts`:
  - `applyLeash` clamps a grounded node to its anchor (no slack: the anchor never burrows).
  - `resolveNodeDeath`: the Stem's top end is the parent's position or the anchor. When the tree's top (`findNodeTreeRoot`) is grounded and this is not a dismissal, the Stem withers when the top's `stemDeath` is `'wither'`, else lays Briar. Generalize `addStemWitherEffect` to take a point, not a parent unit.
  - Severance is skipped whenever the tree's top is grounded (document it: "a grounded tree passes no damage on"). Regrowth opening is unchanged (only when the parent is the root unit).
  - Done: leash clamps to anchor; Stem top end = parent or anchor; grounded trees wither/briar per top's stemDeath; Severance skipped for grounded tops; wither effect takes a point.
- [x] `burrowHopHooks.ts`: `betweenRootAndParty` measures from `nodeTreeTopPoint` instead of the root unit; `hopKeepsTethers` keeps a grounded node within `tetherMaxLength` of its anchor; the reconnect path still needs a unit parent.
  - Done: `betweenRootAndParty` uses `nodeTreeTopPoint` (replaced private `nodeTreeRoot`); `hopKeepsTethers` respects the anchor leash; reconnect still needs a living parent unit.
- [x] Tests in `nodeTreeGroundAnchor.test.ts` (use the existing `nodeTree`/`gardenHeart` test helpers for building an engine; see `game/gardenHeart/gardenHeart.test.ts`): grounded segment exists and follows the anchor; a node moved past its leash is pulled back to the anchor; JSON round trip keeps the anchor; killing a grounded node removes the Stem and adds the wither effect (and lays Briar with `'briar'`); a chain Bud -> Knot -> ground: hitting and killing the Bud and the Knot changes no other unit's HP; killing the Knot leaves the Bud alive with no Stem; a hop target stays within the anchor's leash.
  - Done: tests for segment, throw/clear, leash, JSON, wither/briar, chain no-damage, hop within leash.
- Verify: `npx eslint` on the step's files; `npx tsc --noEmit` (judge only this step's files). Test file: `game/units/components/nodeTreeGroundAnchor.test.ts`.
- Notes: in a grounded tree a node whose parent is already dead has no Stem, so its death lays no Briar/wither (Heart trees unchanged). Killing a grounded top's last child calls `openNodeRegrowth`, which is a no-op without the component. `nodeTreeTopPoint` follows living parents only. Tests use `placeTargetDummy` units as nodes: check those first if HP/kill assertions fail. Pre-existing tsc errors outside this plan: card_defs 0001, 1103, 1704, 1705, windSlide.ts, teamPerception.test.ts.

### Step 2: Grow a grounded tree
Depends on: Step 1
Model: sonnet
Files: `app/js/games/minion_battles/game/gardenHeart/growGardenTree.ts`, `app/js/games/minion_battles/game/gardenHeart/growGroundedGardenTree.test.ts` (new)

- [x] Factor the per-node loop of `growGardenTree` into a private helper shared by both growers (spawn spec via `buildNodeSpawn`, nudge with `nearestPassablePoint`, `setNodeLayoutKey`). `growGardenTree`'s behaviour and signature do not change.
  - Done: private `spawnLayoutNode` shared by both growers; `growGardenTree` unchanged in signature and behaviour.
- [x] Add:
  ```ts
  export interface GrowGroundedGardenTreeOptions {
      /** Team of every node. Default 'enemy'. */
      teamId?: TeamId;
      /** How the top node's Stem breaks when it dies. Default 'wither'. */
      stemDeath?: GroundStemDeath;
      /** Turn the layout so 0 degrees points from the anchor at this spot. */
      faceToward?: { x: number; y: number };
  }
  /** Grow `layout` from a ground point: specs with `parent: null` are anchored to `anchor` (`anchorNodeToGround`), the rest link to their parent as in the Heart's tree. Never sets the growth-phase battle variable. */
  export function growGroundedGardenTree(ctx: GardenGrowContext, anchor: { x: number; y: number }, layout: readonly GardenNodeSpec[], options?: GrowGroundedGardenTreeOptions): Map<string, Unit>;
  ```
  - A top node with `distancePx: 0` stands on its anchor; its leash is `max(STEM_LEASH_PX, distance + CELL_SIZE)` like the Heart's nodes.
  - Update the file header to mention grounded trees.
  - Done: `growGroundedGardenTree` with the specified options; throws on a parent not earlier in the layout; never sets the growth-phase variable.
- [x] Tests in `growGroundedGardenTree.test.ts`: a 3-node chain grows with the right parent links and a grounded top; health scales with player count; the growth-phase battle variable stays unset; `growGardenTree` still grows phase 1 around a Heart (regression).
  - Done: 6 tests (chain links + grounded top, options honoured, bad parent throws, HP scaling, variable unset, Heart regression).
- Verify: `npx eslint` on the step's files; `npx tsc --noEmit` (this step's files). Test file: `game/gardenHeart/growGroundedGardenTree.test.ts`.
- Notes: the regression test builds a real `ENEMY_GARDEN_HEART` with `unitAITreeId: 'none'`; check that setup first if it fails.

### Step 3: Tag-based objective building blocks
Depends on: none
Model: sonnet
Files: `app/js/games/minion_battles/game/units/unitTag.ts`, `app/js/games/minion_battles/game/units/unit_defs/unitDef.ts`, `app/js/games/minion_battles/storylines/types.ts`, `app/js/games/minion_battles/game/triggers/missionConditions.ts`, `app/js/games/minion_battles/game/managers/ObjectiveManager.ts`, `app/js/games/minion_battles/ui/components/ObjectiveMarkerOverlay.tsx`, `app/js/games/minion_battles/game/managers/ObjectiveManager.unitTag.test.ts` (new)

- [x] `unitTag.ts`: add `GardenNode = 'gardenNode'` with a doc comment ("a Garden Heart node kind; objective and marker targeting"). `unitDef.ts`: add it to the `tags` of `thornspitter`, `pod_mortar`, `gloam_lily`, `hive_gourd`, `creeper` (not `garden_heart`, not `pod_seed`).
  - Done: `UnitTag.GardenNode` added; on thornspitter, pod_mortar, gloam_lily, hive_gourd, creeper (not garden_heart, pod_seed).
- [x] `storylines/types.ts`:
  - `VictoryConditionNoLivingUnitWithTag { type: 'noLivingUnitWithTag'; tag: UnitTag }`, added to `VictoryCondition`. Doc: true when no living unit carries the tag, so the tagged units must exist from battle start.
  - `ObjectiveUnitsWithTagKilledProgress { type: 'unitsWithTagKilled'; tag: UnitTag; total?: number }`, added to `ObjectiveProgress`. Without `total`, the denominator is the number of distinct tagged units seen so far (alive or dead).
  - Marker target `{ type: 'nearestUnitTag'; tag: UnitTag }` in `ObjectiveMarkerTarget`: one marker over the living tagged unit nearest the local hero.
  - Done: three new union members in `storylines/types.ts`.
- [x] `missionConditions.ts`: evaluate `noLivingUnitWithTag`. `ObjectiveManager.ts`: track seen and killed tagged unit ids per objective in `noteFallenTargets` (killed ids also come from units still in `units` this tick) and render `(killed/total)` in `labelWithProgress`. Grep for other `switch`/`if` chains over these unions (objective panel, mission tooling, serializers) and handle the new members.
  - Done: condition evaluated; ObjectiveManager tracks seen/killed tagged ids per objective, `seenTaggedUnitIds` added to snapshot toJSON/restore so the denominator survives checkpoints. No other union consumers needed changes.
- [x] `ObjectiveMarkerOverlay.tsx`: resolve `nearestUnitTag` to the living tagged unit nearest `engine.getLocalPlayerUnit()` (fallback: the first living player-controlled unit, then the first tagged unit); one marker slot.
  - Done: `nearestUnitTag` resolves to nearest to local hero, falls back to first living player unit, then first tagged unit; `[]` when none alive.
- [x] Tests in `ObjectiveManager.unitTag.test.ts`: label goes `(0/3)` -> `(1/3)` as tagged units die; the condition is false while one lives and true after; `resolveObjectiveMarkerPoints` picks the nearest tagged unit and moves on when it dies.
  - Done: 3 tests (label/complete, fixed total + JSON round trip, marker nearest + moves on).
- Verify: `npx eslint` on the step's files; `npx tsc --noEmit` (this step's files). Test file: `game/managers/ObjectiveManager.unitTag.test.ts`.
- Notes: `noLivingUnitWithTag` is true when no tagged unit exists (trees must spawn in `initializeGameState`); with no `total` and nothing seen the label shows `(0/0)`.

### Step 4: Castle mission wiring: grounded trees and the garden preset
Depends on: Step 2
Model: sonnet
Files: `app/js/games/minion_battles/storylines/WorldOfDarkness/missions/castle/castleMission.ts`, `app/js/games/minion_battles/storylines/WorldOfDarkness/missions/castle/castleSpawnPresets.ts`, `app/js/games/minion_battles/storylines/WorldOfDarkness/missions/castle/castleMission.groundedTrees.test.ts` (new)

- [x] `castleSpawnPresets.ts`: `roadDarknessWave(opts: { swarmlingStackSize?: number } = {})` (default unchanged: a lone swarmling). Add preset id `'castle_garden'`: `castle_standard`'s waves and opening, with the road wave's swarmling as a stack of `SWARMLING_STACK_SIZE` (wolves stay at `WOLF_STACK_SIZE`, 2). Doc comment on the preset.
  - Done: `roadDarknessWave({ swarmlingStackSize })` (default lone swarmling); `castle_garden` preset = `castle_standard` with the swarmling stacked at 2.
- [x] `castleMission.ts`: add to `CastleMissionConfig`:
  ```ts
  export interface CastleGroundedNodeTreeSpec {
      /** Where the tree is rooted (segment-local POI ref with `room`, like every other castle cell). */
      at: CastlePoiRef;
      /** The tree, as in the Garden Heart's layouts; `parent: null` nodes are tethered to the ground at `at`. */
      layout: readonly GardenNodeSpec[];
      stemDeath?: GroundStemDeath;
  }
  /** Garden nodes rooted in the ground, grown at battle start (`growGroundedGardenTree`). */
  groundedNodeTrees?: readonly CastleGroundedNodeTreeSpec[];
  ```
  Resolve each `at` with `castlePoiCell` in the constructor (fail fast on a bad room) and grow them in `initializeGameState` after `super.initializeGameState` and before `bossSetup.onMissionStart`, at `cellCentre(cell)`, facing the party's entry cell. Document it in the file header list.
  - Done: `CastleGroundedNodeTreeSpec` and `groundedNodeTrees`; `at` resolved in the constructor (bad room throws); grown in `initializeGameState` after super, before `onMissionStart`, facing the entry.
- [x] Tests in `castleMission.groundedTrees.test.ts`: a castle mission with two grounded trees spawns the right number of `GardenNode`-tagged units with grounded tops at battle start (use the castle mission test harness in `castleMission.test.ts`/`gardenHeartMission.test.ts`); `castle_garden`'s per-round wave has `stackSize: 2` for both the wolf and the swarmling entries; `castle_standard` is unchanged.
  - Done: tests for 3 GardenNode units (2 grounded tops), bad room throws, `castle_garden` stacks, `castle_standard` unchanged.
- Verify: `npx eslint` on the step's files; `npx tsc --noEmit` (this step's files). Test file: `storylines/WorldOfDarkness/missions/castle/castleMission.groundedTrees.test.ts`.
- Notes: names match the Step 7 docs. The test roots trees at `61_47_crossing` and two columns east (passability not hand-checked). Grown units are found by `UnitTag.GardenNode`, relying on tags flowing through `baseSpawn`.

### Step 5: The Overgrown Garden: clean up the garden
Depends on: Step 3, Step 4
Model: sonnet
Files: `app/js/games/minion_battles/storylines/WorldOfDarkness/missions/019_overgrown_garden.ts`, `app/js/storylines/worldOfDarkness/chapter3.script.ts`, `app/js/games/minion_battles/storylines/WorldOfDarkness/missions/castlePath.test.ts`, `app/js/games/minion_battles/storylines/WorldOfDarkness/missions/019_overgrown_garden.test.ts` (new)

- [x] Script: in `chapter3Scripts.overgrown_garden.objectives`, replace `reach_exit` with `clean_up: 'Clean up the garden'` (the counter is appended by `progress`). Check nothing else reads `overgrown_garden.objectives.reach_exit`.
  - Done: `reach_exit` replaced by `clean_up: 'Clean up the garden'`; no other reader.
- [x] Mission: drop `exit`/`exitLabel`; `spawnPreset: 'castle_garden'`; one objective:
  ```ts
  {
      id: 'clean_up_garden',
      objectiveType: ObjectiveType.KillTarget,
      label: SCRIPT.objectives.clean_up,
      toComplete: { type: 'noLivingUnitWithTag', tag: UnitTag.GardenNode },
      progress: { type: 'unitsWithTagKilled', tag: UnitTag.GardenNode },
      showObjectiveMarker: { enable: true, target: { type: 'nearestUnitTag', tag: UnitTag.GardenNode }, showOffscreen: true },
  }
  ```
  - Done: no exit, `castle_garden`, single `clean_up_garden` objective; header updated; exports `OVERGROWN_GARDEN_CLEAN_UP_OBJECTIVE_ID` and `OVERGROWN_GARDEN_TREES`.
- [x] Scatter the 8 plants with `groundedNodeTrees` (mix in the Design section): read the tile maps of `MapSegments/castle/62_48_herb_garden.ts` and `63_48_orchard.ts` and pick open, reachable cells (not wall, water or hedge), at least 8 tiles from the entry, spread over both rooms, with room around each chain for its Buds (`3 * CELL_SIZE` apart in the layout). Name the spots as constants with a comment each. Update the mission's header comment (objective, plants, preset; the exit is gone).
  - Done: Herb garden: Thornspitter (11,5), Pod Mortar (16,11), Thornspitter->Creeper chain (6,3). Orchard: Gloam Lily (5,10), Thornspitter->Pod Mortar->Hive Gourd chain (17,15). All open ground, 8+ tiles from entry (2,14).
- [x] `castlePath.test.ts`: move the Overgrown Garden out of `WALKS` (it has no exit now) and adjust any cadence/exit assertions that listed it; keep the garden-branch ordering test.
  - Done: removed from `WALKS`; other tests that list the mission untouched.
- [x] Tests in `019_overgrown_garden.test.ts`: at battle start 8 `GardenNode` units exist, every top node is grounded, all on passable ground; the objective label reads `Clean up the garden (0/8)` and is incomplete; killing every node completes it and the victory check passes; the mission's per-round wave stacks wolves and swarmlings at 2. Test behaviour, not story text (see memory note "test functionality, not content": read the label from `SCRIPT`, do not hard-code it).
  - Done: 8 nodes on passable ground, label `(0/8)`, marker resolves, 8/8 completes and victory conditions pass, stacks of 2.
- Verify: `npx eslint` on the step's files; `npx tsc --noEmit` (this step's files). Test files: `storylines/WorldOfDarkness/missions/019_overgrown_garden.test.ts`, `storylines/WorldOfDarkness/missions/castlePath.test.ts`.
- Notes: a passable-ground failure most likely comes from the nudge or the chain buds' angle. The victory test checks `victoryCheck` conditions via `isObjectiveCompleted`, not the level event.

### Step 6: AbilityTest scenarios for standalone nodes
Depends on: Step 2
Model: sonnet
Files: `app/js/games/minion_battles/testing/scenarios/general/gardenNodesStandalone.ts` (new), `app/js/games/minion_battles/testing/scenarios/registry.ts`

- [x] Follow `.claude/skills/ability-tests/SKILL.md` and the shape of `testing/scenarios/general/gardenHeart.ts`. Grow nodes with `growGroundedGardenTree` on a small open map with one hero; no Garden Heart anywhere. Three high-level, deterministic, short scenarios:
  - **Lone Thornspitter:** a grounded Thornspitter wakes when the hero comes into sight, casts Thorn Fans, and hops at least once while staying within its leash of the anchor.
  - **Grounded chain:** Thornspitter -> Pod Mortar -> ground. Killing the Thornspitter opens the Mortar's Shell (it takes full damage after); killing the Mortar leaves no live Stem; no other unit's HP changed from either kill.
  - **Lone Hive Gourd:** a grounded Hive Gourd births a swarmling within its interval.
  - Done: `garden_node_lone_thornspitter`, `garden_node_grounded_chain` (grounded Pod Mortar top, Thornspitter Bud), `garden_node_lone_hive_gourd`; section 'Garden Nodes'.
- [x] Register them in `registry.ts`.
  - Done: registered after the Garden Heart scenarios, plus a `garden-nodes` entry in `GENERAL_GROUP_ORDER`.
- Verify: `npx eslint` on the step's files; `npx tsc --noEmit` (this step's files). Run by the final step via `npm run test:sim`.
- Notes: the chain scenario's first hit relies on the Shell working on a grounded top. Thornspitter scenario timing (hop 5-7 s + ~1.5 s burrow, 12 s limit) is an estimate. Hero HP raised to 9999 in the Thornspitter and Gourd scenarios.

### Step 7: Docs
Depends on: Step 3, Step 4
Model: sonnet
Files: `app/js/games/minion_battles/storylines/WorldOfDarkness/missions/castle/AGENTS.md`, `.claude/skills/missions/SKILL.md`

- [x] Castle `AGENTS.md`: `groundedNodeTrees` (grounded Garden nodes as lead-up enemies, chains, no Severance) and the `castle_garden` preset.
  - Done: "Grounded Garden nodes (`groundedNodeTrees`)" and `castle_garden` paragraphs added.
- [x] `missions` skill: the tag building blocks (`noLivingUnitWithTag`, `unitsWithTagKilled` with the seen-count total, `nearestUnitTag` marker) with a short example. If `.cursor/skills/missions/SKILL.md` mirrors it, note that in the final report instead of editing it (not in this step's files).
  - Done: "Tag-based objectives" bullet with the clean-up snippet. `.cursor/skills/missions/SKILL.md` is an older, diverged mirror and was not edited.
- Verify: none (docs only).
- Notes: re-check the docs' names (`groundedNodeTrees`, `castle_garden`, `SWARMLING_STACK_SIZE`) against Step 4's code.

### Step 8: Final verification
Depends on: Step 1, Step 2, Step 3, Step 4, Step 5, Step 6, Step 7
Model: sonnet
Files: any file of an earlier step, only to fix a failure that step owns

- [x] `npx tsc --noEmit` clean; `npm run lint:changed` clean.
  - Done: tsc shows only the pre-existing errors; `lint:changed` clean (83 files).
- [x] Run once: `npx vitest run --project unit game/units/components/nodeTreeGroundAnchor.test.ts game/gardenHeart/growGroundedGardenTree.test.ts game/managers/ObjectiveManager.unitTag.test.ts storylines/WorldOfDarkness/missions/castle/castleMission.groundedTrees.test.ts storylines/WorldOfDarkness/missions/019_overgrown_garden.test.ts storylines/WorldOfDarkness/missions/castlePath.test.ts game/gardenHeart/gardenHeart.test.ts storylines/WorldOfDarkness/missions/castle/gardenHeartMission.test.ts storylines/WorldOfDarkness/missions/castle/castleMission.test.ts` (paths relative to `app/js/games/minion_battles/`). `gardenHeart.test.ts` and `gardenHeartMission.test.ts` are the regression guard for the boss fight.
  - Done: 9/9 files, 137/137 tests pass, including the Garden Heart and castle mission regression tests.
- [x] `npm run test:sim` (the new scenarios and the existing Garden Heart scenarios).
  - Done: `npm run test:sim` 2/2 files, 211/211 tests, including the three new garden-node scenarios.
- [x] Manual browser check (optional, report if skipped): host The Overgrown Garden as admin; the objective reads "Clean up the garden (0/8)", one yellow "!" sits on the nearest plant and moves on when it dies, grounded Stems draw from the ground, chains hold together, and the counter reaches 8/8 and wins.
  - Skipped: manual browser check not run.

## Parallel layout

| Wave | Steps | Notes |
|------|-------|-------|
| 1 | Steps 1, 3 | Ground anchor contract (opus) and tag objective blocks; disjoint files |
| 2 | Steps 2, 7 | Grower needs Step 1; docs need the names from 3 (and 4's, fixed in this plan) |
| 3 | Steps 4, 6 | Castle wiring and AbilityTest scenarios both need Step 2 |
| 4 | Step 5 | The mission needs 3 and 4 |
| 5 | Step 8 | Final verification |

## Agent Instructions

This plan is executed by `/jp-implement-plan` (`.claude/skills/jp-implement-plan/SKILL.md`). The invoking agent is the
**orchestrator only**: it runs ready steps in parallel workers (Sonnet 5.5 unless the step says `opus`), owns this plan
file (it checks items off from the workers' reports), runs `npm run lint:changed` and `npx tsc --noEmit` between waves
once all running workers have stopped, and reports completion to the user.

Each **worker** implements exactly one step, edits only that step's `Files:`, does **not** edit this plan file, reports
a one-line summary per checklist item, and stops without spawning agents.

Verification cadence: workers write their step's tests but **do not run Vitest**. Per step, run ESLint on the step's
own files, plus `npx tsc --noEmit` when the step crosses interface boundaries (judge only errors in your own files;
other workers may be mid-edit). Every test listed under a step's `Verify:` line runs once, in Step 8. Never run
`npm run test:all`. Tests use Vitest, never Jest.

Engine rule: read "Build the engine, not the feature" in `app/js/games/minion_battles/AGENTS.md`. Nothing in the
engine pieces (Steps 1-3) may name the Overgrown Garden; the mission is only data on top.

Relevant project skills: `working-on-minion-battles`, `game-engine`, `game-object-def-pattern` (new state round-trips
JSON), `working-on-ai-controllers` (the `gardenNode` tree), `missions`, `modifying-spawn-definitions`, `map-segments`,
`ability-tests`, `scoped-testing`. Design background for the Garden Heart: `docs/plans/garden-heart-and-reactions.md`
and `docs/plans/garden-heart-bared-regrowth.md`.
