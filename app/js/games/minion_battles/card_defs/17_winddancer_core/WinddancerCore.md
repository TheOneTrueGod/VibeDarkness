# Winddancer Core (Ability group **17**)

All Winddancer cards use 4-digit ids starting with `17` (`AbilityGroupId.Winddancer`). Shared tuning lives in `winddancerConstants.ts`; the spell circle helper is `winddancerSpellCircle.ts`. The research tree is `app/js/researchTrees/trees/winddancer.ts` (id `winddancer_core`); the core item is `character_defs/items/core/025_core_winddancer.ts`. The look artbook is `docs/ideas/plans/0014_2026-11-28_winddancer-core-look.md`; the build plan was `docs/plans/done/winddancer-core.md`.

## Player profile

Winddancer is the **skirmisher with blades**: dash in, cut, and push enemies off their footing. Its resource is **Momentum** (`resources/Momentum.ts`, max 4, starts full and refills to full at every round start; a cast never gives any back). Comboing out of Wind Blade, Wind Slash or Whirling Edge costs 1 Momentum (`comboFollowUpCost`, `WINDDANCER_COMBO_FOLLOW_UP_MOMENTUM`). Gale Spin and Whirling Edge spend it, 1 less per earlier hit in the combo (`comboCostDiscount`, `WINDDANCER_COMBO_COST_DISCOUNT`; tune the ratio or the hits it starts after there), and the card's cost pips show the discounted price. Damage is modest; the core's identity is positioning. Wind Blade's blades curve to meet at a point, the dash drags enemies out of place, and most pushes are a **nudge** (no stun, no interrupt). Gale Spin is the exception: it knocks back and stuns.

## Ability spine

Every card recovers a full set of uses over a round, one at a time (the engine default).

| Card | Ability | Research | Cost | Uses | Role |
|------|---------|----------|------|------|------|
| **1701** | **Wind Blade** | Winddancer Core | free | 3 | The poke, a light attack. Opens with the Wind Slide ("Slide to"), then the caster is stopped until the combo plane, then a second pick ("Throw at"): two Crescent blades curve out to either side and back to meet at the aim point (clamped to 40..220 px). The launch angle follows the aim distance (`withCurveToAim({ launchAngleByChord })`, `WIND_BLADE_ANGLE_BY_RANGE`): 28 degrees off the line at full range, opening as the aim comes closer, and past 90 degrees (starting out backwards, up to 135) only for aims inside 70 px; the second launches 0.12 s after the first. 3 damage each, **Pierce 1** (each blade passes through the first enemy it hits), nudges 6 px along the flight, then flies on 30 px and scatters. **Combo 1**, Combo B, combos into A or C |
| **1702** | **Swift Dash** | Swift Dash (rank 11) | 1 Movement Point | 2 | Dodge's dash (140 px, 0.4 s, iframes, `{Swift}` windup) without the Punch restore. Breeze lines trail at full density, and forward-rushing `windPush` lines blow through both wings (`BUFF_PARTICLE_AURA_PRESETS.breeze(wings)`, sized like the hitboxes) to show the wind doing the pushing. **Wings:** two rectangles beside the caster (2 body lengths long, centred on it; 1 body length out from its edge), lined up with the dash. Each tick every enemy on a wing slides along the dash direction by 0.75 of the caster's movement, so it is swept along in its own lane. Destroys ground and air effects hostile to the caster one body length ahead and under both wings (`ClearHostileTerrain`) |
| **1703** | **Wind Slash** | Winddancer Core | free | 4 | The sword flurry, a light attack. The Wind Slide toward a pick ("Slide to"), then the caster is stopped until the combo plane. A second pick ("Slash") aims a Gale arc (150 degrees, 46 px past the caster's edge; any enemy whose body overlaps the arc counts): up to 3 enemies, 4 damage, nudges 6 px away. Built-in **Combo 1**, Combo A, combos into B or C; every other use mirrors the sweep |
| **1704** | **Gale Spin** | Gale Spin (rank 11) | 3 Momentum (-1 per earlier combo hit) | 1 | Answers being surrounded; a combo finisher (Combo C, combos into nothing). A 0.7 s windup under the Eye of the storm circle (intensity 0.35) at quarter speed, a one-tick click-to-confirm step (`confirmRadius`, showing the reach), then a Cyclone spin 48 px past the caster's edge that goes round three times (1.14 s), still at quarter speed until the spin ends: 4 damage to everything in reach at the start of each turn (an enemy still in reach is hit again; the card shows it as 4x3), `{Knockback 1}` spun clockwise around the caster and `{Stun 1}`. While it turns, the caster blocks attacks from every direction (`getBlockingArc` over `FULL_BLOCK_ARC`), and the slash wipes enemy projectiles in the cone from the caster's centre out to the outside of the current smear (`SpinProjectileBlock` `coverage: 'sector'`, `windCutTailAngle` to `windCutHeadAngle`, outer edge `windCutOuterRadius`). The cut runs on the caster's clock so the drawn smear matches the wipe at a pause. The spin destroys ground and air effects hostile to the caster within reach (`ClearHostileTerrain`) |
| **1705** | **Whirling Edge** | Whirling Edge (rank 11) | 2 Momentum (-1 per earlier combo hit) | 2 | No slide: a heavy attack. A 0.5 s windup at quarter speed under a light Eye of the storm (intensity 0.2), then a pause to pick the aim ("Throw to", `pickAtEntry`), then throws a Whirling edge disc straight at the aim (clamped to 160 px). The caster is stopped while it flies, for 0.25 s, until the combo pause. It cuts each enemy it flies through once for 5 damage and nudges 8 px along its flight, and when it reaches the aim it sits and spins for 1 s (`ProjectileLaunch.withStation`): the disc and its hit circle triple, and every 0.25 s it deals a quarter of its damage (four pulses, 5 more). Enemies already cut on the way still take the spin. **Combo 1**, Combo C, combos into A |

The Winddancer Core node adds Wind Blade and Wind Slash and takes 10 max health and 1 max Movement Point (`passiveBonus`, a light frame). Dodge (`0101`) stays: Swift Dash is its own node and adds the card alongside it. The core item keeps the standard `cardsToAdd: ['0101', '0120', '0601']`.

Training-station upgrades (Training tree, rank 11, wind chrome) modify cards the character already has:

| Node | Needs | Change |
|------|--------|--------|
| More Blades | Winddancer Core | Wind Blade throws 2 more blades after the first pair, at a wider angle, meeting 20 px short of a full-range aim (less as the aim comes closer) |
| Stronger Slash | Winddancer Core | Wind Slash hits 4 enemies for 6 damage |
| Longer Gale | Gale Spin | Gale Spin turns 2 more times, and the spin lasts that much longer |
| Second Edge | Whirling Edge | A second disc when this cast's combo count is above 2, with its own aim pause 0.2 s after the first is thrown |

## Mechanics

All of these are engine building blocks, not Winddancer-only code:

- **Curved blades** (`ProjectileLaunch.withCurveToAim`, `game/projectiles/projectileCurve.ts`). The projectile has a serialized `turnRate` (rad/s) and `Projectile.move` follows the exact arc, so the path is the same however a tick is split. Sign convention: **positive `launchAngleDeg` / `turnRate` is counter-clockwise on screen** (the blade leaves to the caster's left when facing the aim, then bends clockwise back onto the line); this is the opposite of `withAimOffset`. `travel: 'toAim'` ends the flight `overshootPx` past the aim; `travel: 'loop'` runs one full circle (positive 90 degrees loops clockwise on screen). Wind Blade uses the curve; Whirling Edge flies straight. `drawCurvedShotPreview` draws the same path as a preview.
- **Station** (`ProjectileLaunch.withStation`). When the flight reaches its travel end it stays put, grows its collision radius (the drawn disc scales with it), and pulses a fraction of its damage. The first pulse is the arrival, after the flight's own collision. Pulses ignore the flight's hit-once list. Whirling Edge sits for 1 s, pulses every 0.25 s for a quarter of its damage, and triples in size.
- **Nudge** (`nudgePrimaryTarget` ability effect over `applyNudgeToUnit`). A short slide with no CC armour and no interrupt; units immune to forced movement ignore it. Directions: `awayFromCaster`, `towardCaster`, `alongProjectile`.
- **Dash wings** (`CastBehaviours.DashWings`). Placed on the same interval as the `Dash`, after it. Each tick two wings sit beside the caster along its movement (`dashWingRects`), and every enemy overlapping one is nudged along the heading by `slideFraction` of the caster's movement that tick. No state but the caster's last position; a swept enemy keeps casting. (`CastBehaviours.Tow`, the older pull-behind-the-caster dash, is still in the engine.)
- **Innate Combo** (`innateCombo: N` on the ability). The card may appear N times in one chain and keep it going (limits are per card, so Blade -> Slash -> Blade ends on the second Blade), merged with research Combo (larger wins; unlimited wins). Shows `{Combo N}`.
- **Combo classes** (`comboClass` / `combosInto`, `abilities/comboCancel/comboClasses.ts`). Which cards may follow at a combo window; shown as one tooltip line, "Combo A into B or C. Limit 1".
- **Hit policy for pass-through hits** (`withHitPolicy({ damagingHits, overflow: 'passThrough' })`). Whirling Edge hits each enemy once on the way and still reaches the aim; `withPassThroughEnemies()` would skip all hits. `overflow: 'stop'` ends the flight on the last damaging hit.
- **Wind Slide** (`windSlide.ts`). The first pick of Wind Blade and Wind Slash is a direction: a constant-speed, terrain-aware dash of 1.12 body lengths over 0.288 s (`Dash().withMaxDistanceFn` and `withTravelFullDistance`, so the distance follows the caster's size and a closer pick does not shorten it). A pick on the caster has no direction and does not slide. Then the card's own beat plays from where it stopped. Its targeting indicator is `createWindSlideTargetPreview`: the full slide while it is picked, then the chosen slide stays drawn and later picks preview from its end.
- **Body length** is the caster's diameter (`bodyLengthPx(unit)`), computed at runtime; never a fixed px value.

## Visual language (secondary `#bbf7d0`, primary `#16a34a`, wind gray `#9ca3af`)

Highland palette: the green is the mass (blade bodies, ring strokes), the pale green is the event (blade edges, hit flashes), and the wind gray (`WIND_GRAY`, shared with Weapon on purpose) is the breeze.

| Piece | Look |
|-------|------|
| Projectiles | `wind_crescent` (Wind Blade): one thin crescent facing its current velocity. `wind_whirl` (Whirling Edge): three blades spinning as a disc. Both spawn a `WindScatter` when they expire (def-level `onExpire` hook) |
| Melee cuts | `WindCut` effect, presets `galeArc`, `crossCut` (built, used by no card yet) and `cycloneSpin`. Radius is measured from the caster's centre, so "46 px past the edge" is `caster.radius + 46` |
| Breeze lines | `BreezeLine` particles: thin streaks that slide back opposite the motion as they fade, alternating green and gray. On projectiles (`PROJECTILE_PARTICLE_TRAIL_PRESETS.breeze()`), cuts, and units (`BUFF_PARTICLE_AURA_PRESETS.breeze()`) |
| Swift look | Any unit moving during a Swift windup (any tree) sheds breeze lines at about a third of the dash rate (`swiftBreeze`, via `resolveCastParticleAura`), so the keyword reads as wind everywhere |
| Spell circle | **Eye of the storm** (`style: 'winddancer'`, layers `windWall`, `windMotes`, `windPulse`). Gale Spin draws one at intensity 0.35 and Whirling Edge a light one at 0.2; the helper caps at 0.5 |

## Where Winddancer diverges from common patterns

- **Momentum** is a per-round budget: 4 each round, and nothing gives it back mid-round. Comboing out of Blade, Slash or Edge costs 1, and Edge and Gale Spin are cheaper the deeper in the chain they land (Slash A -> B/C, Blade B -> A/C, Whirling Edge C -> A, Gale Spin C ends the chain).
- **Nudge, except Gale Spin.** Blade, Slash and Whirling Edge nudge. Gale Spin uses `{Knockback 1}` (clockwise around the caster, perpendicular to the line out to the target) and `{Stun 1}`.
- **Copy**: player voice ("You learn to..."), talk about wind and blades; keep it low tech.
