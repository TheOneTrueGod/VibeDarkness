> **Completed 2026-11-25.** Thorn Burst (0022) built on the new `defineLobbedBlast` archetype; 3 dmg circle blast, no knockback, 3 uses/round; replaces Slime Shot on the Thornbinder. Lint, tsc, 39/39 unit tests and the new sim scenario pass. Follow-ups below; 3 pre-existing rock-loadout sim failures are unrelated.

# Thornbinder: Thorn Burst (second ranged ability) + `defineLobbedBlast` archetype

## Goal

Give the Thornbinder a ranged attack to use while Bramble (`0008`) is spent: **Thorn Burst** (`0022`). Like Bramble it is a long-range arcing shot that bursts where it lands, but it **only deals damage**:

- Slightly shorter range than Bramble (260px vs 320px).
- **Circular** blast indicator (not Bramble's tile disc), and damage uses that circle.
- No knockback, no thorns, no slow.

## Engine framing (build the engine, not the feature)

Every lobbed AoE today (Bramble 0008, Disease Cloud 1103, Rock Slide 0537, Charged Rock 0108) hand-writes its own `onProjectileExpired`, arc preview and in-flight telegraph. This plan adds a reusable archetype, **`defineLobbedBlast`**, holding that pattern as config: the timings, the arcing `ProjectileLaunch`, the windup arc and landing telegraph, the projectile-driven in-flight telegraph, and the landing blast through `landAreaStrike`. Thorn Burst is its first user. Bramble, Disease Cloud and similar abilities can move onto it later (not in this plan: see Follow-ups).

## Decisions (defaults; change before running if wanted)

1. **Thorn Burst replaces Slime Shot (`0001`)** as the Thornbinder's fallback in `ENEMY_THORNBINDER` (`['0008', '0016', '0022']`). Slime Shot was doing this job. The mission 008 inline Thornbinder (`['0008', '0016']`) also gets `'0022'`.
2. **Starting numbers** (tunable, all `const`s in the ability file): range 260, blast radius 60px, damage 3 (flat: Light Hate does not weaken it), windup 1.0s × 1.5 reactability = 1.5s, flight 1.6s at max range, arc height 80, cooldown ends 1.2s after landing, 3 uses refilled to 3 each round (`maxUses: 3`, default round refill), AI priority 0 (Bramble 1 and Thorn Stomp 2 still win when they can be used).
3. **Visuals reuse what exists:** projectile type `'bramble_spike'`, landing effect `'BrambleExplosion'` with `effectRadius` = blast radius. The circle telegraph versus Bramble's tile disc is what tells the two apart.
4. **The blast still lands if the Thornbinder dies mid-flight** (`onProjectileExpiredWithoutCaster`), like Lob Seed. The in-flight telegraph is already projectile-driven, so what the player sees matches what happens.

## Steps

### Step 1: `defineLobbedBlast` archetype
Depends on: none
Model: opus (new reusable building block; preview/committed parity and the casterless landing path must be right for every future user)
Files: `app/js/games/minion_battles/abilities/archetypes/defineLobbedBlast.ts` (new), `app/js/games/minion_battles/abilities/archetypes/defineLobbedBlast.test.ts` (new), `app/js/games/minion_battles/abilities/AGENTS.md`

- [x] Create `defineLobbedBlast(config: LobbedBlastConfig): AbilityStatic`
  - Done. `aiSettings` typed `Partial<AbilityAISettings>`. `maxUses`/`recoveries` pass through only when set; omitted means 1 use refilled each round (same as Slime Shot).
  - Note: `damageEnemiesInCircle` and `landAreaStrike` take a full `Unit`, so the archetype has small local copies (`unitsInFootprint`, `strikeWithoutCaster`) keyed on team + id for the casterless path. See Follow-ups. in `abilities/archetypes/defineLobbedBlast.ts`, built on `defineAbility` (see `abilities/defineAbility.ts`; `defineThrownWeapon.ts` is a sibling archetype to copy the style from). Exact exported contract:
  ```ts
  export type LobbedBlastFootprint = { kind: 'circle'; radius: number };
  export interface LobbedBlastStrike { damage: number; knockbackTier?: number; stunSeconds?: number }
  export interface LobbedBlastConfig {
      id: string; name: string; image: string;
      windupSec: number;              // lock time; projectile launches here
      flightSecAtMaxRange: number;    // speed = range / flightSecAtMaxRange
      cooldownSec: number;            // after landing (strike end)
      range: number;                  // max targeting + projectile range
      minRange?: number;              // AI min range, default 0
      arcHeight: number;
      projectileType: string;
      footprint: LobbedBlastFootprint;
      /** Strike for this landing (lets callers apply Light Hate etc.). */
      resolveStrike: (engine: unknown, caster: Unit | null) => LobbedBlastStrike;
      landingEffect?: { effectType: string; duration: number };
      telegraphColor?: number;        // default 0xef4444
      durationJitterInSeconds?: number;
      maxUses?: number; rechargeTurns?: number; recoveries?: AbilityRecoveryRule[];
      aiSettings?: Partial<AISettings>; // merged over { minRange, maxRange: range, enforceRangeWhenUntargeted: true }
      tooltip: string[];
      /** Extra work after the blast (e.g. Bramble's thorns later). Gets the landing point. */
      onLanded?: (engine: unknown, caster: Unit | null, landing: { x: number; y: number }) => void;
  }
  export function resolveLobbedBlastLanding(projectile: Projectile): { x: number; y: number };
  ```
  - Nested: `resolveLobbedBlastLanding` is the projectile's position at expiry (no tile snap for circles). Keep the `footprint` a union so a `{ kind: 'tiles'; shape }` variant can be added later for Bramble.
- [x] Timings: windup `[0, windupSec)`, strike `[windupSec, windupSec + flightSecAtMaxRange)` (`doNotRefund`, `targetDef: { kind: 'select', label: 'Ground', hitbox, filter: 'any', allowMiss: true }` with a range-ring hitbox like `ThornbinderHitboxSpec` in `card_defs/0008_ThornbinderBramble/0008Ability.ts`), behaviour `CastBehaviours.ProjectileLaunch().withSpeed(...).withMaxRange(range).withProjectileType(...).withPassThroughEnemies().withArcHeight(arcHeight)`, then cooldown. `prefireTime` = strike end. `targets: []`.
- [x] Landing: `onProjectileExpired` and `onProjectileExpiredWithoutCaster` both call one internal `landBlast(engine, caster | null, projectile)`. For circles: find units with `damageEnemiesInCircle` (`abilities/targetHelpers.ts`) and hit each with `landAreaStrike` (`abilities/areaStrike.ts`) from the landing point. Knockback/stun happen only when the strike sets them. The casterless path needs a caster stand-in for team and id: read how `Projectile.ts` (~line 1137) and Lob Seed (`card_defs/16_enemy_garden_heart/1602_LobSeed/1602Ability.ts`) handle it, and use the projectile's `sourceTeamId` / source unit id. If the existing helpers really need a `Unit`, add the smallest helper that takes team + id, and don't fake a Unit. Then spawn the `landingEffect` (`Effect` with `effectRadius` = radius), then call `onLanded`.
- [x] Previews, same structure as Bramble: `renderActivePreview` draws the arc (quadratic bezier, fading in over the windup) plus the landing circle at the range-clamped aim (`clampToMaxRange` from `abilities/previewHelpers.ts`). `projectileRendersActivePreview: true` + `renderProjectilePreview` draws the circle at the projected landing point, brightening with flight progress. Draw circles with `drawEnemyCircleHitboxTelegraph` or a plain `gr.circle` fill and stroke, in `telegraphColor`.
- [x] `getDamage()` returns `resolveStrike(null, null).damage` (the base value, for damage-per-round estimates). The tooltip comes from the config.
- [x] Unit tests in `defineLobbedBlast.test.ts` (a tiny engine stub or the existing tiny-battle harness, whichever the neighbouring archetype tests use): a unit inside the circle takes the strike's damage and one outside does not; with no `knockbackTier` the hit unit gets no knockback; with `knockbackTier` set it does; the casterless path still damages. Test behaviour, not tooltip text.
- [x] Add a one-line entry for `defineLobbedBlast` to the archetypes list in `abilities/AGENTS.md`.
- Verify: `abilities/archetypes/defineLobbedBlast.test.ts`

### Step 2: Thorn Burst ability (`0022`)
Depends on: Step 1
Model: sonnet
Files: `app/js/games/minion_battles/card_defs/0022_ThornbinderThornBurst/0022Ability.ts` (new), `app/js/games/minion_battles/card_defs/0022_ThornbinderThornBurst/0022Ability.test.ts` (new), `app/js/games/minion_battles/abilities/AbilityRegistry.ts`

- [x] Create `0022Ability.ts` exporting `THORN_BURST_ABILITY_ID = \`${formatGroupId(AbilityGroupId.Enemy)}22\``, `THORN_BURST_RANGE = 260`, `THORN_BURST_RADIUS = 60`, `THORN_BURST_LOCK_TIME` (= windup) and `THORN_BURST_FLIGHT_DURATION`, `ThornbinderThornBurstAbility = defineLobbedBlast({...})` and `ThornbinderThornBurstCard: CardDef`. Use the numbers in Decision 2. `resolveStrike` always returns damage 3 (no Light Hate weakening) and **no** `knockbackTier`. `projectileType: 'bramble_spike'`, `landingEffect: { effectType: 'BrambleExplosion', duration: 0.5 }`, `aiSettings: { priority: 0 }`. Name: "Thorn Burst". Tooltip in the house style (`.claude/skills/narrative/writing-style-abilities/STYLE.md`), e.g. "Lob a thorn pod that bursts where it lands, damaging everything in the circle". No Light Hate line.
- [x] Register it in `abilities/AbilityRegistry.ts` next to `ThornbinderBrambleAbility` (see `card_defs/SKILL.md` for registration rules).
- [x] Tests in `0022Ability.test.ts`: firing at a player in range damages them by the base amount and leaves their position unchanged (no knockback); no `dark_thorn` terrain is placed. Base these on `card_defs/0008_ThornbinderBramble/0008Ability.test.ts`.
- Verify: `card_defs/0022_ThornbinderThornBurst/0022Ability.test.ts`

### Step 3: Give the Thornbinder Thorn Burst
Depends on: none (refers to the id string `'0022'` only)
Model: sonnet
Files: `app/js/games/minion_battles/constants/enemyConstants.ts`, `app/js/games/minion_battles/game/units/unit_defs/unitDef.ts`, `app/js/games/minion_battles/storylines/WorldOfDarkness/missions/008_thorn_march.ts`

- [x] `ENEMY_THORNBINDER.abilities` → `['0008', '0016', '0022']`, and update its doc comment (Thorn Burst fallback instead of Slime Shot).
  - Done; doc comment now names Thorn Burst (0022) as the fallback.
- [x] `unitDef.ts` thornbinder: `bestiary.abilityIds` → `['0008', '0022']`, and add the ranged burst to `uiDescription`.
  - Done; uiDescription adds "lobs thorn bursts while it recovers".
- [x] Mission 008 inline Thornbinder: `abilities: ['0008', '0016', '0022']`.
  - Done.
- [x] Grep for tests that pin the Thornbinder's ability list (e.g. `006b_thornbinder_arena.test.ts`, `008_thorn_march.test.ts`, `castleMission.test.ts`) and list any that look likely to break in the step report. Don't edit them; the final step fixes failures.
- Verify: `storylines/WorldOfDarkness/missions/006b_thornbinder_arena.test.ts`, `storylines/WorldOfDarkness/missions/008_thorn_march.test.ts`

### Step 4: AbilityTest scenario: Thornbinder falls back to Thorn Burst
Depends on: Step 2, Step 3
Model: sonnet
Files: `app/js/games/minion_battles/testing/scenarios/general/thornbinderScenarios.ts` (new), `app/js/games/minion_battles/testing/scenarios/registry.ts`

- [x] One high-level scenario (see the **ability-tests** skill; the "Dodge iFrame vs Thornbinder" scenario in `testing/scenarios/general/pathfinding.ts` shows Thornbinder setup): a Thornbinder AI with a player standing still in range. Over about two rounds it casts Bramble (`0008`) once, then casts Thorn Burst (`0022`) while Bramble is spent. Assert that a `0022` cast happened, that the player took damage from `0022`, and that `0022` applied no knockback to the player. Deterministic and short; no exact HP numbers beyond "took damage".
- [x] Register the scenario in `testing/scenarios/registry.ts`.
  - Note: `thornbinder_thorn_burst_fallback`; damage is attributed to the Thornbinder's latest `ability_used` (damage events carry no ability id).
- Verify: `npm run test:sim`

### Step 5: Final verification
Depends on: Step 1, Step 2, Step 3, Step 4
Model: sonnet
Files: any file owned by an earlier step, only to fix failures

- [x] Run `npm run lint:changed` and `npx tsc --noEmit`.
- [x] Run once: `npx vitest run app/js/games/minion_battles/abilities/archetypes/defineLobbedBlast.test.ts app/js/games/minion_battles/card_defs/0022_ThornbinderThornBurst/0022Ability.test.ts app/js/games/minion_battles/card_defs/0008_ThornbinderBramble/0008Ability.test.ts app/js/games/minion_battles/card_defs/0016_ThornStomp/0016Ability.test.ts app/js/games/minion_battles/storylines/WorldOfDarkness/missions/006b_thornbinder_arena.test.ts app/js/games/minion_battles/storylines/WorldOfDarkness/missions/008_thorn_march.test.ts app/js/games/minion_battles/storylines/WorldOfDarkness/missions/castle/castleMission.test.ts app/js/games/minion_battles/abilities/AbilityRegistry.test.ts`, plus any files Step 3 flagged.
- [x] Run `npm run test:sim`.
  - 197/200 passed; new `thornbinder_thorn_burst_fallback` passed. 3 unrelated rock-loadout scenarios failed (`loadout_rocks_no_light_charge_passive`, `loadout_rocks_charged_rock_hits`, `loadout_swapped_weapon_ignores_old_research`); not caused by this plan.
- [x] Fix failures in the owning step's files. Tests that pinned `'0001'` on the Thornbinder get updated to `'0022'`.
- [ ] Manual check (skipped) (optional, in the browser on mission 006b): the Thornbinder throws Bramble, then Thorn Bursts in between. The circle telegraph shows during windup and flight, the burst damages without pushing, and no thorns are left behind.

## Parallel layout

| Wave | Steps | Notes |
|------|-------|-------|
| 1 | Steps 1, 3 | Archetype, and unit/spawn wiring (string id only); disjoint files |
| 2 | Step 2 | Thorn Burst built on the archetype |
| 3 | Step 4 | Scenario needs the ability registered and wired |
| 4 | Step 5 | Final verification |

## AbilityTest coverage

- **Thornbinder Thorn Burst fallback** (Step 4): checks the AI rotation (Bramble first, then the new ability while Bramble is spent) and the no-knockback damage burst end to end. Damage, radius and casterless landing are covered by unit tests in Steps 1 and 2.

## Agent Instructions

This plan is executed by `/jp-implement-plan` (see `.claude/skills/jp-implement-plan/SKILL.md`). The **invoking agent is the orchestrator only**: it runs ready steps in parallel workers (Sonnet 5.5 unless the step says `opus`), owns this plan file (it checks items off from the workers' reports), checks each wave, and reports completion to the user.

Each worker implements exactly one step and edits only that step's `Files:`. It **does not edit this plan file**, reports a one-line summary per checklist item, and **stops without spawning agents**.

Verification cadence:
- **Per step:** write the step's tests but **do not run Vitest**. Run ESLint on the step's own files, plus `npx tsc --noEmit` when the step crosses interface boundaries (judge only errors in your own files; other workers may be mid-edit).
- **Between waves:** the orchestrator runs `npm run lint:changed` and `npx tsc --noEmit` once all running workers have stopped.
- **Final step:** Step 5 runs every listed test file once, then `npm run test:sim`. Never `npm run test:all`. Tests use Vitest, never Jest.

Relevant skills and docs: `app/js/games/minion_battles/AGENTS.md` ("Build the engine, not the feature"), **creating-an-ability**, `app/js/games/minion_battles/card_defs/SKILL.md` (registration), `abilities/AGENTS.md` (CastBehaviours, archetypes), **working-with-hitboxes**, **ability-tests**, **time-dilation** (cast elapsed via `getCastElapsedAt`), `.claude/skills/narrative/writing-style-abilities/STYLE.md` (tooltips).

## Follow-ups (not in this plan)

- Narrow `landAreaStrike` (`abilities/areaStrike.ts`) to take `Pick<Unit, 'id'>` and `CircleHitbox.getUnitsInHitbox` to `Pick<Unit, 'id' | 'teamId'>`, then delete the local copies in `defineLobbedBlast.ts`.
- Move Bramble (0008) onto `defineLobbedBlast` with a `{ kind: 'tiles' }` footprint and `onLanded` for thorns. Disease Cloud (1103) is the next candidate after that.
