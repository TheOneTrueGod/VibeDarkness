> **Completed 2026-12-15.** The Snapjaw (Twin-jaw fly-trap garden node, unit `snapjaw`, ability 1610 Snap Bite) is built on reusable engine pieces:
> - a deliberate leash stretch on `nodeTree`;
> - `StretchLeash` / `ReelToLeash` cast behaviours;
> - `ChargeAttack` options: `hitRule`, `stopOnFirstHit`, `latchSeconds`, `reelToLeashSeconds`, `trackTarget: 'nearestInRange'`, `preciseAim`;
> - plant cast poses, with the vine ending at a stalk;
> - the `flytrap` plant form and a Storybook Plant forms card.
>
> Lint, tsc, 14 unit files (182 tests) and the garden/charge sim scenarios (27) are green, and the Storybook check passed. Follow-ups: place the Snapjaw in a garden tree layout or mission (it is in no phase table yet); during latch and reel the head faces the AI target, not the bite direction.

# Snapjaw: the Twin jaw fly-trap garden node

## Goal

A new Garden Heart node kind, the **Snapjaw** (unit id `snapjaw`), with one ability, **Snap Bite** (`1610`). Approved artbook (chat, 2026-12-15): Twin jaw head.

- It never walks. Its head turns to face its target, its jaws open slowly over **2 s** (the windup), then it **charges up to 200 px** (twice the boar's 100 px) at the **nearest unit it may hit in range** when the jaws are ready.
- It stops on the **first unit it bites**, **stays there 1 s** (the latch), then its Stem **reels it back inside its leash** (0.5 s), then a short cooldown and it gapes again.
- Its leash is **short**: 2 tiles past the spot it grew at, so the reel is a real yank back.
- The head's **stalk is the end of the Stem vine**: the vine is drawn to the stalk tip (behind the head, opposite its facing) and comes in lined up with the stalk, bending round the node when the target is to the side or behind.
- Its bite is **Wild** (`GARDEN_WILD_HIT_RULE`): it hits everything except plant kin.

## Engine framing (build the engine, not the feature)

Everything is a reusable piece; the Snapjaw is the first user:

1. **Charge hit rule + stop on first hit** (`ChargeBehaviour.withHitRule`, `withStopOnFirstHit`; `ThickLineHitbox` takes an optional `HitRule`). Any charge can be Wild, and any charge can stop at the first unit it touches.
2. **Deliberate leash stretch** on the `nodeTree` component (`stretchNodeLeash` / `releaseNodeLeashStretch`), separate from the burrow `leashSlackPx` (which clears itself as soon as the node is back inside its leash, so it cannot hold a deliberate reach).
3. **Per-kind leash** (`NodeTreeOptions.leashBeyondSpotPx`), read by the garden grower.
4. **Two cast behaviours**: `CastBehaviours.StretchLeash` and `CastBehaviours.ReelToLeash`. Any tethered unit can lunge past its leash and be reeled back.
5. **`ChargeAttack` options**: `hitRule`, `stopOnFirstHit`, `latchSeconds`, `reelToLeashSeconds`, `trackTarget: 'nearestInRange'`.
6. **Plant-form cast pose and facing**: `PlantFormLook.castPose` (which timing the unit's cast is in and how far through the windup it is), a charging plant faces along its charge, and `PlantFormDef.stemJoin` ends the vine at a stalk tip.

## Decisions (defaults agreed in chat)

1. **Pull-back target:** the edge of the leash (`tetherMaxLength`), not the spot it started from. Nothing happens if the bite ended inside the leash.
2. **Numbers** (all `const`s in `gardenHeartConstants.ts`): gape 2 s, lunge 0.3 s, range 200 px, latch 1 s, reel 0.5 s, cooldown 1 s, damage 8, HP 45, leash 2 tiles past its spot.
3. **One bite, no grab.** It damages the first unit it touches and stops there.
4. **Retarget:** while gaping, it keeps re-aiming at the nearest unit in range that it may hit; when none is in range it keeps its last aim and bites that way.
5. **Turning is render-only**, through the existing eased plant aim (`easePlantAim`). The gameplay direction is the charge direction.
6. **Burrow hop is unchanged** (`GARDEN_NODE_HOP`). The gardenNode AI already holds casts while a hop is due, and hops wait for a cast in progress.
7. **Not in any tree layout yet.** The kind is added to `GardenNodeKind` so a layout can use it. Placing it in the Heart's phases or the castle missions is a follow-up for the user to decide.
8. **Vine walk-blocking** still uses the straight line to the node centre (`tether.ts`); only the drawing bends to the stalk tip. The difference is about one stalk length.

## Steps

### Step 1: Contracts: constants, plant-form types, node look helper
Depends on: none
Model: sonnet
Files: `app/js/games/minion_battles/card_defs/16_enemy_garden_heart/gardenHeartConstants.ts`, `app/js/games/minion_battles/game/units/unitRenderOptions.ts`

- [x] Add Snapjaw constants to `gardenHeartConstants.ts`
  - Done: ids, the ten tuning constants, header list updated; `gardenNodeLook(form, extra = {})`.
  - `export const SNAPJAW_ID = 'snapjaw';` next to the other unit ids, and `export const SNAP_BITE_ABILITY_ID = \`${GROUP}10\`;` next to the ability ids.
  - Tuning, each with a one-line doc comment: `SNAP_BITE_GAPE_SEC = 2`, `SNAP_BITE_LUNGE_SEC = 0.3`, `SNAP_BITE_RANGE_PX = 200`, `SNAP_BITE_LATCH_SEC = 1`, `SNAP_BITE_REEL_SEC = 0.5`, `SNAP_BITE_COOLDOWN_SEC = 1`, `SNAP_BITE_DAMAGE = 8`, `SNAPJAW_HP = 45`, `SNAPJAW_LEASH_BEYOND_SPOT_PX = 2 * CELL_SIZE`, `SNAPJAW_STEM_JOIN = 16` (art units behind the head's centre where the vine meets the stalk).
  - Add the Snapjaw to the file header's list of node kinds.
  - Change `gardenNodeLook(form: PlantFormId)` to `gardenNodeLook(form: PlantFormId, extra: Omit<PlantFormDef, 'form'> = {})`, returning `{ ...GARDEN_NODE_RENDER_OPTIONS, plantForm: { form, ...extra } }`. Existing callers are unchanged.
- [x] Add the plant-form contracts to `unitRenderOptions.ts`
  - Done: `'flytrap'`, `stemJoin`, `PlantCastPose`, `castPose: null` in `resolvePlantForm`.
  - `PlantFormId` gains `'flytrap'`. Document it in the comment above: "a two-lobed fly-trap head with interlocking teeth that turns to its aim; its jaws open over its cast's windup, stay wide through the lunge and shut after".
  - `PlantFormDef` gains `stemJoin?: number`: "art units behind the head's centre (opposite its aim) where the Stem vine ends; the head's stalk runs from there. Unset: the vine ends at the unit's centre."
  - New exported type:
    ```ts
    /** Where a plant's cast is, for its painter (`PlantFormLook.castPose`). */
    export interface PlantCastPose {
        /** Id of the timing interval the cast is in now (e.g. 'lunge', 'latch'). */
        timingId: string;
        phase: 'windup' | 'active' | 'cooldown';
        /** 0-1: how far through the cast's windup (elapsed / end of the last Windup interval); 1 once past it. */
        windupProgress: number;
    }
    ```
  - `PlantFormLook` gains `castPose: PlantCastPose | null` ("null when the unit is not casting"). In `resolvePlantForm`, return `castPose: null` for now; Step 7 fills it in.
  - Verify: `npx eslint` on both files; `npx tsc --noEmit` (fix only errors in these two files, plus any `PlantFormLook` object literal in tests that now lacks `castPose`; if one exists outside these files, list it in your report instead of editing it).

**Step 1 notes:** no other `PlantFormLook` literal existed. Step 8's hand-built looks must include `castPose`.

### Step 2: Node-tree leash stretch and per-kind leash
Depends on: none
Model: opus (serialized leash state that runs every tick on every client; must round-trip and must not break the burrow slack rules)
Files: `app/js/games/minion_battles/game/units/components/nodeTree.ts`, `app/js/games/minion_battles/game/units/components/nodeTreeHooks.ts`, `app/js/games/minion_battles/game/gardenHeart/growGardenTree.ts`, `app/js/games/minion_battles/game/units/components/nodeTreeLeashStretch.test.ts` (new)

- [x] Add the leash stretch state and API to `nodeTree.ts`
  - Done: `leashStretchPx` (serialized `nodeLeashStretch`), effective length = max(leash, slack, stretch), stretch/set/release/get + `setNodeTetherMaxLength`, `leashBeyondSpotPx`; `anchorNodeToGround` also clears the stretch.
  - `NodeTreeState.leashStretchPx: number | null`: "A cast is deliberately stretching the Stem past its leash (`stretchNodeLeash`), up to this length, or null. Unlike `leashSlackPx` it is not cleared when the node comes back inside its leash; the cast releases it (`releaseNodeLeashStretch`). Safety net: the leash tick releases it when the unit has no active cast." Default `null` in `create`, serialized as `nodeLeashStretch` (only when non-null) in `toJSON`/`fromJSON`, like `nodeLeashSlack`.
  - `effectiveLeashLength` takes `Pick<NodeTreeState, 'tetherMaxLength' | 'leashSlackPx' | 'leashStretchPx'>` and returns `Math.max(tetherMaxLength, leashSlackPx ?? 0, leashStretchPx ?? 0)`. Fix every caller (`tether.ts` passes the whole state, so it should need nothing; check with tsc).
  - Exported API:
    - `stretchNodeLeash(unit: Unit, lengthPx: number): void`: no-op when the unit has no tether (`tetherMaxLength === null`); otherwise sets `leashStretchPx = Math.max(leashStretchPx ?? 0, lengthPx)`.
    - `setNodeLeashStretch(unit: Unit, lengthPx: number): void`: sets it exactly, which may shorten it (the reel uses this); no-op with no tether.
    - `releaseNodeLeashStretch(unit: Unit): void`: sets it to null.
    - `getNodeLeashStretch(unit: Unit): number | null`.
    - `setNodeTetherMaxLength(unit: Unit, lengthPx: number): void`: changes an existing tether's leash (no-op with no tether).
  - `NodeTreeOptions.leashBeyondSpotPx?: number`: "For growers (`growGardenTree`): this kind's own leash, measured past the spot it grows at: leash = distance from its parent (or ground anchor) to that spot + this. Unset: the grower's default."
  - Document the stretch in the file header's Model list.
- [x] Add the safety net to the leash tick in `nodeTreeHooks.ts`
  - Done: `applyLeash` releases the stretch when the unit has no active cast, then clamps the same tick; slack rules unchanged.
  - In `applyLeash`, before the clamp: if `state.leashStretchPx !== null && child.activeAbilities.length === 0`, release it (the cast that stretched it is gone, so the clamp snaps the node back this tick). Otherwise a stretch counts through `effectiveLeashLength`. The burrow-slack rules stay as they are.
  - Update the header bullet for `tick`.
- [x] Use the per-kind leash in `growGardenTree.ts`
  - Done: `spawnLayoutNode` sets leash = spot distance + `leashBeyondSpotPx` when declared; grounded nodes go through the same path.
  - In `spawnLayoutNode`, after the unit is spawned and linked or anchored: `const own = nodeTreeOptionsOf(unit)?.leashBeyondSpotPx; if (own !== undefined) setNodeTetherMaxLength(unit, Math.hypot(at.x - from.x, at.y - from.y) + own);`. Kinds without it keep `Math.max(STEM_LEASH_PX, distance + CELL_SIZE)`. Check that the grounded path (`growGroundedGardenTree`) goes through the same function, so a grounded node with distance 0 gets a 2-tile leash.
- [x] Tests in `nodeTreeLeashStretch.test.ts`
  - Done: 9 cases (stretch vs clamp, safety net, round-trip, slack unchanged, setter, grower with a temporarily patched creeper def).
  - With a stretch, a child past its `tetherMaxLength` but inside the stretch is not clamped while it has an active cast (push any `ActiveAbility`-shaped entry onto `activeAbilities`, or use a real ability; follow existing `nodeTree.test.ts` / `nodeTreeGroundAnchor.test.ts` setup).
  - With no active cast, the stretch is released and the child is clamped back to the leash.
  - `toJSON`/`fromJSON` round-trips `leashStretchPx`.
  - The burrow slack still behaves as before (one case: slack clears once the child is back inside).
  - A unit def whose `nodeTree` options set `leashBeyondSpotPx` grows with leash = spot distance + that value. Use a test-registered or existing def; if none exists before Step 6 lands, test `setNodeTetherMaxLength` directly and leave the grower case to Step 9's scenario.
  - Verify: `npx eslint` on the step's files; `npx tsc --noEmit` (judge only this step's files). Test file: `game/units/components/nodeTreeLeashStretch.test.ts`.

**Step 2 notes:** the safety net fires whenever `activeAbilities` is empty, so `ReelToLeash` must end exactly at the leash edge on its last tick. Burrow hops (`hopKeepsTethers`) read the plain `tetherMaxLength` and ignore a stretch.

### Step 3: Charge hit rule and stop on first hit
Depends on: none
Model: sonnet
Files: `app/js/games/minion_battles/hitboxes/ThickLineHitbox.ts`, `app/js/games/minion_battles/abilities/CastBehaviours/ChargeBehaviour.ts`, `app/js/games/minion_battles/abilities/CastBehaviours/ChargeBehaviour.hitRule.test.ts` (new)

- [x] `ThickLineHitbox.getUnitsInHitbox(engine, caster, x0, y0, x1, y1, lineThickness, hitRule?: HitRule)`: when `hitRule` is given, filter with `canHit(hitRule, caster.teamId, unit)` (from `game/hitRule.ts`) instead of `areEnemies`. With no rule, nothing changes. Mirror `CircleHitbox`.
  - Done: optional trailing `hitRule` filters with `canHit`; no rule keeps `areEnemies`.
- [x] `ChargeBehaviour.withHitRule(rule: HitRule): this`: stores the rule and passes it to `getUnitsInHitbox` in `damageEnemiesInPath`. Doc comment: "Who the sweep may hit (default hostile). A Wild rule (`wildHitRule`) hits every unit except kin, on any team."
  - Done: `withHitRule` stores the rule and passes it to the sweep.
- [x] `ChargeBehaviour.withStopOnFirstHit(enabled = true): this`: "The lunge ends at the first unit it hits: the caster stops where it first touches that unit, and the rest of the window neither moves nor hits."
  - Done: sorts by distance from segment start, stops at first contact (line/circle solve), sets `lungeStopped`, skips later ticks; blocked hits don't stop it.
  - Sort the hit units by distance from `segment.fromX/fromY` (as the grab path does) when this is on.
  - After the first successful hit (`outcome.hit`): set `note.lungeStopped = true` (already honoured by `LungeMovement.advanceByProgress`), move the caster back along the segment to the first point where the distance between the caster's centre and the hit unit's centre equals `caster.radius + unit.radius` (clamped to the segment; leave the caster where it is if no such point lies on it), call `caster.invalidateMovementPath()`, then return.
  - A blocked hit does not stop the lunge (same as today).
- [x] Tests in `ChargeBehaviour.hitRule.test.ts` (follow `ChargeBehaviour.test.ts` for building contexts)
  - Done: tests for Wild vs kin, no-rule same team, stop on first hit (contact within 1 px, no later movement), and both hit without the option.
  - With a Wild rule, the sweep hits a same-team unit without the kin tag and skips a unit with the kin tag. With no rule, same-team units are never hit.
  - With stop on first hit, of two enemies in the path only the nearer one is hit, the caster ends in contact with it (centre distance within about 1 px of the radius sum), and later ticks do not move the caster.
  - Verify: `npx eslint` on the step's files. Test file: `abilities/CastBehaviours/ChargeBehaviour.hitRule.test.ts`.

**Step 3 notes:** `onTick` also skips movement once `lungeStopped` is set, only when stop-on-first-hit is on. Step 5 can rely on `withHitRule` / `withStopOnFirstHit`; `ChargeNoteLike` already carries `lungeStopped`.

### Step 4: StretchLeash and ReelToLeash cast behaviours
Depends on: Step 2
Model: sonnet
Files: `app/js/games/minion_battles/abilities/CastBehaviours/LeashBehaviours.ts` (new), `app/js/games/minion_battles/abilities/CastBehaviours/index.ts`, `app/js/games/minion_battles/abilities/CastBehaviours/LeashBehaviours.test.ts` (new), `app/js/games/minion_battles/abilities/AGENTS.md`

- [x] Build `LeashBehaviours.ts` against Step 2's API (`stretchNodeLeash`, `setNodeLeashStretch`, `releaseNodeLeashStretch`, `peekNodeTreeState` in `game/units/components/nodeTree.ts`; `getTetherSegment` in `game/tethers/tether.ts`, which takes `ctx.engine` because it has `getUnit`). Both behaviours do nothing for a caster with no tether.
  - Done: `StretchLeashBehaviour` (number or function reach, keeps stretch >= length, interrupt releases) and `ReelToLeashBehaviour` (progress-proportional pull, exact leash edge on last tick, releases; ignores terrain).
  - `StretchLeashBehaviour` (`CastBehaviours.StretchLeash({ reachPx })`, where `reachPx: number | ((ctx: CastBehaviourTickContext) => number)`): attach with `timingStart: 'start', timingEnd: 'end'`. On its first tick it stretches the Stem to (current Stem length + `reachPx`). Every tick it also makes sure the stretch is at least the current length. `onInterrupt` releases the stretch.
  - `ReelToLeashBehaviour` (`CastBehaviours.ReelToLeash()`): attach with `timingStart: 'start', timingEnd: 'end'`. Each tick, if the caster is farther from the Stem's top end (`seg.ax/ay`) than `tetherMaxLength`, it pulls the caster straight toward that end by `excess * (windowProgress - prevWindowProgress) / (1 - prevWindowProgress)` (all of the excess on the last tick, and guard the divide), lowers the stretch to the new length with `setNodeLeashStretch` so nothing snaps, and invalidates the caster's movement path (see how `LungeMovement` moves a caster, including `claimAbilityMovement`). On the last tick it ends exactly at the leash edge and releases the stretch. `onInterrupt` releases the stretch. The pull ignores terrain, since the node goes back the way it came.
  - Doc header: what each does and that the leash tick's safety net releases a stretch left behind by a cast that ended some other way.
- [x] Register both in `CastBehaviours/index.ts` (`StretchLeash`, `ReelToLeash`), with one-line comments like the neighbours.
  - Done: `CastBehaviours.StretchLeash` / `ReelToLeash` registered.
- [x] Add both to the CastBehaviours list or table in `abilities/AGENTS.md` (match its format; skip if it has no such list).
  - Done: added to the `CastBehaviours/` Blocks row in `abilities/AGENTS.md`.
- [x] Tests in `LeashBehaviours.test.ts`: a tethered unit (`linkNodeChild` or `anchorNodeToGround`) that is stretched and moved past its leash, then run through the reel window, ends at the leash edge with the stretch released; the pull is monotonic; interrupting releases the stretch; an untethered caster does nothing.
  - Done: hand-built tick contexts on a grounded dummy; stretch, function reach, monotonic reel to the edge, no-op inside the leash, interrupts, untethered.
  - Verify: `npx eslint` on the step's files. Test file: `abilities/CastBehaviours/LeashBehaviours.test.ts`.

**Step 4 notes:** a `StretchLeash` on the latch re-stretches on its first tick (only ever raises); the reel lowers it.

### Step 5: ChargeAttack: hit rule, stop on hit, latch, reel, nearest-in-range tracking
Depends on: Step 3, Step 4
Model: opus (changes a template used by several live enemies; timings, tracking and the leash must compose without changing existing users)
Files: `app/js/games/minion_battles/abilities/templates/ChargeAttack.ts`, `app/js/games/minion_battles/abilities/templates/ChargeAttack.latchReel.test.ts` (new)

- [x] New optional `ChargeAttackConfig` fields (all off by default, so the boar, wolves, husk and others are unchanged):
  - Done: `hitRule`, `stopOnFirstHit`, `latchSeconds`, `reelToLeashSeconds`, `trackTarget`; behaviours are built exactly as before when none are set.
  - `hitRule?: HitRule`: passed to the charge via `withHitRule`.
  - `stopOnFirstHit?: boolean`: `withStopOnFirstHit()`.
  - `latchSeconds?: number`: "Seconds the charger stays where its lunge ended (an Active `'latch'` interval after the lunge)."
  - `reelToLeashSeconds?: number`: "Tethered chargers (`nodeTree` Stem): the lunge and the latch stretch the leash (`CastBehaviours.StretchLeash`, reach = `baseMaxRange + caster.radius`), then an Active `'reel'` interval of this length pulls the charger back inside its leash (`CastBehaviours.ReelToLeash`). Does nothing for an untethered charger."
  - `trackTarget?: 'castTarget' | 'nearestInRange'`: "Who `'tracking'` windup ticks re-aim at. `'castTarget'` (default): the unit picked at cast start. `'nearestInRange'`: each tracking tick picks the nearest living, targetable unit within `getRange(caster).maxRange` that the charge may hit (`canHit` with `hitRule`, default hostile; never the caster itself), stores its id in `note.targetId`, and re-aims at it; with none in range it keeps the last aim."
- [x] Export the interval ids `CHARGE_LUNGE_INTERVAL_ID = 'lunge'`, `CHARGE_LATCH_INTERVAL_ID = 'latch'` and `CHARGE_REEL_INTERVAL_ID = 'reel'`, and use them in the timings: windup..., `lunge` [w, w+l], `latch` [w+l, w+l+latch] when `latchSeconds > 0`, `reel` [.., +reel] when `reelToLeashSeconds > 0`, then `cooldown` starting after the last of those. `prefireTime` stays `w + l`. When `reelToLeashSeconds` is set, the lunge and latch intervals each also carry a `StretchLeash` (listed before the Charge in the lunge interval, so the stretch is in place before the first move), and the reel interval carries `ReelToLeash`.
  - Done: interval ids exported; lunge has StretchLeash (reach `baseMaxRange + radius`) before the Charge; latch has StretchLeash with reach 0 (holds where the lunge ended); reel has ReelToLeash.
- [x] `onTrackingTick` honours `trackTarget` as above (iterate `(engine as AbilityEngineContext).units`).
  - Done: `findNearestHittableInRange` (skips self, dead, untargetable, dodging, `canHit`; ties keep the first found, so every client agrees).
- [x] Check that `renderActivePreview` (telegraph) and `interruptPolicy` still behave with the extra intervals. An interrupt during latch or reel skips to cooldown, and the behaviours' `onInterrupt` releases the stretch.
  - Done: the telegraph stops at `prefireTime`; interrupts in latch or reel skip to cooldown, and `cleanupCastBehavioursForAbility` releases the stretch.
- [x] Tests in `ChargeAttack.latchReel.test.ts`: build a `ChargeAttack` with these options; check the interval order and ids; check that existing-style configs (no new options) produce the same timings as before; tracking with `'nearestInRange'` switches `note.targetId` to a closer unit that walks into range, and keeps the last aim when none is in range. Movement and leash end-to-end are covered by Step 9's scenario.
  - Done: `ChargeAttack.latchReel.test.ts` (layouts, behaviours, old configs unchanged, tracking cases).
  - Verify: `npx eslint` on the step's files; `npx tsc --noEmit` (judge only this step's files). Test file: `abilities/templates/ChargeAttack.latchReel.test.ts`.

**Step 5 notes:** the charge still clears its note at the end of the lunge, so during latch and reel the head faces the AI target (usually the unit it bit). An interrupt mid-latch snaps the node back in one tick. AI chargers get up to ±15° of per-unit aim jitter (`computeLungeChargeDirection`), which would make the Snapjaw miss: the orchestrator added a `preciseAim` item to Step 6.

### Step 6: Snap Bite ability and the Snapjaw unit
Depends on: Step 1, Step 2, Step 5
Model: sonnet
Files: `app/js/games/minion_battles/abilities/templates/ChargeAttack.ts`, `app/js/games/minion_battles/abilities/behaviors/LungeMovement.ts`, `app/js/games/minion_battles/card_defs/16_enemy_garden_heart/1610_SnapBite/1610Ability.ts` (new), `app/js/games/minion_battles/card_defs/16_enemy_garden_heart/1610_SnapBite/snapBite.svg` (new), `app/js/games/minion_battles/abilities/AbilityRegistry.ts`, `app/js/games/minion_battles/card_defs/index.ts`, `app/js/games/minion_battles/constants/enemyConstants.ts`, `app/js/games/minion_battles/game/units/unit_defs/unitDef.ts`, `app/js/games/minion_battles/game/gardenHeart/gardenTreeLayouts.ts`

- [x] Precise aim (added by the orchestrator after Step 5): `computeLungeChargeDirection(caster, sx, sy, tx, ty, options?: { jitter?: boolean })` in `LungeMovement.ts`; `jitter: false` skips the AI aim jitter (default unchanged). `ChargeAttackConfig.preciseAim?: boolean` (doc: "No AI aim jitter: the lunge goes straight at the tracked point. For chargers that track their target to the end of the windup.") passes `{ jitter: false }` everywhere `ChargeAttack` computes the charge direction (note building and `onTrackingTick`). Snap Bite sets `preciseAim: true`. Add one case to `ChargeAttack.latchReel.test.ts` only if you must; otherwise Step 9's scenario covers it (that test file is not in this step's list, so leave it).
  - Done: `computeLungeChargeDirection(..., { jitter })`; `ChargeAttackConfig.preciseAim` used in note building and tracking.
- [x] `1610Ability.ts`: `new ChargeAttack({...})` with `id: SNAP_BITE_ABILITY_ID`, `name: 'Snap Bite'`, `image` (the SVG via `?raw`, as 1605 does), `damage: SNAP_BITE_DAMAGE`, `windupTime: SNAP_BITE_GAPE_SEC`, `lungeDuration: SNAP_BITE_LUNGE_SEC`, `cooldownDuration: SNAP_BITE_COOLDOWN_SEC`, `baseMaxRange: SNAP_BITE_RANGE_PX`, `aiMaxRange: SNAP_BITE_RANGE_PX`, `capsuleRadiusMultiplier: 1`, `trackingFraction: 1`, `trackTarget: 'nearestInRange'`, `hitRule: GARDEN_WILD_HIT_RULE`, `stopOnFirstHit: true`, `latchSeconds: SNAP_BITE_LATCH_SEC`, `reelToLeashSeconds: SNAP_BITE_REEL_SEC`, `preview: { color: 0xdc2626, width: 0 }`, `effectType: 'bite'`, `effectDuration: 0.2`. Use `maxUses` like other garden node abilities: check how `ThornFans` (1601) and the gardenNode AI handle uses, so the node bites every cycle. Tooltip: "Gapes for 2 s, then lunges at the nearest unit in range for {8} damage and holds on for a second before its stem pulls it back. Hits everything but plants." (use the token format the other charges use). Export `SnapBiteAbility_1610` and `SnapBiteCard_1610`. Header comment explains the node's cycle.
  - Done: `SnapBiteAbility_1610` / `SnapBiteCard_1610` with every planned option plus `preciseAim: true`.
- [x] `snapBite.svg`: a 64x64 icon of the closed Twin jaw (two dark-teal lobes `#1a5c57` with a `#0b2f2c` outline and interlocking bone teeth `#efe3c2`, on the style of the other `16_enemy_garden_heart` icons).
  - Done: 64x64 closed twin-jaw icon.
- [x] Register: `AbilityRegistry.ts` (import and `register(SnapBiteAbility_1610)` beside 1604) and `card_defs/index.ts` (beside `RunnerVineCard_1604`).
  - Done: registered beside 1604 in `AbilityRegistry.ts` and `card_defs/index.ts`.
- [x] `enemyConstants.ts`: `ENEMY_SNAPJAW` beside `ENEMY_CREEPER`: `characterId: 'snapjaw'`, `name: 'Snapjaw'`, `teamId: 'enemy'`, `abilities: ['1610']`, `aiSettings: { maxRange: 200 }`, `unitAITreeId: 'gardenNode'`. Add it to the Garden comment block.
  - Done: `ENEMY_SNAPJAW`.
- [x] `unitDef.ts`: add `'snapjaw'` to the enemy id union and a `snapjaw` entry modelled on `creeper`: `displayName: 'Snapjaw'`, `bestiary: { abilityIds: ['1610'] }`, `baseSpawn: ENEMY_SNAPJAW`, `hp: SNAPJAW_HP`, `speed: 0`, the same `size`, `tags`, `flatDamageReductions`, `perceptionRange` and `creatureType` as the other nodes, `renderOptions: gardenNodeLook('flytrap', { stemJoin: SNAPJAW_STEM_JOIN })`, components `componentSpec(NODE_TREE_COMPONENT, { onLastChildDied: SHELL_OPEN_CALLBACK_ID, leashBeyondSpotPx: SNAPJAW_LEASH_BEYOND_SPOT_PX })` and `componentSpec(BURROW_HOP_COMPONENT, GARDEN_NODE_HOP)`, and `uiDescription: 'A garden node with a fly-trap head. It gapes, then lunges at whatever is nearest and hangs on for a second before its short stem yanks it back.'`
  - Done: `'snapjaw'` id plus a def modelled on the creeper (flytrap look with `stemJoin`, `leashBeyondSpotPx`, hop).
- [x] `gardenTreeLayouts.ts`: add `typeof SNAPJAW_ID` to `GardenNodeKind` and update the "five node kinds" comment. **Do not change any layout table.**
  - Done: `GardenNodeKind` includes the Snapjaw; no layout table changed.
- [x] Check every place that lists all node kinds (grep `CREEPER_ID` and `'creeper'`, for example the bestiary, `gardenHeart.test.ts`'s per-kind loops or the fxArt files). List any that should also include the Snapjaw in your report rather than editing files outside this step. Leave `quest_castle_orchard.ts` alone: it has someone else's uncommitted changes.
  - Done: lists that miss the Snapjaw: `gardenHeart.test.ts` (lines ~208-235), `unitRenderOptions.test.ts` (~110); not checked: `structureCc.test.ts`, `nodeRegrowth.test.ts`, `fxArt/gardenHeartArt.tsx`.
  - Verify: `npx eslint` on the step's files; `npx tsc --noEmit` (this step crosses the unit-def union). No new test file: Step 9's scenario covers the unit end to end.

**Step 6 notes:** `maxUses` was left at 1 (ThornFans sets none). Rounds are 10 s and a bite cycle is about 4.8 s, so the orchestrator moved `maxUses: 2` into Step 9. Wave check after Step 6: `lint:changed` clean, `tsc` 0 errors.

### Step 7: Render: cast pose, charge facing, fly-trap painter, vine to the stalk
Depends on: Step 1
Model: opus (art judgement against the artbook plus renderer and tether geometry)
Files: `app/js/games/minion_battles/game/units/unitRenderOptions.ts`, `app/js/games/minion_battles/game/GameRenderer/renderers/plantFormVisual.ts`, `app/js/games/minion_battles/game/GameRenderer/renderers/unitRenderOptionsVisual.ts`, `app/js/games/minion_battles/game/tethers/tether.ts`, `app/js/games/minion_battles/game/GameRenderer/renderers/TetherRenderer.ts`, `app/js/games/minion_battles/game/units/plantCastPose.test.ts` (new), `app/js/games/minion_battles/game/tethers/tetherVineEnd.test.ts` (new)

- [x] `resolvePlantForm` fills `castPose` from the unit's first active ability: the interval the cast elapsed time is in (use the same lookup the cast-state ring uses, see `getCastStateRing` in `UnitRenderer.ts` and `getCastElapsed` / `getCastElapsedAt` in `game/time/actorClock.ts`; avoid new import cycles from `game/units` into `abilities/AbilityRegistry`, and follow whatever existing render code does to get an ability's timings), its phase, and `windupProgress`. null when not casting. Export a pure helper `resolvePlantCastPose(timings, elapsed): PlantCastPose | null` so it can be tested without an engine.
  - Done: pure `resolvePlantCastPose(timings, elapsed)`; `resolvePlantForm(unit, castIntervals?, clock?)` with timings passed in by the renderer (no registry import in `game/units`); elapsed from the unit's local clock. `PlantFormLook` also carries `stemJoin`.
- [x] `resolvePlantAim`: after the telegraph-payload check and before the AI-target fallback, a cast whose `castPayload` has a non-zero `chargeDirX`/`chargeDirY` (the `ChargeAttack` note) faces along it (`Math.atan2(chargeDirY, chargeDirX)`).
  - Done: a non-zero `chargeDirX/Y` in the cast payload sets the facing, after telegraph targets and before the AI target.
- [x] `plantFormVisual.ts`: `drawFlytrap`, wired into `drawPlantForm` under `case 'flytrap'`, drawn with a pen turned to `aim` (like the turret's `aimPen`). Geometry from the artbook, in artbook coordinates facing **up** (-y), which you rotate so up becomes +x and scale by about 0.72 so the head fits the 22-art-unit node radius:
  - Done: `drawFlytrap` at scale 0.72 with the head shifted 8 art units forward (`FLYTRAP_FORWARD`) so a stalk shows; exported `flytrapJawOpen(pose)`.
  - Left lobe `M0,-30 C-28,-24 -28,22 0,28 Z`, right lobe mirrored, hinged at (0, 28). Lobes are `plateColor`, outlined in `seamColor`.
  - Teeth: small bone (`0xefe3c2`) triangles along each lobe's inner edge, pointing across the seam. Left: at y = -24, -14, -4, 6, 16 (`M0,y L9,y+3 L0,y+6`). Right: offset by +4 so they interlock (`M0,y L-9,y+3 L0,y+6` at y = -20, -10, 0, 10). Closed, both rows sit over both lobes (interlocked).
  - Opening: each lobe rotates about the hinge by ±(42° × open). `open` = the windup progress (eased, e.g. smoothstep) while `castPose.phase === 'windup'`, 1 while `castPose.timingId === 'lunge'`, else 0. Behind the lobes is a violet pad (`CORE_DEEP`, roughly `M0,28 L-30,-14 Q0,-40 30,-14 Z` scaled by `open`) with two or three `coreColor` dots when the Shell is open (`look.open`). With the Shell closed (`!look.open`), add a faint glowing seam along the hinge line, like `plates()` does.
  - Stalk: from the hinge back to `stemJoin` art units behind the centre, in the vine's colours (`TetherRenderer`'s `VINE_DARK` 0x1f4d2b under `VINE_LIGHT` 0x4f9a57) and about the vine's width, so the two read as one piece. When the form has no `stemJoin`, draw a short stub.
- [x] `unitRenderOptionsVisual.ts`: export `peekPlantAim(unit: Unit): number | null` (the last eased aim from `aimByUnit`, or null).
  - Done: `peekPlantAim(unit)`.
- [x] `tether.ts`: `tetherVinePoints(seg, timeSec, segments = TETHER_SEGMENTS, end?: { dirX: number; dirY: number; leadPx: number })`. With `end`, the base path is a cubic Bezier from (ax, ay) to (bx, by) with `c1 = a + (b - a) / 3` and `c2 = b + dir * leadPx` (dir = unit vector pointing out of the stalk, away from the head), so the vine arrives lined up with the stalk; the sway offset and envelope are applied as today. Without `end`, the output is exactly as today.
  - Done: `tetherVinePoints(..., end?)` with `TetherVineEnd`; sway along the curve normal; unchanged without `end`.
- [x] `TetherRenderer.ts`: for a child whose render options have `plantForm.stemJoin` and a known aim (`peekPlantAim`): `join = stemJoin * child.radius / 22` (the node art radius), the end point is the child minus `(cos aim, sin aim) * join`, pass `end = { dirX: -cos aim, dirY: -sin aim, leadPx: Math.min(len * 0.4, 3 * child.radius) }`, and draw the vine to that point.
  - Done: exported `stalkVineEnd(seg, child, stemJoin, aim)`, used for children with `stemJoin` and a known aim.
- [x] Tests:
  - Done: `plantCastPose.test.ts` and `tetherVineEnd.test.ts` written.
  - `plantCastPose.test.ts`: `resolvePlantCastPose` gives the right interval id, phase and windup progress at a few elapsed times on a ChargeAttack-shaped timing list, and null past the last interval; the charge-direction facing in `resolvePlantAim`.
  - `tetherVineEnd.test.ts`: with `end`, the first and last points are the two ends and the last stretch heads along `-dir`; without `end`, the points equal the old straight-line output (compare against a straight line at time 0 with no sway phase, or snapshot both code paths for one seg).
  - Verify: `npx eslint` on the step's files; `npx tsc --noEmit` (judge only this step's files). Test files: `game/units/plantCastPose.test.ts`, `game/tethers/tetherVineEnd.test.ts`.

**Step 7 notes:** the head was moved forward 8 art units because at scale 0.72 the hinge sat behind `SNAPJAW_STEM_JOIN` (check in the browser pass). The pose uses `unit.localTime`, because `syncPlatedLook` gets no engine. The renderer uses the literal `'lunge'` in place of `CHARGE_LUNGE_INTERVAL_ID`, to stay free of the template import. Step 8: hand-built looks need `stemJoin: 16` and `castPose`; use `stalkVineEnd` and `flytrapJawOpen`.

### Step 8: Storybook: plant forms card
Depends on: Step 7
Model: sonnet
Files: `app/js/components/minionBattlesHomePage/Ideas/storybook/entries/effectsStory.tsx`, `app/js/components/minionBattlesHomePage/Ideas/storybook/AGENTS.md`

- [x] Add a **Plant forms** card (`card=plant-forms`) to the Effects entry, built like `StackOutlineCard` on `EffectStage` (`Ideas/effectStage/EffectStage.tsx`). It draws each garden plant form with the real `drawPlantForm`, and for `flytrap` also a parent dot with a vine from the real `tetherVinePoints` to the stalk tip, using the same join maths as `TetherRenderer`. Card `state` controls: `plantForm` (a select of the `PlantFormId`s, default `flytrap`), `gape` (0-100: the windup progress shown, with the special values "lunge" and "latch" offered as a `pose` select: `windup` / `lunge` / `latch`), `aim` (degrees, 0-359), `shell` (`open` / `closed`), `spin=1` (aim sweeps round so the vine can be seen bending, which is the artbook's side and behind cases). Build the look objects by hand (`PlantFormLook` with a `castPose`), not through a unit.
  - Done: `PlantFormsPreview` on `EffectStage`, registered in `EFFECT_CARDS`; the real `drawPlantForm` with a hand-built look; for the flytrap a parent dot 110 px left with the real vine to `stalkVineEnd`; controls `plantForm`, `pose`, `gape`, `aim`, `shell`, `spin`; the hero sprite is hidden.
- [x] Document the card in the storybook `AGENTS.md` Effects list, with a link example `/campaign/ideas/storybook/effects?card=plant-forms&pose=windup&gape=60`.
  - Done: storybook `AGENTS.md` documents the card and adds `stack-outline` and `plant-forms` to the `card=` list.
  - Verify: `npx eslint` on the step's files. `storybookEntries.test.tsx` renders every entry, and the final step runs it.

### Step 9: AbilityTest scenarios for the Snapjaw
Depends on: Step 6
Model: sonnet
Files: `app/js/games/minion_battles/testing/scenarios/general/gardenSnapjaw.ts` (new), `app/js/games/minion_battles/testing/scenarios/registry.ts`, `app/js/games/minion_battles/card_defs/16_enemy_garden_heart/1610_SnapBite/1610Ability.ts`, `app/js/games/minion_battles/game/gardenHeart/gardenHeart.test.ts`, `app/js/games/minion_battles/game/unitRenderOptions.test.ts`

- [x] Two deterministic scenarios in the `Garden Nodes` section, built like `gardenNodesStandalone.ts` (`buildTinyBattleEngine`, `growGroundedGardenTree` with a one-node layout `{ key: 'snap', kind: SNAPJAW_ID, parent: null, angleDeg: 0, distancePx: 0 }`, a high-HP player held in place with a far-future `wait`, `assertPass` reading state). Read `.claude/skills/ability-tests/SKILL.md` first.
  - Done: `gardenSnapjaw.ts`. `snapjaw_bite` checks the cast, about a 2-tile leash, past the leash after the first bite, back within leash + 1 with no stretch, and at least 2 bites (18 s run). `spares_kin` checks a Pod Mortar 2 tiles north is never damaged while the player is bitten.
  - `garden_node_snapjaw_bite`: player about 4 tiles from the anchor. Pass when Snap Bite was used, the player took damage from it, the Snapjaw was farther than its `tetherMaxLength` from the anchor at some point during the latch (it really stretched the leash), and after the reel it is back within `tetherMaxLength + 1` px with no leash stretch left (`getNodeLeashStretch` null). Also check its `tetherMaxLength` is about 2 tiles (the per-kind leash from the grower).
  - `garden_node_snapjaw_spares_kin`: a second grounded node of another garden kind (plant kin) nearer the Snapjaw than the player, both in range. Pass when the bite hit the player and never damaged the kin node. This covers the Wild hit rule and nearest-in-range tracking skipping kin.
- [x] (Added by the orchestrator after Step 6.) Set `maxUses: 2` on Snap Bite in `1610Ability.ts`: rounds are 10 s and a bite cycle is about 4.8 s, so two bites a round keeps it biting. Check how uses refill (`abilities/abilityUses.ts`) and whether the gardenNode AI waits when out of uses. In `garden_node_snapjaw_bite`, also assert that it bites a second time within the run (lengthen `maxDurationMs` to fit).
  - Done: `maxUses: 2` (uses refill to max at round start).
- [x] (Added by the orchestrator after Step 6.) Add `SNAPJAW_ID` / `SNAP_BITE_ABILITY_ID` to the per-kind lists in `game/gardenHeart/gardenHeart.test.ts` (registration, Shell, rooted and hops, rooted-plant tags) and, if it loops over forms, `game/unitRenderOptions.test.ts`.
  - Done: Snapjaw added to the `gardenHeart.test.ts` lists; `unitRenderOptions.test.ts` includes the Snapjaw and `'flytrap'`.
- [x] Register both in `registry.ts` beside `GARDEN_NODES_STANDALONE_SCENARIOS` (export a `GARDEN_SNAPJAW_SCENARIOS` array).
  - Done: `GARDEN_SNAPJAW_SCENARIOS` registered after the standalone garden scenarios.
  - Verify: `npx eslint` on the step's files. The final step runs them with `npm run test:sim`.

**Step 9 notes:** risks for Step 10: a burrow hop may delay the second bite, and the kin node near the lunge line may get in the way physically. The worker didn't check whether the AI waits when out of uses.

### Step 10: Final verification
Depends on: Step 1, Step 2, Step 3, Step 4, Step 5, Step 6, Step 7, Step 8, Step 9
Model: sonnet
Files: any file from the steps above, only to fix failures in the step that owns it

- [x] `npm run lint:changed` and `npx tsc --noEmit` are clean.
  - Done: `lint:changed` clean; `tsc --noEmit` clean.
- [x] Run once: `npx vitest run --project unit app/js/games/minion_battles/game/units/components/nodeTreeLeashStretch.test.ts app/js/games/minion_battles/abilities/CastBehaviours/ChargeBehaviour.hitRule.test.ts app/js/games/minion_battles/abilities/CastBehaviours/LeashBehaviours.test.ts app/js/games/minion_battles/abilities/templates/ChargeAttack.latchReel.test.ts app/js/games/minion_battles/game/units/plantCastPose.test.ts app/js/games/minion_battles/game/tethers/tetherVineEnd.test.ts`, plus the existing neighbours the steps touched: `ChargeBehaviour.test.ts`, `nodeTree.test.ts`, `nodeTreeGroundAnchor.test.ts`, `growGroundedGardenTree.test.ts`, `gardenHeart.test.ts`, `unitRenderOptions.test.ts`, `tether.test.ts`, `storybookEntries.test.tsx`. Capture the output once (filter with `grep -E "Tests|Test Files|×"`).
  - Done: 14 unit files, 182 tests green. Fix: `tetherVineEnd.test.ts` imports the tiny-battle harness first, to break a load-order cycle (`registerBurrowCallback is not a function`).
- [x] `npm run test:sim` filtered to the Garden scenarios (the new Snapjaw ones and `gardenNodesStandalone`), plus the charge users (boar, alpha wolf, husk) if the sim project has scenarios for them.
  - Done: sim filtered to garden/charge: 27 passed, 0 failed, including `garden_node_snapjaw_bite` (second bite seen) and `garden_node_snapjaw_spares_kin`.
- [x] Manual browser check by the orchestrator: `/campaign/ideas/storybook/effects?card=plant-forms` (Vite dev server, `vite-dev` in `.claude/launch.json`, port 5173): the jaws open with `gape`, the vine meets the stalk at every `aim`, and both Shell states read.
  - Done (orchestrator): Storybook `effects?card=plant-forms`: windup, lunge at aim 90 and latch at aim 200 with the Shell closed all draw correctly; the stalk joins the vine, the vine wraps when the target is behind, and the console is clean.

## Parallel layout

| Wave | Steps | Notes |
|------|-------|-------|
| 1 | Steps 1, 2, 3 | Contracts; leash engine; charge hit rule. Disjoint files |
| 2 | Steps 4, 7 | Leash behaviours (needs 2); render (needs 1). Disjoint files |
| 3 | Steps 5, 8 | ChargeAttack options (needs 3, 4); Storybook card (needs 7) |
| 4 | Step 6 | Ability and unit (needs 1, 2, 5) |
| 5 | Step 9 | Scenarios (needs 6) |
| 6 | Step 10 | Final verification |

## Agent Instructions

This plan is executed by `/jp-implement-plan` (`.claude/skills/jp-implement-plan/SKILL.md`). The **invoking agent is the orchestrator only**: it runs every ready step in its own parallel worker (Sonnet 5.5 unless the step says `opus`), owns this plan file (it checks items off from the workers' reports), runs `npm run lint:changed` and `npx tsc --noEmit` between waves once the running workers have stopped, and reports completion to the user.

Each worker:
- implements exactly one step, editing only the files its step lists;
- does **not** edit this plan file;
- does **not run Vitest**: it writes the step's test files and runs ESLint on its own files, plus `npx tsc --noEmit` when the step says so (judging only errors in its own files, since other workers may be mid-edit);
- reports a one-line summary per checklist item, plus anything it found that belongs to another step's files;
- stops without spawning agents;
- does **not commit** (other agents share this checkout; the user decides on commits).

Tests run once, in Step 10. Never run `npm run test:all`.

Relevant project skills and docs: `app/js/games/minion_battles/AGENTS.md` ("Build the engine, not the feature"), **creating-an-ability**, **editing-card-behaviour**, **working-with-hitboxes**, **ability-tests**, **working-on-ai-controllers**, **game-object-def-pattern**, **time-dilation** (cast elapsed clocks), `abilities/AGENTS.md`, `game/units/components` (the `nodeTree` header docs), `Ideas/storybook/AGENTS.md`, and the repo `CLAUDE.md` (Vitest not Jest; scoped tests).
