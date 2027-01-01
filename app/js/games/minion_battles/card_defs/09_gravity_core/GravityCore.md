# Gravity Core (Ability group **09**)

This folder is **`09_gravity_core`**: all player-facing Gravity skill cards use **4-digit ids starting with `09`** (`AbilityGroupId.Gravity` in `card_defs/AbilityGroupId.ts`). The narrative name is “Gravity Core” or “gravity skills.”

For long-form design history and locked decisions, see `docs/gravity-tree-brainstorm.md`.

## Player profile

Gravity Core is for players who want to **choreograph the battlefield** — repositioning enemies, applying CC, and punishing positioning mistakes with follow-up damage. The fantasy is spatial power: “I moved that enemy exactly where I wanted, and now it’s paying for it.” Value scales with terrain and other units on the field, not just flat numbers.

Gravity is a **control kit**, not a primary damage kit. Damage exists to punish the mistakes the kit creates (collisions, CC windows). It works with any primary weapon — Shield (hold ground, peel), Rock (line up throws), Stick (pull stragglers into melee range).

## Ability spine

The tree ships seven abilities on a simple spine, plus upgrade nodes (Repulse, Wide Locus, Leaden Shield, Landslide) that modify an existing ability via `AbilityModifier` instead of adding a new card:

| Card id | Ability | Research unlock | Role |
|---------|---------|-----------------|------|
| **0902** | **Force Push** | **Gravity Core** (tier 1) | Two-step **aimed fling** — pick enemy, then landing pixel — with unit/wall collision damage (only ability with collision damage) |
| **0901** | **Gravity Locus** | **Gravity Locus** node (tier 2) | Non-interrupting **nudge** field at a point (a 1.7s cast, 0.7s windup; the locus is picked at the end of the windup, then it deploys a field that pulses for `GRAVITY_LOCUS_FIELD_DURATION`s after the cast ends); Push/Pull via Ability Mode. Pull: a circle (`GRAVITY_LOCUS_FIELD_RADIUS`) that draws enemies in every 0.25s. Push: a square split down the aim line (`GRAVITY_LOCUS_PUSH_LENGTH` x `GRAVITY_LOCUS_PUSH_WIDTH`, centred on the locus, facing the aim) that shoves enemies 20px sideways, away from the aim line, every 0.5s. Both deal `GRAVITY_LOCUS_FIELD_TOTAL_DAMAGE` (4) to enemies inside, in 1-damage ticks every few pulses |
| **0901** | **Gravity Locus + Repulse** | **Repulse** node (tier 3, requires Gravity Locus) | Ends the field with a stronger final pulse (`explosionDamageFlat`, gated by the `GravityRepulse` ability tag). Pull: the growing ring detonates with `knockbackTier`. Push: the last pulse deals the explosion damage and shoves `GRAVITY_LOCUS_REPULSE_FINAL_NUDGE_MULT` (2x) as far. The field keeps its full duration — see `buffs/GravityLocusFieldBuff.ts` |
| **0901** | **Gravity Locus + Wide Locus** | **Wide Locus** node (tier 12, requires Gravity Locus) | `widthMult` 1.5 (Pull radius 82.5 → 123.75, Push width 165 → 247.5) and `lengthMult` 2 (Push length 165 → 330, growing forward only: its back edge stays put) |
| **0903** | **Lift** | **Lift** node (tier 2) | **Lift** + hard CC + slam on up to 5 enemies in a circle around the caster (`GRAVITY_INVERSION_AOE_RADIUS`, 76.05px (45 x 1.3 x 1.3)), costs `GRAVITY_INVERSION_GRAVITY_COST` (4) Gravity. After the 0.4s windup a `confirmAtCaster` select pauses to confirm who the circle holds, so ITS plays the windup first. Units land where they hang and are stunned for 1s on landing. 40px bigger than the original 76.05px circle |
| **0904** | **Gravity Shield** | **Gravity Core** (tier 1, with Force Push) | Ally (or self) **Constant Shield** (`buffs/constantShield.ts`) — refills to `GRAVITY_SHIELD_FLOOR` (2) after every hit for `GRAVITY_SHIELD_DURATION_SECONDS` (6) seconds or `GRAVITY_SHIELD_MAX_HITS` (5) hits, whichever comes first; each of the first `GRAVITY_SHIELD_REFUND_BLOCKS` (2) attacks it absorbs refunds `GRAVITY_SHIELD_BLOCK_GRAVITY_REFUND` (4) Gravity to the caster |
| **0906** | **Ease Burdens** | **Ease Burdens** node (tier 12, requires Gravity Core) | Ally (or self) **focal haste**: applies `TimeDilationBuff` (`TIME_DILATION_PRESETS.focalHaste2x`: tempo 2, 3 s world time), costs `EASE_BURDENS_GRAVITY_COST` (3) Gravity, 1 use per round. Timing: a 0.7s charge under the spell circle; the ally is picked at 0.3s (`pickAtEntry`) and the haste lands at 0.7s, with no cooldown. The ally acts twice as fast and world pace drops to 0.5 while it lasts. The ability only applies the buff; everything else is the time system (`game/time/AGENTS.md`). Re-applying from the same source refreshes rather than stacks |
| **0905** | **Collapse** | **Collapse** node (tier 2) | Single-click **cone gather** — pulls up to 3 enemies nearest the cursor into an arc in front of the caster (aimed knockback), flat damage, then brief **Stagger** |
| **0907** | **Singularity** | **Singularity** node (tier 11, requires Gravity Core) | Slow **micro black hole** launched along the aim (costs `SINGULARITY_GRAVITY_COST` (4) Gravity, 2 uses per round): 4 damage and a heavy (tier-3) knockback to the first 5 enemies it touches (later ones are only knocked back), and up to 4 pulses on each enemy near its edge, each dealing 1 damage and a weakening tug toward its centre (an enemy it hits is no longer tugged, but still takes its pulses' damage) |
| **0904** | **Gravity Shield + Leaden Shield** | **Leaden Shield** node (tier 12, requires Gravity Core) | Hit limit 5 → 7 (`shieldHitsFlat`), duration 4 → 6 seconds (`durationMult` 1.5), and the 3 Gravity refund pays on each of the first 4 blocks instead of the first 2 (`triggerCapFlat` 2, added to the refund rule's `maxTriggers`) |
| **0905** | **Collapse + Landslide** | **Landslide** node (tier 12, requires Collapse) | Damage 8 → 12 (`damageFlat`), targets 3 → 5 (`maxTargetsFlat`), cone reach x1.5 (`rangeMult`, landing clamp follows) |

Force Push and Gravity Locus share the same **Ability Mode** toggle (`'push' | 'pull'`), set per cast during targeting — distinct from static research `AbilityModifier` tweaks. Lift and Gravity Shield have no mode toggle.

## Mechanics in play

| Theme | Role in Gravity Core |
|--------|----------------------|
| **Grazing resource** | Proximity to enemy units and projectiles fills **gravity** continuously; projectiles pay out more than units. Constants in `gravityConstants.ts`; logic in `resources/Gravity.ts` via `Resource.onTick`. |
| **Casting slow** | Force Push, Gravity Locus, Lift, Gravity Shield, and Singularity move at `GRAVITY_CAST_MOVE_MULT` (0.25, the `heavy` windup preset) until the cast's cooldown ends. The locus field and a Lift hang continue after that window. |
| **Ability Mode** | Per-cast Push ↔ Pull on abilities that declare `abilityModes`. Behaviours read mode from the **order/active ability**, never live UI state — deterministic for multiplayer replay. |
| **Nudge** | Subtle reposition via `applyNudgeToUnit` — **not CC**: no path clear, no ability interrupt, no armour spent. Armoured (or `CcImmune`) bosses shrug it off until they are Exposed (`resistsNudge`). Visual: faint `NudgeArrowEffectDef`, **no trail**. |
| **Repulse (Gravity Locus upgrade)** | With the `GravityRepulse` tag active the field ends with one stronger pulse in `GravityLocusFieldBuff.onBeforeExpire` (`repulse.finish`). Pull (`detonate`): the radius starts small and widens over the field's life — a growing ring — then detonates: flat damage + knockback (tier from research) for every enemy inside the full radius, plus a violet ring `Explosion`. Push (`finalPulse`): the last regular pulse is replaced by one that deals the flat damage and nudges twice as far. |
| **Launch / knockback** | Force Push uses **aimed** knockback (tier-3 CC gate, custom vector/air-time to reach the chosen landing pixel, capped at ~1.25× tier-3 displacement) with opt-in unit collision + terrain bounce events. Visual: no generic motion-streak def exists (Collapse flings use the violet `FlingTrail` effect + tether ribbon; other launches use their own effects); clash spark vs wall dust/crack for collision types. |
| **Lift** | Lift applies `LiftedBuff` (hard CC, suspended airborne) then slam damage, nearby magnitude-1 knockback, and `unit_slam_landed`. Visual: `LiftColumnEffectDef` telegraph; violet `howlShockwaveEffectDef` on landing. |
| **Gravity Shield** | Ally-targeted Constant Shield (`createConstantShield`, `theme: 'gravity'`): it refills to `GRAVITY_SHIELD_FLOOR` after every hit, so each hit is reduced by 2, until `GRAVITY_SHIELD_MAX_HITS` absorbs or `GRAVITY_SHIELD_DURATION_SECONDS` (6s) ends. The shield carries a `source` (caster + 0904), so any absorb from an attack fires 0904's `ON_BLOCK_SUCCESS` rules with the caster as `caster`; a `maxTriggers: 1` condition (counted on the shield) makes the Gravity refund once per shield. Visual: violet pulse shell (not the blood-mage shimmer); apply burst uses violet `howlShockwaveEffectDef`. |
| **Collapse** | Single-click cone gather (0905). Timing: windup 0.25s, release beat 0.02s (Instant), cooldown 0.08s (ends 0.1s before the 0.2s fling lands; this is the **Combos to melee** decision point: `conditionalCancel` via `buildComboToTagCancelDef({ tag: 'melee', condition: castHitAtLeast(1) })`, hit count recorded on `castPayload` by `recordCastHits`), then a 0.4s slow recovery (`MOVEMENT_PENALTY` 0.8) that a melee cancel skips; a miss, Wait or no pick eats the full 0.75s cast. Targets: `selectNearestToPointInCone` (3 nearest the cursor, in a 143px / 59.5° cone), landing: `computeArcLandingSlots` (centre slot for the nearest), movement: tier-3 aimed knockback with `durationOverride`, no unit collision, 8 flat damage, then `tryApplyStagger` (fling + 0.4s; armoured bosses absorb it, Exposed bosses extend Exposed). Visual language (all `GRAVITY_VIOLET`, no camera effects): windup cone telegraph tightens inward; release = `ConeCollapse` wave + `TetherRibbon` per target; arrival = delayed small `HowlShockwave` + `TerrainImpact` dust at each slot. |
| **Singularity** | Projectile orb (0907). Timing: 1.1s windup under the spell circle (`SINGULARITY_SPELL_CIRCLE_INTENSITY`), the aim is picked as it ends (`pickAtEntry`), 0.05s launch beat, 0.6s cooldown; `heavy` windup movement until the cast ends. The orb leaves from the caster's edge and drifts `SINGULARITY_SPEED` (55 px/s) for `SINGULARITY_LIFETIME` (3.5s), always its full range. Everything is projectile data, no ability logic: **radius over flight** (`Projectile.radiusOverFlight`, `projectileRadiusCurve.ts`: 14 -> 7 px, linear in travel progress; the hitbox is the orb's black core, the soft halo round it, about 33 -> 17 px, is only an effect), **hit policy** (`damagingHits: 5`, overflow `knockbackOnly`: each enemy once; past the 5th it keeps going and only knocks enemies back; `knockback` tier `SINGULARITY_KNOCKBACK_TIER` (3) along its travel), and a **gravity well** (`Projectile.gravityWell`, `projectileGravityWell.ts`): every 0.25s each enemy whose edge is within `SINGULARITY_PULL_REACH` (40 px) of the orb's edge gets a nudge toward the centre (never past it), its n-th nudge `SINGULARITY_PULL_NUDGES[n]` px (7, 5, 4, 3), so 4 pulses at most per enemy, and each pulse reaches at most `SINGULARITY_PULSE_MAX_TARGETS` (5) enemies, nearest first (`maxTargetsPerPulse`); each pulse also deals `pulseDamage` (`SINGULARITY_PULL_DAMAGE`, 1) as the projectile's attack (blockable, hit events). Nudges respect `resistsNudge`. `releaseOnHit` stops tugging enemies the orb has struck (knockback-only hits included), so a knocked-back enemy is never dragged back in, but they still take their remaining pulses' damage. Per-enemy counts are serialized on the projectile. Visual: the **Lensed orb** (plan 0015), one pure model `game/projectiles/projectile_defs/lensedOrb.ts` painted by `paintLensedOrb` (`effect_defs/lensedOrbSpecks.ts`): a void core (the hitbox, `holeShare` 1) under a breathing halo (`haloShare`, an effect only), and world-fixed ground specks bent by a lens inside the pull radius. `singularityDef.ts` draws it in flight; `onExpire` leaves the specks to fade (`LensedOrbSpecks` effect). The ability's `renderActivePreview` grows the orb from nothing to full size over the windup: on the caster's centre while the aim is still to be picked (`missingSelectLabels`, interactive target select on), or out toward a pick that came with the order, ending `SINGULARITY_HELD_SHARE` of the way to the launch point. While its owner aims, `renderTargetingPreviewSelectedTargets` draws it shifted out toward the cursor instead. |

### Push vs Pull semantics (reference point per ability)

- **Gravity Locus**: Pull nudges in toward the locus (enemies stop there, never overshoot); Push nudges sideways, away from the aim line through the locus ("parting the waves"; units on the line go to the `+across` side). Shapes and directions are data: `game/fieldShapes.ts`.
- **Force Push**: two-step targeting — enemy within caster range, then a **landing pixel** anchored on that unit (max ~84 px). No Push/Pull mode; direction follows the aim line.
- **Lift**: no mode toggle. Units land straight down where they hang, then take a 1s stun (`GRAVITY_INVERSION_LANDING_STUN_SECONDS`, weak CC gate so boss armour is untouched).

## Resources

### Gravity (`resourceId: 'gravity'`)

- **Role**: Gravity’s combat resource (0–12, violet `#a855f7`, `Atom` icon). The max (12) and the starting amount (0) are the Gravity Core’s `resourceGrants` (`018_core_gravity.ts`).
- **Gain**: Touhou-style **grazing** — nearest living enemy unit and nearest enemy projectile by raw edge-to-edge distance every tick; lerp from max rate at `GRAVITY_GRAZE_MIN_DISTANCE` down to floor `GRAVITY_MIN_PER_ROUND` at `GRAVITY_GRAZE_MAX_DISTANCE`; `ratePerRound = max(rateUnits, rateProjectiles, GRAVITY_MIN_PER_ROUND)`.
- **Numbers**: All tuning in `09_gravity_core/gravityConstants.ts` — single source of truth for cards and `Gravity` resource class.

## Visual language (violet `#a855f7`)

- **Orbiting orbs** are the hallmark of the gravity tree. A few small violet orbs circle the body or point gravity is acting on, so the effect reads as gravity even when the rest of the move is a ring, a trail, or a field. Force Push’s hover carry is the first use (`UnitRenderer` draws them while a unit is in hover flight). Reuse that orbit on new gravity visuals instead of inventing a different sparkle.
- **Nudge vs launch**: nudges use understated `NudgeArrowEffectDef` (ghost arrow, no trail); launches get real trails/impact visuals — the absent trail signals “not real CC.”
- **Locus field**: `game/effect_defs/gravityLocusField.ts` — one ground effect per field (refreshed by the buff each frame, never stacked), in the spell circle's violet and starlight ("Event Horizon"): Pull is the spell circle's vortex at its lightest round a small black hole at the locus, Push parts starlight motes off the aim line, and each Push pulse adds a chevron wave. Tuning: `GRAVITY_LOCUS_FIELD_LOOK`. Storybook: Effects > Gravity Locus field.
- **Collisions** (Force Push only): `CollisionClashEffectDef` for unit-vs-unit; `TerrainImpactEffectDef` for wall hits.
- **Lift**: `LiftColumnEffectDef` under lifted units for the full float window.

## How to create or change Gravity Core skills

1. **Read this file** when touching any **`09xx`** card, shared Gravity constants, or Gravity-related engine hooks.
2. **Ids**: New cards use `09` + two-digit index; register the ability in `abilities/AbilityRegistry.ts` and the card in `card_defs/index.ts` (see `card_defs/SKILL.md`).
3. **Tuning shared by the whole tree**: prefer `09_gravity_core/gravityConstants.ts` instead of magic numbers in a single ability file.
4. **Co-locate** the card under `09_gravity_core/####_Name/####Ability.ts`.
5. **Tests**: add co-located `####Ability.test.ts`; use the **ability-tests** skill for scenario coverage.

## Where Gravity Core diverges from common patterns

- **Collision damage is event-authored**: Force Push listens to `forced_movement_unit_collision` / `forced_movement_terrain_collision` — the engine emits events only when the cast opts in; other knockbacks never deal collision damage implicitly.
- **Nudge is not knockback**: use `applyNudgeToUnit`, not a smaller knockback tier.
- **Pull at locus**: locus pull clamps at the reference point; Force Push uses anchored pixel aim, not a global Push/Pull toggle.
- **Locus field outlives its cast**: the ~1s cast applies `GravityLocusFieldBuff` (`buffs/`) to the caster; the buff's `onGameTick` drives the pulses and field visual for the remaining field duration and is serialized with the unit. Field damage is spread across pulses by `getSpreadDamageForPulse` (ticks start on pulse 1; the last tick usually lands before the last pulse), derived from elapsed time so it needs no extra serialized counter.

## Pattern for other skill trees

When adding a new `AbilityGroupId` line:

- Use folder name **`NN_short_name/`** (two-digit group + short slug).
- Add **`<Name>Core.md`** inside that folder (this file is the template for **09** / Gravity).
- Link the doc from `card_defs/SKILL.md` under **Skill trees and `AbilityGroupId`**.
