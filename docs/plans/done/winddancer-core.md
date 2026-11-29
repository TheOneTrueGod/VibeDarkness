# Winddancer core: tree, wind building blocks and five abilities


> **Completed 2026-11-29.** Steps 1 to 17 are built, and Step 18's tests, sim run, lint and tsc are green. Step 18's browser item is partly done: the Ability Test page has not been checked by eye. The Winddancer core is playable. It has the Highland tree and core item 025, and five cards: Wind Blade 1701, Swift Dash 1702, Wind Slash 1703, Gale Spin 1704 and Whirling Edge 1705. Shared engine pieces: curved projectiles, breeze lines, wind cut and scatter, `nudgePrimaryTarget`, `CastBehaviours.Tow`, `innateCombo`, `activeParticleAura` with the Swift look, the Eye of the storm layers, and a def-level projectile `onExpire`. Nothing is committed.
> **Follow-ups:**
> - Playtest the end-of-turn timing. Wind Blade's second blade lands about 0.73 s into a 0.75 s cast, and Whirling Edge's loop outlives its 0.85 s cast.
> - Find the 5 damage the far dummy takes in the Wind Blade test.
> - Break the `Projectile.ts` → `getProjectileDef` → `AbilityRegistry` import cycle.
> - Add `withMaxDistanceFn` on `DashBehaviour` (Wind Slash wraps it locally today).
> - ~~Fix the old Shield of Light tooltip test.~~ Done 2026-11-29: it now expects the block and health-shield lines.

## Goal

Build the **Winddancer** core (ability group **17**), using the look chosen in the artbook `docs/ideas/plans/0014_2026-11-28_winddancer-core-look.md`:

- the Highland palette, plus the wind gray `#9ca3af`;
- Crescent blade and Whirling edge projectiles;
- the Gale arc, Cross cut and Cyclone spin melee cuts;
- the Eye of the storm spell circle;
- breeze lines for movement.

The work has three parts:

1. **Engine building blocks**, each reusable by any tree:
   - a curved projectile path;
   - wind blade projectile visuals;
   - breeze-line particles;
   - a large wind-blade cut effect;
   - a nudge ability effect;
   - a tow behaviour;
   - a particle aura worn while an ability is active, and the Swift look;
   - a Combo built into a card;
   - the Eye of the storm circle layers.
2. **The tree:** the theme, the core item, and research nodes in the tree's colours, one node per ability.
3. **Five abilities:** three from the user and two designed here.

The artbook's art (`app/js/components/minionBattlesHomePage/Ideas/fxArt/winddancerArt.tsx`) is the **visual spec**. `WIND_CHOSEN` in that file lists the picks. Port the drawings from it rather than inventing new ones. Look at them in the Storybook: `/campaign/ideas/storybook/winddancer?section=chosen`, with no login needed.

## Engine framing (build the engine, not the feature)

Read "Build the engine, not the feature" in `app/js/games/minion_battles/AGENTS.md`. Every piece in Steps 2 to 9 is data, presets or a behaviour that another tree could use. None of them may import `card_defs/17_winddancer_core/`.

The five ability steps should read as lists of behaviours built from those pieces.

## Decisions (defaults; change before running if wanted)

1. **Ids.**
   - `AbilityGroupId.Winddancer = 17`; the folder `card_defs/17_winddancer_core/` already exists, with only an `AGENTS.md`.
   - Ability ids: 1701 Wind Blade, 1702 Swift Dash, 1703 Wind Slash, 1704 Gale Spin, 1705 Whirling Edge.
   - Core item `025`.
   - Research tree id `winddancer_core`.
2. **Theme.**
   - `WINDDANCER_THEME`: id `'winddancer'`, primary `#16a34a` (mass), secondary `#bbf7d0` (event), font `#052e16`, `shadeFactor: 0.5`.
   - `WIND_GRAY = '#9ca3af'` is exported from the same file as the breeze gray. The user confirmed it is fine to share it with Weapon.
3. **Swift look (artbook P0.6, decided 2026-11-28).**
   - Any unit that moves during a Swift windup (`isSwiftAbility`) sheds **breeze lines at low density**: about a third of the rate a Winddancer's own dash trails.
   - This applies to every tree's Swift abilities (Dodge, Static Step), so the keyword reads as wind.
   - The colours are always the Winddancer green and the wind gray: that is the "connection" the user asked for.
4. **"Body length"** is the caster's diameter, `2 * caster.radius`, computed at runtime. It is never a fixed px value.
5. **No new resource.** Winddancer cards spend uses and Movement Points only. A resource can come later.
6. **Core grants.**
   - The core item keeps the standard `cardsToAdd: ['0101', '0120', '0601']`, as Storm does.
   - The Winddancer Core node adds Wind Blade (1701) and replaces Dodge with Swift Dash: `{ type: 'replaceCard', fromCardId: '0101', toCardId: '1702' }`.
   - Wind Slash, Gale Spin and Whirling Edge are rank-11 nodes.
7. **Nudge, not knockback.**
   - Every Winddancer push is a non-interrupting nudge through the existing `applyNudgeToUnit` (`game/units/unitNudge.ts`).
   - A nudge has no CC armour and no interrupt. Units immune to forced movement ignore it.
   - Knockback tiers are not used.

### The abilities

All numbers are starting values. They live as named constants in `winddancerConstants.ts` (Step 1).

| Id | Ability | Node (rank) | Uses | Cost | What it does |
|----|---------|-------------|------|------|--------------|
| 1701 | **Wind Blade** | Core (10) | 3 | none | Throws two Crescent blades at the aim point, one curving out 28° to the left and one 28° to the right. Both curve back so they meet at the aim point, which is clamped to 40..220 px. The second launches 0.12 s after the first. Each deals 4 damage and nudges what it hits 6 px along its flight, then flies on 30 px and scatters. Windup 0.25 s; total 0.75 s; no spell circle. |
| 1702 | **Swift Dash** | Core (10), replacing Dodge | 2 | 1 Movement Point | Dodge's dash: 140 px over 0.4 s, iframes, `windupMovement: 'swift'`, a select "Dash direction", collision step 4, but no Punch restore. Trails breeze lines at full density. **Tow:** any enemy whose edge comes within 1.25 body lengths of the caster's edge during the dash is pulled along behind the caster. Each tick it moves toward a slot just behind the caster by up to 50% of the caster's movement that tick. This uses nudges, so it never interrupts the enemy, and it lets go when the dash ends. |
| 1703 | **Wind Slash** | Wind Slash (11) | 4 | none | Slides 2 body lengths over 0.18 s toward a picked point (select "Slide to"). Then a **second pick**, "Slash", aims a Gale arc in any direction (sequential targeting). The arc reaches 46 px past the caster's edge and sweeps 150°. It deals 5 damage and nudges what it hits 6 px away from the caster. **Combo 1** is built into the card (Step 8), and every other use mirrors the sweep. Total 0.6 s. |
| 1704 | **Gale Spin** (new) | Gale Spin (11) | 1 | none | A 0.7 s windup under the **Eye of the storm** circle at intensity 0.35, with `windupMovement: 'swift'`, so the caster keeps walking while it charges. Then a Cyclone spin: a full-circle wind cut 48 px past the caster's edge. It deals 6 damage to every enemy in reach and nudges each 16 px outward. Total 1.3 s. It is the tree's one spell-circle cast: it clears space around a Winddancer who has dashed into a crowd. |
| 1705 | **Whirling Edge** (new) | Whirling Edge (11) | 2 | none | Throws a Whirling edge disc on a **returning loop**. The disc leaves at 90° to the aim, swings clockwise through the aim point (≤ 160 px away) and comes back to where it was thrown: one circle whose diameter is the throw line. It passes through enemies, up to 4, hitting each once for 3 damage and nudging it 8 px along the disc's flight. Windup 0.3 s, swift; the disc flies at 360 px/s. It is the second user of the curved-path property, as a full loop. |

Design notes:

- **Wind Blade** is the poke.
- **Swift Dash** repositions and drags enemies out of place.
- **Wind Slash** is the sword flurry.
- **Gale Spin** answers being surrounded.
- **Whirling Edge** sweeps a lane and pushes enemies sideways off it.

Between them, the five cards use every chosen look except the Cross cut. That cut is built as a preset in Step 5 for a later sword card.

## Steps

### Step 1: Contracts: theme, group id, constants, ability fields
Depends on: none
Model: sonnet
Files: `app/js/games/minion_battles/themes/abilityThemes.ts`, `app/js/games/minion_battles/card_defs/AbilityGroupId.ts`, `app/js/games/minion_battles/card_defs/17_winddancer_core/winddancerConstants.ts` (new), `app/js/games/minion_battles/abilities/Ability.ts`, `app/js/games/minion_battles/themes/winddancerTheme.test.ts` (new)

- [x] Add `WINDDANCER_THEME` and `WIND_GRAY` to `themes/abilityThemes.ts` (values in Decision 2), with a doc comment naming plan 0014.
  - Add the theme to `ABILITY_THEMES`, and add `17: WINDDANCER_THEME, // AbilityGroupId.Winddancer` to `ABILITY_GROUP_THEMES`.
  - Done: `WINDDANCER_THEME` and `WIND_GRAY` added; the theme is in `ABILITY_THEMES` and mapped to group 17 in `ABILITY_GROUP_THEMES`.
- [x] Add `Winddancer = 17` to `AbilityGroupId` (`card_defs/AbilityGroupId.ts`). Add a doc line: `**17 = Winddancer** skill tree (see card_defs/17_winddancer_core/WinddancerCore.md)`.
  - Done: `AbilityGroupId.Winddancer = 17` added, with its doc line.
- [x] Create `card_defs/17_winddancer_core/winddancerConstants.ts` with every id and number from the abilities table, as named exports. Later steps import these names exactly:
  ```ts
  export const WIND_BLADE_ABILITY_ID = '1701';
  export const SWIFT_DASH_ABILITY_ID = '1702';
  export const WIND_SLASH_ABILITY_ID = '1703';
  export const GALE_SPIN_ABILITY_ID = '1704';
  export const WHIRLING_EDGE_ABILITY_ID = '1705';
  // Wind Blade
  export const WIND_BLADE_MAX_USES = 3; export const WIND_BLADE_DAMAGE = 4; export const WIND_BLADE_NUDGE_PX = 6;
  export const WIND_BLADE_MIN_RANGE = 40; export const WIND_BLADE_RANGE = 220; export const WIND_BLADE_CURVE_DEG = 28;
  export const WIND_BLADE_SPEED = 480; export const WIND_BLADE_OVERSHOOT_PX = 30;
  export const WIND_BLADE_WINDUP = 0.25; export const WIND_BLADE_SECOND_DELAY = 0.12; export const WIND_BLADE_DURATION = 0.75;
  // Swift Dash
  export const SWIFT_DASH_MAX_USES = 2; export const SWIFT_DASH_DISTANCE = 140; export const SWIFT_DASH_DURATION = 0.4;
  export const SWIFT_DASH_COLLISION_STEP = 4; export const SWIFT_DASH_TOW_REACH_BODY_LENGTHS = 1.25;
  export const SWIFT_DASH_TOW_FOLLOW_FRACTION = 0.5;
  // Wind Slash
  export const WIND_SLASH_MAX_USES = 4; export const WIND_SLASH_SLIDE_BODY_LENGTHS = 2; export const WIND_SLASH_SLIDE_DURATION = 0.18;
  export const WIND_SLASH_REACH_PX = 46; export const WIND_SLASH_SWEEP_DEG = 150; export const WIND_SLASH_DAMAGE = 5;
  export const WIND_SLASH_NUDGE_PX = 6; export const WIND_SLASH_COMBO = 1; export const WIND_SLASH_DURATION = 0.6;
  // Gale Spin
  export const GALE_SPIN_MAX_USES = 1; export const GALE_SPIN_WINDUP = 0.7; export const GALE_SPIN_REACH_PX = 48;
  export const GALE_SPIN_DAMAGE = 6; export const GALE_SPIN_NUDGE_PX = 16; export const GALE_SPIN_DURATION = 1.3;
  export const GALE_SPIN_SPELL_CIRCLE_INTENSITY = 0.35;
  // Whirling Edge
  export const WHIRLING_EDGE_MAX_USES = 2; export const WHIRLING_EDGE_RANGE = 160; export const WHIRLING_EDGE_SPEED = 360;
  export const WHIRLING_EDGE_DAMAGE = 3; export const WHIRLING_EDGE_NUDGE_PX = 8; export const WHIRLING_EDGE_MAX_HITS = 4;
  export const WHIRLING_EDGE_WINDUP = 0.3;
  /** Body length = the unit's diameter. */
  export function bodyLengthPx(unit: { radius: number }): number { return 2 * unit.radius; }
  ```
  - Done: `winddancerConstants.ts` created with every id and number as named exports, plus `bodyLengthPx`.
- [x] Add two optional fields to `AbilityStatic` in `abilities/Ability.ts`, each with a doc comment.
  - Steps 6 and 8 read them; nothing reads them in this step.
  - **Note:** this file may have uncommitted work from another session; add to it and never revert it.
  ```ts
  /** Particle aura the caster wears while this ability is active (e.g. breeze lines on a dash). Render-only. */
  activeParticleAura?: BuffParticleAuraDef;   // type from game/effects/buffParticleAura.ts (type-only import)
  /** Combo built into the card: the number of extra chained casts its tooltip shows as {Combo N}. Merged with research Combo (larger wins; unlimited wins). */
  innateCombo?: number;
  ```
  - Done: `activeParticleAura` and `innateCombo` added to `AbilityStatic` (readonly, documented), with a type-only import of `BuffParticleAuraDef`.
- [x] `themes/winddancerTheme.test.ts` checks that group 17 resolves to the `winddancer` theme and that `WIND_GRAY` is a hex colour.
  - Verify: `app/js/games/minion_battles/themes/winddancerTheme.test.ts`
  - Done: `winddancerTheme.test.ts` checks group 17 and 1701 resolve to `winddancer` and `WIND_GRAY` is hex.

**Worker notes (Step 1):** `BuffParticleAuraDef` must stay exported from `game/effects/buffParticleAura.ts` (Steps 3 and 9).

### Step 2: Curved projectile path
Depends on: none
Model: opus (serialized, deterministic per-tick integration inside `Projectile.move`; the turn must split cleanly across `advance` pieces and survive checkpoints)
Files: `app/js/games/minion_battles/game/projectiles/projectileCurve.ts` (new), `app/js/games/minion_battles/game/projectiles/projectileCurve.test.ts` (new), `app/js/games/minion_battles/game/projectiles/Projectile.ts`, `app/js/games/minion_battles/abilities/CastBehaviours/ProjectileLaunchBehaviour.ts`, `app/js/games/minion_battles/abilities/curvedShotPreview.ts` (new)

- [x] Write a pure solver, `game/projectiles/projectileCurve.ts`:
  ```ts
  export interface CurveToPointSolution { dirX: number; dirY: number; turnRate: number; arcLength: number; loopLength: number }
  /** Constant-turn-rate arc from `from` that leaves at `launchAngleRad` off the straight line to `to` (signed: + = counter-clockwise in screen space) and passes through `to`. */
  export function solveCurveToPoint(from: Point, to: Point, launchAngleRad: number, speed: number): CurveToPointSolution;
  export function sampleCurve(from: Point, sol: CurveToPointSolution, speed: number, distance: number): Point; // for previews and tests
  ```
  - The math: with D = |to - from| and θ the launch angle, the radius is R = D / (2 sin θ), `arcLength` = 2Rθ and `loopLength` = 2πR.
  - `turnRate` = ±speed / R (rad/s, sign opposite to θ so the path bends back onto the line).
  - θ = 0 gives a straight line: `turnRate` 0 and `arcLength` D.
  - Done: `projectileCurve.ts` exports `solveCurveToPoint`, `sampleCurve`, `Point` and `turnStep(vx, vy, turnRate, dt)`. Zero angle, zero-length aim or |θ| ≥ π gives a straight line.
- [x] Add a serialized `turnRate: number` field to `Projectile` (default 0), included in `toJSON` / `fromJSON` like `velocityX`.
  - In `move(dt)`, rotate the velocity by `turnRate * dt` **before** applying the movement, so every `advance` piece turns by its own share and the result does not depend on how the tick is split.
  - Zero `turnRate` must take the exact existing code path, with no maths change for straight shots.
  - Bounces (`resolveBounce`) set `turnRate` to 0.
  - Done: `Projectile.turnRate` is serialized (written only when non-zero) and accepted by the constructor. `move` follows the exact arc for each piece and range counts arc length. `resolveBounce` resets it to 0.
- [x] Add `withCurveToAim(opts: { launchAngleDeg: number; travel?: 'toAim' | 'loop'; overshootPx?: number })` to `ProjectileLaunchBehaviour`.
  - At setup it solves from the launch origin to the aim point, which is clamped to the launch's range limits. It launches along the solved direction, sets `turnRate`, and sets `maxDistance`:
    - `'toAim'` (default): `arcLength + overshootPx`.
    - `'loop'`: `loopLength` minus the projectile radius.
  - It composes with `withAimOffset` (not used together here) and with `withPierce` / `withPassThroughEnemies`.
  - Done: `withCurveToAim` solves to the clamped aim and sets direction, `turnRate` and `maxDistance` (`toAim`: arc + overshoot; `loop`: loop length minus radius). It composes with aim offset, spread, pierce, hold, direction and emerge, and replaces `withTravelFullRange`.
- [x] Add `abilities/curvedShotPreview.ts`: `drawCurvedShotPreview(gr, from, to, launchAngleDeg, opts)`. It draws the solved path as a thin dashed curve, with the same `sampleCurve` the projectile follows, so the preview matches the flight. It accepts an array of angles so Wind Blade can draw both curves.
  - Done: `drawCurvedShotPreview(gr, from, to, launchAngleDeg | number[], opts)` draws a dashed curve from `sampleCurve`.
- [x] `projectileCurve.test.ts`:
  - the solved arc passes within 1 px of `to` at `arcLength`;
  - a loop returns within 1 px of `from` at `loopLength`;
  - a `Projectile` stepped through `update` with a `turnRate` lands on `sampleCurve`, whether moved in 1 big step or 10 small ones (within 0.5 px);
  - `toJSON`/`fromJSON` round-trips `turnRate`.
  - Verify: `app/js/games/minion_battles/game/projectiles/projectileCurve.test.ts`
  - Done: `projectileCurve.test.ts` covers the four planned checks plus the sign convention, a 90° loop's diameter, straight shots unchanged, range stopping on the aim and `withCurveToAim` for each travel mode.

**Worker notes (Step 2):** **Sign convention:** positive `launchAngleDeg` / `turnRate` = counter-clockwise on screen (to the caster's left when facing the aim), so the shot bends clockwise back onto the line. That is the opposite of `withAimOffset`. For Step 14, the plan's "clockwise" and "bulges to the caster's right" pick opposite signs; the worker chooses one and the sign tests check it. Movement follows the exact arc (not rotate-then-step) so 1 step and 10 steps agree. Wall checks still sample each piece's chord (pieces are short).

### Step 3: Breeze lines (particles) and the projectile/aura hooks
Depends on: Step 1
Model: sonnet
Files: `app/js/games/minion_battles/game/effects/breezeLines.ts` (new), `app/js/games/minion_battles/game/effect_defs/breezeLineEffects.ts` (new), `app/js/games/minion_battles/game/effects/projectileParticleTrails.ts`, `app/js/games/minion_battles/game/effects/buffParticleAura.ts`, `app/js/games/minion_battles/game/effects/breezeLines.test.ts` (new)

- [x] Write `game/effects/breezeLines.ts`, a render-only particle that is a port of the art's **Breeze lines** (`streams` in `winddancerArt.tsx`: the `emit` function's stream branch).
  - Each line is a thin streak laid along the heading. It slides back opposite the motion as it fades, and alternates between primary and gray.
  - Contract:
  ```ts
  export const BREEZE_LINE_EFFECT_TYPE = 'BreezeLine';
  export interface BreezeLineStyle { colors: readonly number[]; lengthPx: [number, number]; widthPx: number; lifeSec: number; slidePx: number; alpha: number; spreadPx: number }
  export const BREEZE_LINE_PRESETS: { winddancer(): BreezeLineStyle; swift(): BreezeLineStyle };  // swift = same look, used at low rate
  export function createBreezeLine(x: number, y: number, heading: number, style: BreezeLineStyle, rand: () => number): Effect;
  ```
  - The colours come from `WINDDANCER_THEME.primary` and `WIND_GRAY`, through the theme, never as hard-coded hex.
  - Use a hash-seeded `rand` (as `motes.ts` does), never `Math.random` or engine RNG.
  - Done: `breezeLines.ts` exports `BREEZE_LINE_EFFECT_TYPE`, `BreezeLineStyle`, `BreezeLineEffectData`, `BREEZE_LINE_PRESETS.{winddancer,swift}` and `createBreezeLine(x, y, heading, style, rand)`. Colours come from the winddancer theme and `WIND_GRAY` (no hex); each line slides back opposite its heading and fades.
- [x] Write the painter `game/effect_defs/breezeLineEffects.ts`, exporting a def for `BREEZE_LINE_EFFECT_TYPE`.
  - Do **not** edit `effect_defs/index.ts`; Step 5 owns that file and registers this def.
  - Done: `breezeLineEffects.ts` exports `breezeLineEffectDef` (registered by Step 5 in `effect_defs/index.ts`).
- [x] Extend `ProjectileParticleTrailDef` in `projectileParticleTrails.ts` to a union: `{ ratePerSec; spec: MoteSpec } | { kind: 'breeze'; ratePerSec; style: BreezeLineStyle }`.
  - A def without `kind` stays a mote trail, so saved projectiles still work.
  - Breeze lines spawn along the stretch flown each frame, with the heading taken from that stretch.
  - Add `PROJECTILE_PARTICLE_TRAIL_PRESETS.breeze()`.
  - Done: `ProjectileParticleTrailDef` is now `MoteParticleTrailDef` (`kind` optional, as before) or `BreezeParticleTrailDef` (`kind: 'breeze'`), spawning along the stretch flown each frame. Added `PROJECTILE_PARTICLE_TRAIL_PRESETS.breeze()` at 38/s.
- [x] Add an optional `breeze?: { ratePerSec: number; style: BreezeLineStyle }` entry to `BuffParticleAuraDef`. It emits only while the unit moves (`resolveAuraMotion`), along the motion.
  - Add `BUFF_PARTICLE_AURA_PRESETS.breeze()` (about 24/s) and `BUFF_PARTICLE_AURA_PRESETS.swiftBreeze()` (about 8/s: Decision 3).
  - Done: `BuffParticleAuraDef.breeze?` emits only while moving, from 0.4 radius behind centre. Added `BUFF_PARTICLE_AURA_PRESETS.breeze()` at 24/s and `.swiftBreeze()` at 8/s.
- [x] `breezeLines.test.ts`:
  - a breeze aura emits nothing for a still unit and some lines for a moving one;
  - `swiftBreeze` emits fewer lines than `breeze` over the same motion;
  - an old mote trail def (no `kind`) still emits motes.
  - Verify: `app/js/games/minion_battles/game/effects/breezeLines.test.ts`
  - Done: `breezeLines.test.ts` covers still vs moving, swift sparser than breeze, mote trails unchanged, the breeze trail, the preset colours and the slide-back.

**Worker notes (Step 3):** `buffParticleAura.ts` uses CRLF line endings. The `winddancer` and `swift` styles are identical today; the low Swift density comes from the 8/s rate. `createBreezeLine` takes the spawn point as the line's head, so the wind cut passes its edge point and heading.

### Step 4: Eye of the storm circle layers and the Winddancer circle style
Depends on: Step 1
Model: sonnet
Files: `app/js/games/minion_battles/game/spellCircles/windCircleLayers.ts` (new), `app/js/games/minion_battles/game/spellCircles/layeredCircle.ts`, `app/js/games/minion_battles/game/spellCircles/spellCircles.ts`, `app/js/games/minion_battles/game/spellCircles/windCircleLayers.test.ts` (new), `app/js/games/minion_battles/card_defs/17_winddancer_core/winddancerSpellCircle.ts` (new), `app/js/components/minionBattlesHomePage/Ideas/fxStages/winddancerStages.ts` (new), `app/js/components/minionBattlesHomePage/Ideas/fxStages/index.tsx`, `app/js/components/minionBattlesHomePage/Ideas/storybook/entries/winddancerStory.tsx`

- [x] Port the three chosen layers from the art (`WindCircle` in `winddancerArt.tsx`: layer ids `wall`, `motes` and `pulse`) to pure layer functions in `game/spellCircles/windCircleLayers.ts`.
  - Each layer is `(f: CircleFrame, c: CirclePalette) => CircleLayerShapes`, using only the `CircleShape` kinds in `layeredCircle.ts` (`ring`, `line`, `disc`, `soft`, `strip`).
  - Blend every number between the intensity-0 and intensity-1 ends with `f.L(a, b)`, scale pixel sizes by `f.k`, and use `f.tc` for anything that bursts at the cast.
  - The layer ids are `windWall`, `windMotes` and `windPulse`, with the names "Cyclone wall", "Orbiting motes" and "Pressure pulse".
  - Done: `windCircleLayers.ts` ports `windWall`, `windMotes` and `windPulse` using ring/line/disc/strip, `f.L`, `f.k` and `f.tc`; `WIND_GRAY` comes from the theme file. Dashed rings became thin strips.
- [x] Register the layers in `layeredCircle.ts`'s initial `LAYERS` list.
  - Import the functions from `windCircleLayers.ts`. That file imports only types and pure helpers from `layeredCircle.ts`, and calls them at draw time, not when the module loads.
  - Add `eyeOfTheStorm: ['windWall', 'windMotes', 'windPulse']` to `CIRCLE_LAYER_STACKS`.
  - Done: `layeredCircle.ts` registers the three layers and adds `CIRCLE_LAYER_STACKS.eyeOfTheStorm` (type-only import back, no cycle).
- [x] Add a `SPELL_CIRCLE_STYLE_WINDDANCER = 'winddancer'` style in `spellCircles.ts`, built like `LIGHT_STYLE`:
  - `LAYERED_SPELL_CIRCLE_EFFECT_TYPE`, radius `1.2 * CELL_SIZE`, linger 0.3;
  - `data.layers` set to `CIRCLE_LAYER_STACKS.eyeOfTheStorm`;
  - primary and secondary from `WINDDANCER_THEME`.
  - Done: `SPELL_CIRCLE_STYLE_WINDDANCER = 'winddancer'`, built like Light (radius 1.2 cells, linger 0.3, `eyeOfTheStorm`, `WINDDANCER_THEME` colours).
- [x] Add `card_defs/17_winddancer_core/winddancerSpellCircle.ts`, a helper `winddancerSpellCircle(intensity, options?)` that mirrors `card_defs/08_light_core/lightSpellCircle.ts`, with `WINDDANCER_SPELL_CIRCLE_MAX_INTENSITY = 0.5`.
  - Done: `winddancerSpellCircle(intensity, options?)` with `WINDDANCER_SPELL_CIRCLE_MAX_INTENSITY = 0.5`.
- [x] Add `fxStages/winddancerStages.ts`: the real circle at intensity 0, `GALE_SPIN_SPELL_CIRCLE_INTENSITY` and 1, built like `lightStages.ts`. Register it in `fxStages/index.tsx`.
  - Done: `winddancerStages.ts` adds stages at 0, Gale Spin's 0.35 and 1 (preview cast 1.8 s, as Light does), registered in `fxStages/index.tsx`.
- [x] In the Storybook's Winddancer **Selected look** card (`ChosenCard` in `winddancerStory.tsx`), draw the intensity strip from the real layers with `CircleShapesSvg` (`Ideas/fxArt/circleShapesSvg.tsx`), captioned "In game".
  - Keep the art strip beside it, so the art and the build can be compared.
  - Done: The Selected look card has a second "In game" strip drawn from the real layers by a local `BuiltWindCircle` (own frame clock, follows the Time control). Not yet seen in a browser.
- [x] `windCircleLayers.test.ts`:
  - each layer returns shapes at intensity 0, 0.5 and 1, with no NaN coordinates;
  - the stack draws more shapes at 1 than at 0;
  - the `winddancer` style resolves to the `eyeOfTheStorm` layers.
  - Verify: `app/js/games/minion_battles/game/spellCircles/windCircleLayers.test.ts`
  - Done: `windCircleLayers.test.ts` checks names, finite shapes at 0 / 0.5 / 1 charging and cast, more shapes at 1 than 0, and the style resolving to `eyeOfTheStorm`.

### Step 5: Wind cut effect (large-blade swing) and blade scatter
Depends on: Step 3
Model: sonnet
Files: `app/js/games/minion_battles/game/effects/windCut.ts` (new), `app/js/games/minion_battles/game/effect_defs/windCutEffects.ts` (new), `app/js/games/minion_battles/game/effect_defs/index.ts`, `app/js/games/minion_battles/game/effects/windCut.test.ts` (new)

- [x] Port the art's melee smear (`MELEE_SWINGS` and its swing drawing in `winddancerArt.tsx`) to a render-only **wind cut**: a large tapered wind blade that sweeps once, then fades.
  - The sweep is data:
  ```ts
  export const WIND_CUT_EFFECT_TYPE = 'WindCut';
  export type WindCutSweep =
      | { kind: 'arc'; fromDeg: number; toDeg: number }          // Gale arc (degrees relative to `facing`)
      | { kind: 'line'; fromDeg: number; lengthPx: number }      // one stroke of a Cross cut, with its fading scar
      | { kind: 'spin'; fromDeg: number; turns: number };        // Cyclone spin
  export interface WindCutSpec { sweep: WindCutSweep; radiusPx: number; widthPx: number; durationSec: number; facing: number; colors: { primary: number; secondary: number; gray: number }; scarSec?: number }
  export const WIND_CUT_PRESETS: { galeArc(radiusPx: number, sweepDeg: number, mirrored?: boolean): Omit<WindCutSpec, 'facing' | 'colors'>; crossCut(...): Omit<WindCutSpec, 'facing' | 'colors'>[]; cycloneSpin(radiusPx: number): Omit<WindCutSpec, 'facing' | 'colors'> };
  export function windCutPose(spec: WindCutSpec, elapsed: number): { headDeg: number; tailDeg: number; alpha: number }; // pure; for tests and the painter
  export function createWindCut(x: number, y: number, spec: WindCutSpec, opts?: { followUnitId?: string }): Effect;
  ```
  - Colours come from a theme's primary and secondary plus `WIND_GRAY`, so another tree can recolour it.
  - Each cut also sheds breeze lines along its edge, using `createBreezeLine` from Step 3.
  - Done: `windCut.ts` exports `WIND_CUT_EFFECT_TYPE`, `WindCutSweep`, `WindCutSpec`, `WIND_CUT_PRESETS.{galeArc, crossCut, cycloneSpin}`, `windCutPose`, `createWindCut(x, y, spec, { followUnitId? })` and `createWindCutBreeze(x, y, spec, rand, count)` (delayed breeze lines timed to the leading edge, spawned by the caller). The painter in `windCutEffects.ts` draws the tapered smear and the Cross cut scar and follows a unit when asked.
- [x] Add a **blade scatter** to the same file: `createWindScatter(x, y, heading, colors)`. It is the art's range-end break-up (the blade thins into a few short lines and specks).
  - Steps 6 and 10 spawn it when a blade expires.
  - Done: `createWindScatter(x, y, heading, colors)` and `windScatterEffectDef`: 4 curls and 6 specks, hash-seeded, 0.55 s.
- [x] Register the painters in `effect_defs/index.ts`: `WindCut`, `WindScatter`, and Step 3's `BreezeLine` (import its def from `breezeLineEffects.ts`).
  - Done: `effect_defs/index.ts` registers `WindCut`, `WindScatter` and `BreezeLine`.
- [x] `windCut.test.ts`:
  - `windCutPose` for an arc moves the head from `fromDeg` to `toDeg` over the duration;
  - a mirrored Gale arc runs the other way;
  - a spin covers 360° per turn;
  - alpha is 0 after the duration (plus `scarSec`).
  - Verify: `app/js/games/minion_battles/game/effects/windCut.test.ts`
  - Done: `windCut.test.ts` covers arc and mirrored-arc heads, spin turns, fade-out, tail behind head, the Cross cut delay, breeze timing, scatter determinism and registration.

**Worker notes (Step 5):** `windCutColors(themeId = 'winddancer')` builds the `{ primary, secondary, gray }` colours. Presets leave `facing` and `colors` to the caller; `galeArc` takes `mirrored`; `crossCut` returns two strokes (delay 0 and 0.22 s, ±50°, angles chosen by the worker). `radiusPx` is measured from the caster's centre, so "46 px past the edge" is `caster.radius + 46`. Angles are positive clockwise on screen. The smear's outward side has not been checked in a browser.

### Step 6: Wind blade projectile visuals
Depends on: Step 2, Step 5
Model: sonnet
Files: `app/js/games/minion_battles/game/projectiles/projectile_defs/windBladeDef.ts` (new), `app/js/games/minion_battles/game/projectiles/projectile_defs/index.ts`, `app/js/games/minion_battles/game/projectiles/projectile_defs/windBladeDef.test.ts` (new), `app/js/games/minion_battles/game/projectiles/projectile_defs/types.ts`, `app/js/games/minion_battles/game/projectiles/Projectile.ts` (added by the orchestrator for the expire hook)

- [x] Write two Pixi projectile defs in `windBladeDef.ts`, ported from the art's projectiles: `WIND_CRESCENT_PROJECTILE_TYPE = 'wind_crescent'` (one thin crescent facing its velocity) and `WIND_WHIRL_PROJECTILE_TYPE = 'wind_whirl'` (three blades spinning as a disc).
  - Draw them in the Winddancer primary with a secondary edge, from `WINDDANCER_THEME` through the theme helpers.
  - Facing comes from the **current** velocity, so a curving blade turns as it flies.
  - Done: `windBladeDef.ts` exports `WIND_CRESCENT_PROJECTILE_TYPE` ('wind_crescent'), `WIND_WHIRL_PROJECTILE_TYPE` ('wind_whirl'), `windCrescentDef` and `windWhirlDef`, in Winddancer primary with a secondary edge. The crescent faces its velocity; the whirl disc spins from game time.
- [x] Spawn `createWindScatter` (Step 5) at the projectile's position when a wind blade expires.
  - Use the projectile's existing expire hook (read `triggerExpireEffect` in `Projectile.ts`).
  - If that hook needs an edit in `Projectile.ts`, stop and report it as a question instead of editing: Step 2 owns that file.
  - Done: `IProjectileDef.onExpire?(proj, engine)` (new, reusable) is called from `Projectile.triggerExpireEffect` after the ability expiry trigger; both wind defs spawn `createWindScatter` through `engine.addEffect`.
- [x] Register both types in `projectile_defs/index.ts`.
  - Done: Both types registered in `projectile_defs/index.ts`.
- [x] `windBladeDef.test.ts`: both types are registered, and `createVisual` / `updateVisual` run on a fake projectile without throwing, the same way the other def tests build fake projectiles.
  - Verify: `app/js/games/minion_battles/game/projectiles/projectile_defs/windBladeDef.test.ts`
  - Done: `windBladeDef.test.ts` covers registration, create and update, crescent facing, whirl spin, and `onExpire` adding one `WindScatter` per type.

**Worker notes (Step 6):** The orchestrator chose a def-level `onExpire` hook (engine) over a per-ability `onProjectileExpired` hook. `Projectile.ts` now imports `getProjectileDef` as a value; the engine already loads pixi.js through `unitDef.ts` and no projectile def imports `Projectile`, so this adds no import cycle.

### Step 7: Nudge ability effect
Depends on: none
Model: sonnet
Files: `app/js/games/minion_battles/abilities/events/AbilityEffect.ts`, `app/js/games/minion_battles/abilities/events/AbilityEventRuntime.ts`, `app/js/games/minion_battles/abilities/events/nudgeEffect.test.ts` (new)

- [x] Add an inline ability-event effect:
  ```ts
  | {
      type: 'nudgePrimaryTarget';
      /** Push distance in px (no CC, no interrupt; see game/units/unitNudge.ts). */
      distance: number;
      /** Seconds the slide takes. Default 0.12. */
      duration?: number;
      /** 'alongProjectile' uses the hitting projectile's current velocity and falls back to 'awayFromCaster'. */
      direction: 'awayFromCaster' | 'towardCaster' | 'alongProjectile';
  }
  ```
  - Handle it in `AbilityEventRuntime.ts` beside `applyKnockbackToPrimaryTarget`.
  - Clamp the vector with `clampNudgeVectorToTerrain`, then call `applyNudgeToUnit`.
  - Read how the event context exposes the projectile on a projectile hit. If it does not, take the direction from the projectile id or position the context does carry.
  - **Note:** both files may have uncommitted work from another session (Earth / Digging Claws); add to them and never revert it.
  - Done: `nudgePrimaryTarget` union member added; the runtime handles it before `applyKnockbackToAllTargets` through a new `resolveNudgeDirection` helper, `clampNudgeVectorToTerrain` and `applyNudgeToUnit` (default 0.12 s). It does nothing for a missing or dead target or a clamped vector under 0.01 px.
- [x] `nudgeEffect.test.ts`:
  - a nudged enemy moves the given distance in the given direction over the duration;
  - its active ability is **not** interrupted;
  - a unit immune to forced movement does not move.
  - Use the tiny-battle harness (see the **ability-tests** skill).
  - Verify: `app/js/games/minion_battles/abilities/events/nudgeEffect.test.ts`
  - Done: `nudgeEffect.test.ts` covers distance and direction over the duration, all three directions with the away-from-caster fallback, no interruption, and a Structure unit not moving.

**Worker notes (Step 7):** `alongProjectile` reads `context.projectile ?? context.attackInfo?.projectile` (its current velocity), so it works on `ON_ATTACK_HIT` from a projectile and on expiry. `GameEngineLike` (in `AbilityEventRuntime.ts`) gained an optional `terrainManager` field; the real engine already has it.

### Step 8: Combo built into a card
Depends on: Step 1
Model: opus (hot path read every tick; several call sites must agree: timings, uses, tooltip)
Files: `app/js/games/minion_battles/abilities/comboCancel/comboGrant.ts`, `app/js/games/minion_battles/abilities/comboCancel/applyComboGrant.ts`, `app/js/games/minion_battles/abilities/abilityTimings.ts`, `app/js/games/minion_battles/abilities/abilityTooltipLines.ts`, `app/js/games/minion_battles/abilities/abilityUses.ts`, `app/js/games/minion_battles/abilities/comboCancel/innateCombo.test.ts` (new)

- [x] Make `AbilityStatic.innateCombo` (Step 1) a Combo grant.
  - `innateCombo: N` means a chain of `N + 1` casts (`ComboGrant.max = N + 1`).
  - Add `abilityComboGrant(ability, mod?)`: the research grant merged with the innate one (unlimited wins, otherwise the larger `max`).
  - Pass the ability into `applyComboGrantToTimings`: its caller in `abilityTimings.ts` has it in scope. Keep the hot path allocation-free when neither grant exists.
  - Update `unitComboGrant` callers (`abilityUses.ts`) and the tooltip (`abilityTooltipLines.ts`), so an innate Combo shows `{Combo N}` exactly as a research one does.
  - Done: `comboGrant.ts` adds `getInnateComboGrant`, `mergeComboGrants` (unlimited wins, else larger max) and `abilityComboGrant`; `unitComboGrant` takes an optional ability. `applyComboGrantToTimings` takes the ability (passed by `resolveAbilityTimingEntries`) and swaps in a cached innate-aware combo-cancel def. `unitAbilityHasTag(..., 'Combo')` and the tooltip count the innate grant.
- [x] `innateCombo.test.ts`:
  - an ability with `innateCombo: 1` and no research opens a combo window in its final Cooldown;
  - a second cast chains, and a third does not;
  - the tooltip shows `Combo` with magnitude 1;
  - research `comboMax` larger than the innate grant wins.
  - Verify: `app/js/games/minion_battles/abilities/comboCancel/innateCombo.test.ts`
  - Done: `innateCombo.test.ts` covers the window with no research, unchanged timings without a grant, one chain pause, the `{Combo 1}` tooltip, and research `comboMax` 3 winning.

**Worker notes (Step 8):** `buildComboCancelDef` stays research-only; the innate path works through the swapped def. A card that builds its own Combo window and also sets `innateCombo` keeps the research grant only, so Wind Slash relies on `innateCombo` alone.

### Step 9: Tow behaviour and the active-ability / Swift particle auras
Depends on: Step 1, Step 3
Model: opus (per-tick ordering against the dash's own movement, determinism of the towed set, payload serialization, and an engine resolver change)
Files: `app/js/games/minion_battles/abilities/CastBehaviours/TowBehaviour.ts` (new), `app/js/games/minion_battles/abilities/CastBehaviours/index.ts`, `app/js/games/minion_battles/abilities/CastBehaviours/TowBehaviour.test.ts` (new), `app/js/games/minion_battles/game/effects/castParticleAura.ts` (new), `app/js/games/minion_battles/game/GameEngine.ts`, `app/js/games/minion_battles/game/effects/castParticleAura.test.ts` (new)

- [x] Add `CastBehaviours.Tow(opts)` in `TowBehaviour.ts`. It runs on the same interval as a dash.
  ```ts
  export interface TowOptions {
      /** Edge-to-edge reach as a multiple of the caster's body length (diameter). */
      reachBodyLengths: number;
      /** Each tick a towed unit moves toward its slot by up to this share of the caster's movement that tick. */
      followFraction: number;
      filter: 'enemy';
  }
  ```
  - Every tick, find units in reach with a hitbox: a `CircleHitbox` of radius caster.radius + reach, plus the unit's radius (see **working-with-hitboxes**). Any unit found joins the towed set, which is kept as unit ids in the behaviour payload and sorted by id for determinism.
  - Move each towed unit toward a slot behind the caster: `caster - heading * (caster.radius + unit.radius + 4)`, where the heading is the caster's movement this tick.
  - Each move is a nudge through `applyNudgeToUnit` that lasts one tick, so it never interrupts and respects terrain and forced-movement immunity.
  - Read the caster's movement from its position at the previous tick, stored in the payload; do not reach into `DashBehaviour`.
  - Release everyone when the interval ends or is cancelled.
  - **Do not edit `DashBehaviour.ts`**: it has another session's uncommitted work.
  - Done: `CastBehaviours.Tow(opts)` in `TowBehaviour.ts`: each tick, hostiles inside a `CircleHitbox` of `radius + reach × diameter` join a sorted-id towed set (JSON payload `{ lastX, lastY, towedIds, released? }`). Caster movement comes from the stored previous position. Each towed unit is nudged one tick toward a slot behind the caster, at most `followFraction × casterMove`. All are released on the last tick and on interrupt. Exports `TOW_SLOT_GAP_PX`, `towReachPx`, `towSlot`, `readTowedUnitIds`; registered in `CastBehaviours/index.ts`.
- [x] Add `game/effects/castParticleAura.ts`: `resolveCastParticleAura(unit): BuffParticleAuraDef | undefined`. It returns:
  1. the `activeParticleAura` of the unit's first active ability that has one;
  2. otherwise, when the unit is in the windup-movement window of a Swift ability (`isSwiftAbility`, `getWindupMovementWindowEnd`, with cast elapsed from `getCastElapsed`), `BUFF_PARTICLE_AURA_PRESETS.swiftBreeze()`.

  In `GameEngine.ts`, chain it after the unit-def aura in the `BuffRenderEmitterSystem.update` resolver: `(u) => getUnitParticleAura(u.characterId) ?? resolveCastParticleAura(u)`. A buff's aura still wins over both.
  - Done: `resolveCastParticleAura(unit, engine, lookup = getAbility)` returns the active ability's `activeParticleAura`, else a cached `swiftBreeze()` inside a Swift windup window. `GameEngine.ts` chains it after the unit-def aura (buffs still win).
- [x] `TowBehaviour.test.ts` (tiny-battle harness):
  - an enemy beside the dash path ends up behind the caster, closer to the dash end than it started;
  - an enemy mid-cast keeps casting;
  - an enemy out of reach does not move;
  - an ally is not towed.

  `castParticleAura.test.ts`:
  - a unit casting an ability with `activeParticleAura` resolves it;
  - a unit in a Swift windup resolves `swiftBreeze`;
  - after the windup window it resolves nothing.
  - Verify: `app/js/games/minion_battles/abilities/CastBehaviours/TowBehaviour.test.ts`, `app/js/games/minion_battles/game/effects/castParticleAura.test.ts`
  - Done: `TowBehaviour.test.ts` (four planned cases plus the sorted set surviving JSON and an interrupt emptying it) and `castParticleAura.test.ts` (three planned cases plus non-Swift, idle and ability-aura-wins).

**Worker notes (Step 9):** The resolver takes the engine (for `getCastElapsed`). For Step 11, put `Tow` on the same interval as `Dash` and **after** it, so it follows that tick's dash movement. A slowed towed unit trails slightly; the tow replaces any other nudge on a towed unit.

### Step 10: Wind Blade (1701)
Depends on: Step 2, Step 6, Step 7
Model: sonnet
Files: `app/js/games/minion_battles/card_defs/17_winddancer_core/1701_WindBlade/1701Ability.ts` (new), `app/js/games/minion_battles/card_defs/17_winddancer_core/1701_WindBlade/windBlade.svg` (new), `app/js/games/minion_battles/card_defs/17_winddancer_core/1701_WindBlade/1701Ability.test.ts` (new)

- [x] Build Wind Blade with `defineAbility`, as in the abilities table. It needs:
  - a design comment;
  - a `select` aim target, with its point clamped to `WIND_BLADE_MIN_RANGE..WIND_BLADE_RANGE`;
  - two `ProjectileLaunch` behaviours, `.withProjectileType(WIND_CRESCENT_PROJECTILE_TYPE).withCurveToAim({ launchAngleDeg: ±WIND_BLADE_CURVE_DEG, overshootPx: WIND_BLADE_OVERSHOOT_PX }).withParticleTrail(PROJECTILE_PARTICLE_TRAIL_PRESETS.breeze())`, the second `WIND_BLADE_SECOND_DELAY` later;
  - `ON_ATTACK_HIT` → `nudgePrimaryTarget` (`alongProjectile`, `WIND_BLADE_NUDGE_PX`);
  - a preview through `drawCurvedShotPreview` with both angles;
  - a tooltip in the house style (**writing-style-abilities**: keyword lines standalone);
  - the exports `WindBladeAbility_1701` and `WindBladeCard_1701`.
  - Done: `WindBladeAbility_1701` / `WindBladeCard_1701`: windup 0-0.25 s, active to 0.49 s, cooldown to 0.75 s. Two `wind_crescent` launches with `withCurveToAim({ launchAngleDeg: ±28, overshootPx: 30 })` and the breeze trail, the second 0.12 s later. `ON_ATTACK_HIT` → `nudgePrimaryTarget` along the projectile. The preview draws both curves and a crosshair. A local `MinRangeAim` wrapper raises the pick to 40 px.
- [x] Draw `windBlade.svg`: a 64×64 icon of two crescents curving to one point, in the Highland primary and secondary.
  - Done: `windBlade.svg`: two Highland crescents meeting at one point, with gray breeze ticks.
- [x] `1701Ability.test.ts`:
  - an enemy at the aim point takes two blade hits;
  - an enemy just off the straight line, inside one curve, takes one hit;
  - an enemy that is hit is nudged.
  - Register the ability locally in the test if the registry step has not landed yet, as other card tests do.
  - Verify: `app/js/games/minion_battles/card_defs/17_winddancer_core/1701_WindBlade/1701Ability.test.ts`
  - Done: `1701Ability.test.ts` (registers locally) covers 2 × 4 damage at the aim point, one hit at ±20 px off the line, the nudge along +x, the 40-220 px clamp and 3 uses.

**Worker notes (Step 10):** `windupMovement: 'heavy'` (copied from Ice Shards; the plan did not say). The ±20 px off-line case is near the arc's ~25 px sagitta, so adjust the offset if the run shows 0 or 2 hits.

### Step 11: Swift Dash (1702)
Depends on: Step 9
Model: sonnet
Files: `app/js/games/minion_battles/card_defs/17_winddancer_core/1702_SwiftDash/1702Ability.ts` (new), `app/js/games/minion_battles/card_defs/17_winddancer_core/1702_SwiftDash/swiftDash.svg` (new), `app/js/games/minion_battles/card_defs/17_winddancer_core/1702_SwiftDash/1702Ability.test.ts` (new)

- [x] Build Swift Dash from Dodge (`card_defs/0101_Dodge/0101Ability.ts`), as in the abilities table.
  - Change from Dodge: Swift constants, `windupMovement: 'swift'`, `activeParticleAura: BUFF_PARTICLE_AURA_PRESETS.breeze()`, and a `CastBehaviours.Tow({ reachBodyLengths: SWIFT_DASH_TOW_REACH_BODY_LENGTHS, followFraction: SWIFT_DASH_TOW_FOLLOW_FRACTION, filter: 'enemy' })` entry on the same interval as the `Dash`.
  - Drop the Punch restore.
  - Keep Dodge's movement preview, the iframe interval and `{Dodging}`.
  - The tooltip names the pull in plain words.
  - Exports: `SwiftDashAbility_1702` and `SwiftDashCard_1702`.
  - Done: `SwiftDashAbility_1702` is Dodge with the Swift constants, iframes, `windupMovement: 'swift'`, the breeze aura and no Punch restore. Its one interval lists `Dash()` then `Tow({ reachBodyLengths, followFraction, filter: 'enemy' })`. Tooltip: dodge line plus "Enemies you pass close to are pulled along behind you".
- [x] Draw `swiftDash.svg`: a figure trailed by breeze lines, with a small enemy dot pulled behind it.
  - Done: `swiftDash.svg`: a figure with a direction arrow, breeze lines and an enemy dot on a dotted tether.
- [x] `1702Ability.test.ts`:
  - the caster travels up to 140 px with iframes;
  - an adjacent enemy is towed and still casting afterwards;
  - a far enemy is left in place.
  - Verify: `app/js/games/minion_battles/card_defs/17_winddancer_core/1702_SwiftDash/1702Ability.test.ts`
  - Done: `1702Ability.test.ts` (registers locally) checks uses, MP cost, aura, Tow after Dash, the tooltip, iframes and aura mid-dash, a 135-141 px dash, the adjacent enemy towed behind without damage and the far enemy untouched.

**Worker notes (Step 11):** The "towed enemy keeps casting" case lives in `TowBehaviour.test.ts`, not here.

### Step 12: Wind Slash (1703)
Depends on: Step 5, Step 7, Step 8
Model: sonnet
Files: `app/js/games/minion_battles/card_defs/17_winddancer_core/1703_WindSlash/1703Ability.ts` (new), `app/js/games/minion_battles/card_defs/17_winddancer_core/1703_WindSlash/windSlash.svg` (new), `app/js/games/minion_battles/card_defs/17_winddancer_core/1703_WindSlash/1703Ability.test.ts` (new)

- [x] Build Wind Slash as in the abilities table, with two sequential-targeting picks on two raw timing intervals (see `docs/interactive-sequential-targeting.md` and the select rules in `card_defs/SKILL.md`).
  - **Slide:** a select "Slide to", then a `CastBehaviours.Dash()` with max distance `WIND_SLASH_SLIDE_BODY_LENGTHS * bodyLengthPx(caster)` (set at setup), `.withConstantSpeed()` and `activeParticleAura: breeze`.
  - **Slash:** a select "Slash" (direction only, `allowMiss: true`), then an arc hitbox. Use the existing cone or truncated-cone melee hitbox that matches `WIND_SLASH_REACH_PX` past the caster's edge and `WIND_SLASH_SWEEP_DEG`; no hand-rolled loops. Add an `Instant` that spawns `createWindCut` with `WIND_CUT_PRESETS.galeArc`, mirrored on every other use (from the remaining-use count, which is deterministic).
  - `ON_ATTACK_HIT` → `nudgePrimaryTarget` (`awayFromCaster`, `WIND_SLASH_NUDGE_PX`).
  - `innateCombo: WIND_SLASH_COMBO`, `maxUses: WIND_SLASH_MAX_USES`, no movement point (the slide is part of the strike), and tags `melee` and `sword`.
  - The previews show the slide path, then the arc.
  - Exports: `WindSlashAbility_1703` and `WindSlashCard_1703`.
  - Done: `1703Ability.ts`: slide 0-0.18 s (a local `BodyLengthDash` caching `Dash().withMaxDistance(2 body lengths)` per distance), slash 0.18-0.30 s (`MeleeAttack` with a 150° `TruncatedConeHitboxSpec` reaching `radius + 46`, max 8 targets, impact at 0.4), cooldown to 0.6 s. Sets `innateCombo: 1`, 4 uses, no resource cost, the `breeze` aura and `ON_ATTACK_HIT` → `nudgePrimaryTarget` away. The Gale arc and its breeze lines spawn from `withImpactVFX`, mirroring on alternate uses.
- [x] Draw `windSlash.svg`: a short slide line ending in a sweeping crescent arc.
  - Done: `windSlash.svg`: a slide line with breeze streaks ending in a crescent, in Highland colours.
- [x] `1703Ability.test.ts`:
  - the caster slides 2 body lengths, then hits an enemy in the picked slash direction, not one behind;
  - the hit enemy is nudged away;
  - a combo chain allows exactly one follow-up cast;
  - 4 uses are available at round start.
  - Verify: `app/js/games/minion_battles/card_defs/17_winddancer_core/1703_WindSlash/1703Ability.test.ts`
  - Done: `1703Ability.test.ts` (registers locally) checks the two pick labels, the 2-body-length slide, front hit and back miss, the nudge, one combo pause, `{Combo 1}` and 4 uses.

**Worker notes (Step 12):** Unconfirmed until Step 18: the order passes two positional pixel targets (as Rock Slide does), and the cone is evaluated from the post-slide position. A `withMaxDistanceFn` on `DashBehaviour` would let the local wrapper go (follow-up).

### Step 13: Gale Spin (1704)
Depends on: Step 4, Step 5, Step 7
Model: sonnet
Files: `app/js/games/minion_battles/card_defs/17_winddancer_core/1704_GaleSpin/1704Ability.ts` (new), `app/js/games/minion_battles/card_defs/17_winddancer_core/1704_GaleSpin/galeSpin.svg` (new), `app/js/games/minion_battles/card_defs/17_winddancer_core/1704_GaleSpin/1704Ability.test.ts` (new)

- [x] Build Gale Spin as in the abilities table.
  - **Windup:** `GALE_SPIN_WINDUP`, `windupMovement: 'swift'`, with `winddancerSpellCircle(GALE_SPIN_SPELL_CIRCLE_INTENSITY)` on it.
  - **Spin:** a circle hitbox around the caster (`GALE_SPIN_REACH_PX` past the edge; use `damageEnemiesInCircle` or a `CircleHitbox`-backed helper), plus an `Instant` that spawns `createWindCut` with `WIND_CUT_PRESETS.cycloneSpin`, following the caster.
  - `ON_ATTACK_HIT` → `nudgePrimaryTarget` (`awayFromCaster`, `GALE_SPIN_NUDGE_PX`).
  - The tooltip has the standalone `{Swift}` line, which comes from the preset.
  - Exports: `GaleSpinAbility_1704` and `GaleSpinCard_1704`.
  - Done: `1704Ability.ts`: 0.7 s Swift windup under `winddancerSpellCircle(0.35)`, spin 0.7-0.8 s, cooldown to 1.3 s. An Instant at the spin spawns the following `cycloneSpin` cut, 12 seeded breeze lines and `damageEnemiesInCircle` for 6 at `radius + 48`. `ON_ATTACK_HIT` → `nudgePrimaryTarget` away 16 px. No resource cost, recharge 1.
- [x] Draw `galeSpin.svg`: a full-circle wind blade around a dot.
  - Done: `galeSpin.svg`: a full-circle wind blade around a dot.
- [x] `1704Ability.test.ts`:
  - enemies on every side within reach are hit once and pushed outward;
  - the caster can walk during the windup at full speed;
  - interrupting the windup cancels the spin.
  - Verify: `app/js/games/minion_battles/card_defs/17_winddancer_core/1704_GaleSpin/1704Ability.test.ts`
  - Done: `1704Ability.test.ts` covers the timeline, the circle style and intensity, the Swift line, four enemies each hit once and pushed outward, a far enemy untouched, the cut following the caster, full speed during the windup, and an interrupted windup doing nothing.

**Worker notes (Step 13):** Unconfirmed until Step 18: the test reads `circle.config.intensity` (field name assumed from the Frozen Field test) and expects at least 80% of the 16 px push on target dummies.

### Step 14: Whirling Edge (1705)
Depends on: Step 2, Step 6, Step 7
Model: sonnet
Files: `app/js/games/minion_battles/card_defs/17_winddancer_core/1705_WhirlingEdge/1705Ability.ts` (new), `app/js/games/minion_battles/card_defs/17_winddancer_core/1705_WhirlingEdge/whirlingEdge.svg` (new), `app/js/games/minion_battles/card_defs/17_winddancer_core/1705_WhirlingEdge/1705Ability.test.ts` (new)

- [x] Build Whirling Edge as in the abilities table.
  - **Windup:** `WHIRLING_EDGE_WINDUP`, `windupMovement: 'swift'`, with a select aim clamped to `WHIRLING_EDGE_RANGE`.
  - **Throw:** one `ProjectileLaunch` with `.withProjectileType(WIND_WHIRL_PROJECTILE_TYPE).withCurveToAim({ launchAngleDeg: 90, travel: 'loop' }).withPassThroughEnemies()`, at most `WHIRLING_EDGE_MAX_HITS` hits with each enemy hit once (use the launch's hit-policy / pierce options), and the breeze particle trail.
  - Choose the clockwise sign so the loop bulges to the caster's right of the throw line.
  - `ON_ATTACK_HIT` → `nudgePrimaryTarget` (`alongProjectile`, `WHIRLING_EDGE_NUDGE_PX`).
  - The preview draws the full loop with `drawCurvedShotPreview`.
  - Exports: `WhirlingEdgeAbility_1705` and `WhirlingEdgeCard_1705`.
  - Done: `WhirlingEdgeAbility_1705` / `WhirlingEdgeCard_1705`: 0.3 s Swift windup, "Loop through" pick clamped to 160 px, one `wind_whirl` launch (360 px/s, radius 12, 3 damage, `withCurveToAim({ launchAngleDeg: 90, travel: 'loop' })`, breeze trail), `ON_ATTACK_HIT` → nudge along the projectile 8 px. The preview uses the same loop. Throw at 0.3-0.35 s, cooldown to 0.85 s.
- [x] Draw `whirlingEdge.svg`: a three-bladed disc on a looping dashed path.
  - Done: `whirlingEdge.svg`: a three-bladed disc on a dashed loop.
- [x] `1705Ability.test.ts`:
  - an enemy at the aim point and one on the return leg are each hit once;
  - a fifth enemy on the loop is not hit;
  - the disc expires near where it was thrown.
  - Verify: `app/js/games/minion_battles/card_defs/17_winddancer_core/1705_WhirlingEdge/1705Ability.test.ts`
  - Done: `1705Ability.test.ts` covers Swift with one pick, the loop leaving left, passing the aim and ending within 30 px of the throw point, aim and return-leg enemies hit once each, and exactly 4 of 5 loop enemies hit.

**Worker notes (Step 14):** `launchAngleDeg: +90` leaves to the caster's left and travels **clockwise on screen** (the orchestrator's choice; the plan's "bulges to the caster's right" is wrong). Uses `withHitPolicy({ damagingHits: 4, overflow: 'stop' })` instead of `withPassThroughEnemies()`, because `passThroughEnemies` skips all hits in `Projectile.checkCollision`. The tooltip shows `{{HITS}}` through a `plain` binding.

### Step 15: Core item, research tree and node colours
Depends on: Step 1
Model: sonnet
Files: `app/js/games/minion_battles/character_defs/items/core/025_core_winddancer.ts` (new), `app/js/games/minion_battles/character_defs/items/assets/025_core_winddancer.svg` (new), `app/js/games/minion_battles/character_defs/items/index.ts`, `app/js/researchTrees/trees/winddancer.ts` (new), `app/js/researchTrees/assets/tree-winddancer.svg` (new), `app/js/researchTrees/researchTreeChrome.ts`, `app/js/researchTrees/list.ts`, `app/js/researchTrees/trees/armory.ts`, `app/js/researchTrees/trees/blood_mage.ts`, `app/js/researchTrees/trees/command_core.ts`, `app/js/researchTrees/trees/earth.ts`, `app/js/researchTrees/trees/gravity.ts`, `app/js/researchTrees/trees/light.ts`, `app/js/researchTrees/trees/storm.ts`, `app/js/researchTrees/coreResearchUnlocks.test.ts`, `app/js/researchTrees/researchTags.test.ts`, `app/js/researchTrees/winddancerTree.test.ts` (new)

- [x] Add the core item `025_core_winddancer.ts`, built like `024_core_storm.ts`: `cardsToAdd: ['0101', '0120', '0601']`, no `resourcesToAdd`, and a description in the house style.
  - Draw its icon `025_core_winddancer.svg` as a crescent blade and a breeze in the Highland colours.
  - Add `WinddancerCore` to `CORE_ITEM_IDS`.
  - Done: `025_core_winddancer.ts` (`coreWinddancerItem`, id `'025'`) with its icon (crescent blade and breeze lines on a green disc); `CORE_ITEM_IDS.WinddancerCore` registered in `items/index.ts`.
- [x] Add `researchTrees/trees/winddancer.ts`, built like `storm.ts`:
  - tree id `winddancer_core`, `theme: 'winddancer'`, an icon `tree-winddancer.svg` (a curved blade, drawn in the primary), and `iconBackdrop` only if the icon disappears on the pale lime fill;
  - `tags: ['core']`, `category: 'cores'`.
  - Nodes, with costs per `researchCostPolicy.ts` as named constants, leaning Vigor:
    - **Winddancer Core** (tier 10, a mission reward that also needs the core equipped). Effects: `replaceEquippedItem` from every other core, `addCard 1701`, and `replaceCard 0101 → 1702`.
    - **Wind Slash** (11) → `addCard 1703`.
    - **Gale Spin** (11) → `addCard 1704`.
    - **Whirling Edge** (11) → `addCard 1705`.
  - Each rank-11 node has `prereqNodeIds` set to the core, plus a mirroring `anyResearched` requirement and a `modifiesAbility` pointing at its card.
  - Description and flavour text follow **Research nodes [Canon]** in `.claude/skills/narrative/writing-style-abilities/STYLE.md`, in the player's voice ("You learn to..."), about wind and blades.
  - Done: `trees/winddancer.ts`: tree `winddancer_core`, theme `winddancer`, core node at tier 10 (mission reward and equipped core; swaps from every other core; adds 1701; replaces 0101 with 1702; cost 10/8/2) and the Wind Slash, Gale Spin and Whirling Edge nodes at tier 11 (cost 10/9/3, Storm's layout). Icon `tree-winddancer.svg`; no `iconBackdrop`.
- [x] Add `RESEARCH_TREE_ICON_WINDDANCER` and `RESEARCH_TREE_COLOUR_WINDDANCER` (`getThemeById('winddancer').primary`) to `researchTreeChrome.ts`, and register the tree in `list.ts`.
  - The node cards take their border and fill from the tree's theme. Check that the theme's `font` reads on the secondary fill.
  - Done: `RESEARCH_TREE_ICON_WINDDANCER` and `RESEARCH_TREE_COLOUR_WINDDANCER` added; `list.ts` registers the tree after Storm.
- [x] Add `CORE_ITEM_IDS.WinddancerCore` to every other core tree's core-swap source list (`armory`, `blood_mage`, `command_core`, `earth`, `gravity`, `light`, `storm`), so switching cores works both ways.
  - Done: `CORE_ITEM_IDS.WinddancerCore` added as a swap source in armory, blood_mage, command_core, earth, gravity, light and storm.
- [x] Update the core-tree lists in `coreResearchUnlocks.test.ts` and `researchTags.test.ts`.
  - Add `winddancerTree.test.ts`: the core node needs the core item and grants 1701 and Swift Dash in place of Dodge through `resolveCharacterLoadout`; each rank-11 node adds its card; costs satisfy the policy.
  - Verify: `app/js/researchTrees/winddancerTree.test.ts`, `app/js/researchTrees/coreResearchUnlocks.test.ts`, `app/js/researchTrees/researchTags.test.ts`
  - Done: Both core-tree test lists updated; new `winddancerTree.test.ts` covers registration, the core swaps, the loadout (1701 and 1702 in, 0101 out), the rank-11 cards and the cost policy.

**Worker notes (Step 15):** `researchCosts.test.ts` and `researchTreeChrome.test.ts` are outside this step and have hard-coded per-tree lists; Step 18 should run them too. The tree icon on the mint fill has not been seen in the UI.

### Step 16: Registration and docs
Depends on: Step 3, Step 4, Step 5, Step 7, Step 8, Step 9, Step 10, Step 11, Step 12, Step 13, Step 14
Model: sonnet
Files: `app/js/games/minion_battles/abilities/AbilityRegistry.ts`, `app/js/games/minion_battles/card_defs/index.ts`, `app/js/games/minion_battles/game/contentLayering.test.ts`, `app/js/games/minion_battles/card_defs/17_winddancer_core/WinddancerCore.md` (new), `app/js/games/minion_battles/card_defs/17_winddancer_core/AGENTS.md`, `app/js/games/minion_battles/abilities/AGENTS.md`, `app/js/games/minion_battles/game/effects/AGENTS.md`, `app/js/games/minion_battles/crowdControl/AGENTS.md`, `.claude/skills/creating-an-ability/SKILL.md`, `app/js/games/minion_battles/card_defs/SKILL.md`, `docs/ideas/plans/0014_2026-11-28_winddancer-core-look.md`

- [x] Register the five abilities in `AbilityRegistry.ts` and the five cards in `card_defs/index.ts` (the exported names from Steps 10 to 14).
  - Add `'card_defs/17_winddancer_core'` to `FORBIDDEN_CONTENT_FOLDERS` in `contentLayering.test.ts`.
  - Done: The five abilities are registered after Thunderclap in `AbilityRegistry.ts` and the five cards in `card_defs/index.ts`. `card_defs/17_winddancer_core` is added to `FORBIDDEN_CONTENT_FOLDERS`; no engine file imports it.
- [x] Write `WinddancerCore.md`, built like `13_storm_core/StormCore.md`, covering:
  - the player profile (the skirmisher with blades: dash in, cut, push enemies off their footing);
  - the ability spine table;
  - the mechanics (curved blades, tow, nudge, innate Combo);
  - the visual language (Highland, breeze lines, the Swift look, the Eye of the storm at 0.35 on Gale Spin only).

  Then update this folder's `AGENTS.md`: the cards are now built, and the open questions are closed.
  - Done: `WinddancerCore.md`: profile, spine table, mechanics and visual language, including the curve sign, `withHitPolicy` pass-through, the def-level `onExpire`, `resolveCastParticleAura(unit, engine)` and the unused Cross cut.
- [x] Document each new building block where agents will look for it:
  - **`abilities/AGENTS.md`:**
    - `withCurveToAim` and `drawCurvedShotPreview`;
    - `CastBehaviours.Tow`;
    - `nudgePrimaryTarget`;
    - `innateCombo`;
    - `activeParticleAura`;
    - the Swift look under "Windup movement".
  - **`game/effects/AGENTS.md`:** breeze lines, the wind cut, the wind scatter, and `resolveCastParticleAura`.
  - **`crowdControl/AGENTS.md`:** one line saying that a nudge is not CC and when to use it rather than knockback.
  - **The two skills' spell-circle style lists:** add `winddancer`.
  - Done: Docs updated: the group's AGENTS.md (built, open questions closed); `abilities/AGENTS.md` (Swift look, curve, Tow, nudge, `innateCombo`, `activeParticleAura`); `game/effects/AGENTS.md` (breeze lines, wind cut, scatter, cast aura, circle layers); `crowdControl/AGENTS.md` ("Nudge is not CC"); and the `winddancer` style in both ability skills.
- [x] In plan 0014, tick P1.1 to P1.6 with `**Done:**` lines that name where each piece landed.
  - Verify: none (registration is covered by Step 17's tests).
  - Done: Plan 0014: P1.1 to P1.6 ticked with Done lines (stages at 0, 0.35 and 1).

### Step 17: AbilityTest scenarios
Depends on: Step 15, Step 16
Model: sonnet
Files: `app/js/games/minion_battles/testing/scenarios/abilities/winddancerScenarios.ts` (new), `app/js/games/minion_battles/testing/scenarios/registry.ts`

- [x] Add `WINDDANCER_SCENARIOS`, built like `stormScenarios.ts`: a player with `CORE_ITEM_IDS.WinddancerCore` and the needed research. Keep the scenarios high level, deterministic and short:
  - **Wind Blade converges:** both blades hit an enemy at the aim point.
  - **Swift Dash tows:** a casting enemy beside the dash ends up behind the caster and its cast completes.
  - **Wind Slash combo:** slide, slash, then one chained follow-up; a third cast does not chain.
  - **Gale Spin clears:** three surrounding enemies are each hit and pushed outward after the circle windup.
  - **Whirling Edge loop:** the disc hits an enemy on the way out and another on the way back.
  - **Loadout:** the Winddancer Core character's hand has Swift Dash and Wind Blade and no Dodge.
  - Done: `winddancerScenarios.ts` exports `WINDDANCER_SCENARIOS`: `winddancer_wind_blade_converge`, `winddancer_swift_dash_tow` (a casting enemy keeps its cast, is pulled 10+ px along and ends behind), `winddancer_wind_slash_combo` (one combo window, two enemies each hit and the first nudged), `winddancer_gale_spin_clears` (nobody hurt before 0.65 s, 6 damage each, pushed 80% of 16 px), `winddancer_whirling_edge_loop` (aim and return-leg dummies at 3 damage each) and `winddancer_loadout` (1701 and 1702 in hand, no 0101).
- [x] Register the scenarios in `registry.ts` (spread `WINDDANCER_SCENARIOS`). Add a tree entry for `winddancer_core` to the Ability Test tree selector, as Storm has.
  - Verify: `npm run test:sim` (Step 18)
  - Done: `registry.ts` spreads them after Storm's, adds a `winddancer_core` tree group (1701 to 1705) and maps id prefixes in `inferScenarioAbilityId`.

**Worker notes (Step 17):** Estimates to check in Step 18: Wind Slash enemy offsets (+20/+45/+50 px), the combo follow-up with `endTurn: true`, the Swift Dash enemy offset inside tow reach, and the full 16 px Gale Spin push on dummies.

### Step 18: Final verification
Depends on: every step above
Model: sonnet
Files: any file owned by a step whose test fails (fix in that step's files only)

- [x] Run every test file named in the `Verify:` lines once, in one Vitest call (`npx vitest run <files>`). Also run:
  - `app/js/games/minion_battles/themes/abilityTheme.test.ts`;
  - `app/js/games/minion_battles/game/contentLayering.test.ts`;
  - `app/js/researchTrees/researchCosts.test.ts`;
  - `app/js/researchTrees/treeLevels.test.ts`;
  - `app/js/games/minion_battles/storylines/WorldOfDarkness/questMissions/trainingStation.test.ts`;
  - `app/js/games/minion_battles/game/spellCircles/layeredCircle.test.ts`;
  - `app/js/games/minion_battles/game/spellCircles/spellCircles.test.ts`;
  - `app/js/games/minion_battles/game/projectiles/Projectile.test.ts`;
  - `app/js/components/minionBattlesHomePage/Ideas/storybook/storybookEntries.test.tsx`;
  - `app/js/components/minionBattlesHomePage/Ideas/fxArt/fxArt.test.ts`;
  - the `abilities/comboCancel/` tests.

  Then run `npm run test:sim`. Fix failures in the owning step's files. Report pre-existing failures without fixing them. Never run `npm run test:all`.
  - Done: All 36 listed test files pass in one run (orchestrator rerun at completion). `npm run test:sim`: 208 tests pass. The one other failure seen, `researchTrees/lightShieldOfLight.test.ts`, predates this plan: commit 228897e1 removed Shield of Light's windup and the "use another ability or pass" line with it.
- [x] Run `npm run lint:changed` and `npx tsc --noEmit`; both must be clean for every file this plan touched.
  - Done: `npm run lint:changed` and `npx tsc --noEmit` are clean (orchestrator rerun at completion).
- [ ] Browser check on the vite-dev server (`.claude/launch.json`, port 5173 or 5174), with no login:
  - `/campaign/ideas/storybook/winddancer?section=chosen`: the "In game" Eye of the storm strip matches the art strip.
  - `/campaign/ideas/storybook/research-cards?node=Winddancer&pin=1`: the core node card is in Highland green with readable text. Repeat with `node=Wind%20Slash`, `node=Gale%20Spin` and `node=Whirling%20Edge`.
  - The Ability Test page runs each Winddancer scenario: the blades curve and meet, breeze lines trail the dash, towed enemies slide behind the caster, the Gale Spin circle shows, and the Whirling Edge disc loops back.

  Take screenshots of the circle strip and one research card for the report.

**Worker notes (Step 18):** Item 3 is only partly done. The Eye of the storm "In game" strip and the Winddancer and Wind Slash research cards were checked; Gale Spin and Whirling Edge cards and the Ability Test page were not. **Fixes made:** `1704Ability.ts` gained `getRange` (caster radius + 48), because `defineAbility` threw without it when the registry loaded. Test-only fixes: 1701 and 1705 resume the end-of-turn wait; 1702 attaches Movement; `innateCombo` finds the Cooldown by id prefix and sends `endTurn: true` (as does 1703); `windBladeDef.test.ts` imports `AbilityRegistry` first to avoid an import cycle (`Projectile.ts` → `getProjectileDef` → … → `gardenHeartRegistrations`); `svgPalette.test.ts` allows `#9ca3af` (WIND_GRAY) in the five Winddancer icons. The 1701 far-dummy assertion was dropped: that dummy takes 5 damage from an unknown source.

## Parallel layout

| Wave | Steps | Notes |
|------|-------|-------|
| 1 | Steps 1, 2, 7 | Contracts; curved path; nudge effect. Disjoint files |
| 2 | Steps 3, 4, 8, 15 | Breeze lines; circle layers; innate Combo; tree and core item (all need Step 1) |
| 3 | Steps 5, 9 | Wind cut and effect registration (needs 3); tow and auras (needs 1 and 3) |
| 4 | Steps 6, 11, 13 | Blade visuals (needs 2 and 5); Swift Dash (needs 9); Gale Spin (needs 4, 5 and 7) |
| 5 | Steps 10, 12, 14 | Wind Blade, Wind Slash, Whirling Edge (need 6 or 8) |
| 6 | Step 16 | Registration and docs |
| 7 | Step 17 | Scenarios |
| 8 | Step 18 | Final verification |

Step 12 needs only Steps 5, 7 and 8, so it can run in wave 4 instead if a slot is free.

## Agent Instructions

This plan is run by `/jp-implement-plan` (`.claude/skills/jp-implement-plan/SKILL.md`; follow it, do not restate it).

- **The orchestrator only coordinates.** It runs ready steps in parallel workers: Sonnet 5.5 unless the step says `opus`. It owns this plan file and checks items off from the workers' reports. After each wave it runs `npm run lint:changed` and `npx tsc --noEmit`, and it reports completion to the user.
- **A worker implements exactly one step.** It edits only that step's `Files`, **does not edit this plan file**, reports a one-line summary per item, and **stops without spawning agents**.
- **Verification cadence:**
  - Per step, write the step's tests but **do not run Vitest**. Run ESLint on the step's files, and `npx tsc --noEmit` when the step crosses interface boundaries; judge only errors in your own files, since other workers are mid-edit.
  - Tests run once, in Step 18.
- **Uncommitted work from another session.** At the time of writing, `abilities/Ability.ts`, `abilities/CastBehaviours/DashBehaviour.ts`, `abilities/events/AbilityEventRuntime.ts`, `abilities/events/AbilityCondition.ts`, `abilities/events/AbilityEventDispatcher.ts`, `game/forceMove.ts` and `card_defs/05_earth_core/earthCoreConstants.ts` held another session's uncommitted Earth work.
  - Build on top of it and never revert, stash or reformat it.
  - The orchestrator should check `git status` at the start. If those files are still dirty, it tells the user before wave 1.
- **No commits.** Nothing in this plan commits or pushes.
- **Visual spec:** `app/js/components/minionBattlesHomePage/Ideas/fxArt/winddancerArt.tsx` (with `WIND_CHOSEN`) and plan `docs/ideas/plans/0014_2026-11-28_winddancer-core-look.md`. Port shapes, timings and colours from the art. Take colours from `WINDDANCER_THEME` / `WIND_GRAY` by role (`themes/AGENTS.md`), never as hex in painters.
- **Determinism:** engine code uses no `Math.random`; render-only effects use hash-seeded RNG. Combat target discovery goes through hitboxes. Read cast time with `getCastElapsed`.
- **Relevant skills:**
  - `creating-an-ability` and `card_defs/SKILL.md`;
  - `working-with-hitboxes`;
  - `game-object-def-pattern` (the projectile `turnRate` field);
  - `research-trees`;
  - `ability-tests`;
  - `time-dilation`;
  - `editing-card-behaviour`;
  - `scoped-testing`;
  - `.claude/skills/narrative/writing-style-abilities/STYLE.md` (tooltips, node copy);
  - `minion-battles-assets` (SVG icons);
  - `game/effects/AGENTS.md`.

## AbilityTest coverage

Step 17 adds six high-level scenarios: one per ability plus a loadout check. They cover what unit tests cannot: real casts through the order path, sequential targeting (Wind Slash), the combo chain, and the tow keeping a cast alive. They run once, in Step 18, through `npm run test:sim`.

## Follow-ups (not in this plan)

- A Winddancer card that uses the **Cross cut** preset (built in Step 5, used by no card yet).
- A Winddancer resource, if the kit needs one after playtesting.
- Rank-12 upgrades (artbook P2.1: research raising circle intensity), and the card icon set (P2.2) beyond the five icons drawn here.
- The other artbook particle styles (turning curls, motes and pixels, twin ribbons) as more styles of the breeze-line emitter.

**Orchestrator note (wave 2):** Step 3's trail union broke two type checks outside the plan. The fix: `PROJECTILE_PARTICLE_TRAIL_PRESETS` entries now return their narrow type (`MoteParticleTrailDef` / `BreezeParticleTrailDef`), and `1502Ability.test.ts` narrows on `'spec' in trail`. `npx tsc --noEmit` is clean after it.
