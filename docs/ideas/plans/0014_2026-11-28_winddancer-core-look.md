# Winddancer: the look

Winddancer is a new Minion Battles core: a wind tree. Its abilities fire thin green wind blades at close and mid range, and the blades fly on slight curves. Its sword-like abilities cut with larger wind blades. It can nudge enemies around, and it carries the **Swift** keyword. This artbook picks the colours and the effects **before any card is built**.

**Chosen (2026-11-28):** the **Highland** palette; the **Crescent blade** and **Whirling edge** projectiles; all three melee cuts (**Gale arc**, **Cross cut**, **Cyclone spin**); the **Eye of the storm** circle (cyclone wall, orbiting motes, pressure pulse); and **Breeze lines** for movement. Each kept projectile and cut is a look a different card can use. Nothing is built yet. The selected look is the first card of the Storybook's **Winddancer** entry, every kept projectile with every kept cut as a loadout, and the other options there are marked. Swift is the same breeze lines at a lower density (P0.6), and the wind gray stays `#9ca3af`. The build plan is `docs/plans/done/winddancer-core.md`.

The options are made to combine. Any particle effect can trail any projectile or any melee cut. Spell circle layers stack, and each reads a **0 to 1 intensity**: 0 is the faintest everyday cast, 1 the strongest Winddancer will ever draw. Everyday abilities should sit under 0.5 so stronger ones have room above.

Each item has a complexity estimate:

- **Low**: a few changes to a few files.
- **Medium**: overhauls a small subsystem.
- **Large**: touches many parts of the code and likely needs a data migration.

Baseline: Winddancer has no theme yet. A green and gray wind tree can blur with several hues that other trees own, from `themes/abilityThemes.ts`:

- Command: primary lime `#d9f99d`, secondary teal `#0f766e`. The nearest green.
- Water: secondary `#5eead4`, a teal-mint that sits close to a jade wind.
- Storm: secondary `#a5f3fc`, a pale cyan. Another air-and-weather tree, so it is the closest in mood.
- Weapon: gray `#9ca3af`.
- Armory: primary `#4f6d8c`, secondary `#e7e5e4`. A cool gray-blue and a stone white.
- Garden Heart (the garden boss, `fxArt/gardenHeartArt.tsx`): hedge green `#166534` and olive `#3f6212` in its palette options. Dark greens, so a bright wind green stays apart from them.

Primary is the **mass** (blade bodies, ring strokes). Secondary is the **event** (blade edges, hit flashes, mote cores). The gray of the breeze is a fixed wind gray, `#9ca3af`, shared by every palette so the particles always read as air. Honest risk: that is exactly Weapon's gray. The two trees would share a gray, and the difference is mostly the green beside it. Decide in P0.1 whether to keep it or shift the wind gray cooler.

The same drawings are in the Storybook under **Winddancer** (`/campaign/ideas/storybook/winddancer`), which needs no login. It has a **mixer**: choose a palette, one projectile, one melee, any circle layers and any particle effects, and see them together in a loadout scene. It also has a **Freeze / Time** scrub. Every scene runs on one loop, so one scrub drives them all.

---

## P0: Must do

The palette cards show a Zephyr stack at intensity 0.2 so the colours can be judged on a faint cast; the chosen Highland card shows the selected loadouts instead. The studio below shows every piece. **Try in studio** loads a palette into it, the colour pickers nudge either colour (edits are not saved), and the **Intensity** slider moves every circle tile along the 0 to 1 scale.

> [!FX_PALETTE] Zephyr
> primary: #4ade80 Fresh green
> secondary: #e5e7eb Soft gray
> art: wind-proj-crescent, wind-melee-arc, wind-combo-zephyr@0.2
>
> A clean spring green with a pale gray edge. It reads as air and grass at once, and it sits well beside the breeze gray. Risk: the green is brighter than Command's lime and close enough to blur with it in a crowded fight. The soft gray edge washes out on lit ground.

> [!FX_PALETTE] Jade gale
> primary: #10b981
> secondary: #d1fae5
> art: wind-proj-crescent, wind-melee-arc, wind-combo-zephyr@0.2
>
> Deeper and cooler, a blue-leaning green with a minty edge. It holds contrast best on pale ground. Risk: it leans toward Water's teal `#5eead4` and Command's teal `#0f766e`, so it is the palette most likely to be mistaken for another tree. On Darkness the body loses some punch.

> [!FX_PALETTE] Sage
> primary: #8fb996
> secondary: #cbd5e1
> art: wind-proj-crescent, wind-melee-arc, wind-combo-zephyr@0.2
>
> Muted and calm, a gray-green. It feels like a quiet, high-country wind. Risk: it is the least saturated option, so it is close to Weapon's gray and Armory's stone white, and the blades are easy to lose on the dark. Hit flashes need the pale secondary to carry them.

> [!FX_PALETTE] Spring mint
> primary: #86efac
> secondary: #f8fafc
> art: wind-proj-crescent, wind-melee-arc, wind-combo-zephyr@0.2
>
> Light and airy, almost white at the edges. It is the brightest and most "wind" of the six. Risk: on lit ground the mint washes out, and the near-white edge is the generic flash colour for healing and UI. It is also nearest to Command's lime.

> [!FX_PALETTE] Slate gale
> primary: #94a3b8
> secondary: #4ade80
> art: wind-proj-crescent, wind-melee-arc, wind-combo-zephyr@0.2
>
> The inverted one: a gray mass with a green event. Blades read as gray steel in the air and flash green on a hit. Risk: the mass is a blue-gray that sits right beside Weapon and Armory, so it is the weakest at saying "Winddancer" until the green flashes land. The upside is strong contrast on both dark and lit ground.

> [!FX_PALETTE] Highland
> primary: #16a34a
> secondary: #bbf7d0
> art: wind-chosen-crescent-arc, wind-chosen-whirl-cyclone, wind-combo-eye@0.2
>
> A saturated mid green with a pale lime edge. The boldest and most readable on lit ground. Risk: it is close to the garden boss greens (Queen's Garden hedge `#166534`), and the thin particle lines lose contrast against a dark body on Darkness.

> [!FX_STUDIO] Winddancer studio
> styles: none
> palette: Highland
> intensity: 0.3
> art: wind-proj-crescent, wind-proj-shears, wind-proj-whirl, wind-melee-arc, wind-melee-cross, wind-melee-cyclone, wind-circle-breeze, wind-circle-spiral, wind-circle-motes, wind-circle-glyphs, wind-circle-chase, wind-circle-wall, wind-circle-compass, wind-circle-pulse, wind-combo-eye, wind-combo-bladesong, wind-combo-zephyr, wind-combo-windrose, wind-fx-streams, wind-fx-curls, wind-fx-specks, wind-fx-ribbons, wind-loadout, wind-chosen-crescent-arc, wind-chosen-crescent-cross, wind-chosen-crescent-cyclone, wind-chosen-whirl-arc, wind-chosen-whirl-cross, wind-chosen-whirl-cyclone
> The first six tiles are the projectiles and melee cuts, the next eight are the circle layers, then four suggested stacks, four particle effects, then one loadout with everything together, and last the six selected loadouts (each kept projectile with each kept cut, in the Eye of the storm and breeze lines). All are SVG mock-ups painted from one model per piece, so counts and speeds are close to what would ship. Any particle effect can be put on any projectile or cut in the Storybook mixer. Try each on the Darkness and Lit backgrounds: thin green lines are the first thing to vanish.

### [x] P0.1 Choose the palette

**Complexity:** Low

Six palettes are above. Also decide whether the shared wind gray `#9ca3af` stays (it equals Weapon's gray) or moves a little cooler.

**Decided:** **Highland** (`#16a34a` / `#bbf7d0`): a saturated mid green with a pale lime edge. The shared wind gray stays `#9ca3af`, the same as Weapon's gray: the green beside it is enough to tell them apart.

### [x] P0.2 Choose the projectile

**Complexity:** Low

Three wind blades fired at close or mid range, on slight curves. Each thins out and scatters where its range ends. Each has a default particle trail, which the mixer can override.

- **Crescent blade**: one thin crescent on a gentle curve, breaking into curls at its range. The everyday shot. Default trail: breeze lines.
- **Twin shears**: two blades bow out either side and cross on the target. Reads as heavier and surer. Default trail: breeze lines and motes.
- **Whirling edge**: three blades spin as a disc that drifts on a slow curve. The busiest and the slowest-feeling. Default trail: turning curls.

**Decided:** keep the **Crescent blade** and the **Whirling edge**, each for its own cards. Twin shears is dropped.

### [x] P0.3 Choose the melee

**Complexity:** Low

Three larger wind-blade sword cuts. Each nudges what it hits.

- **Gale arc**: one wide crescent sweep. The enemy is nudged back along it. Default trail: breeze lines.
- **Cross cut**: two fast diagonal cuts form an X. Each nudges sideways. Default trail: motes and pixels.
- **Cyclone spin**: a full spin ring. Everything near is pushed outward. Default trail: turning curls.

**Decided:** keep all three. **Gale arc**, **Cross cut** and **Cyclone spin** are each a look a different sword card can use.

### [x] P0.4 Choose the spell circle layers

**Complexity:** Low

Eight layers, top-down round the caster. Each reads intensity, and they stack. What intensity 0 and 1 look like:

- **Breeze rings**: dashed current lines circle at different speeds. 0: two faint broken rings. 1: five rings, fast, both ways round.
- **Outward spiral**: thin spiral arms unwind out of the caster. 0: three short arms. 1: eight long arms, quick.
- **Orbiting motes**: green and gray dots and pixels on tilted orbits. 0: a handful, slow. 1: a swarm on many orbits.
- **Blade glyphs**: small crescent blades stand round a ring and turn. 0: four blades, thin ring. 1: eight blades, double ring.
- **Chasing crescents**: big crescents chase each other round the rim. 0: two slow crescents. 1: four crescents, long tails.
- **Cyclone wall**: a band of short fast arcs at the rim, like a tornado from above. 0: a thin, sparse band. 1: a dense, wide band.
- **Compass rose**: sharp blade points turn slowly, like a wind rose. 0: four short points. 1: eight long points, inner rose.
- **Pressure pulse**: thin rings of air ripple outward, and the cast is a push ring. 0: one slow ripple. 1: quick ripples, a big push ring.

Suggested stacks (in the studio and the Storybook):

- **Eye of the storm**: cyclone wall, orbiting motes and pressure pulse. The heaviest look.
- **Bladesong**: blade glyphs, breeze rings and chasing crescents. The most "sword" look.
- **Zephyr**: outward spiral and orbiting motes. Light and quick to read.
- **Windrose**: compass rose, breeze rings and pressure pulse. Clean and formal.

**Decided:** **Eye of the storm** (cyclone wall, orbiting motes, pressure pulse) on Winddancer casts. Everyday abilities still sit under 0.5 so stronger ones have room above; the per-ability intensities are set when the cards are built.

### [x] P0.5 Choose the particle effects

**Complexity:** Low

Four effects for what a moving body, blade or cut sheds. Any of them can trail any projectile or cut.

- **Breeze lines**: thin green and gray streaks run back along the motion. Clean on straights.
- **Turning curls**: small circling lines peel off when the path bends. Few on a straight, more on a bend.
- **Motes and pixels**: small green and gray circles and square pixels drift and fade.
- **Twin ribbons**: two thin wavy ribbons twist round each other behind the mover.

**Decided:** **Breeze lines** for movement, on blades, cuts and moving units. Turning curls, Motes and pixels and Twin ribbons are not used.

### [x] P0.6 How Swift looks

**Complexity:** Low (a decision; the build cost is in P1.6)

Swift is an existing keyword: the caster keeps full walking speed during the windup (`windupMovement: 'swift'`). It has no look of its own yet, and Winddancer leans on it, so it needs one.

**Decided:** the breeze lines, at a **lower** density than a Winddancer's own trails, on any unit that moves during a Swift windup. The sparse streaks hint at the wind, which ties the keyword to Winddancer without a new mark. They are always drawn in the Winddancer green and the wind gray, whichever tree the Swift ability belongs to (Dodge and Static Step get them too).

---

## P1: Good to do

### [x] P1.1 Add a WINDDANCER_THEME and an AbilityGroupId

**Complexity:** Low

**Done:** `WINDDANCER_THEME` and `WIND_GRAY` in `themes/abilityThemes.ts`; `AbilityGroupId.Winddancer = 17` with the folder `card_defs/17_winddancer_core/`.

Add `WINDDANCER_THEME` to `themes/abilityThemes.ts` with the chosen primary and secondary (this is a secondary-bearing theme from the start; follow "Giving a group its first secondary" in `themes/AGENTS.md`). Add `Winddancer = 17` to `AbilityGroupId` in `card_defs/AbilityGroupId.ts`, the next free id after `EnemyGardenHeart = 16`, with a doc line pointing at `card_defs/17_winddancer_core/`. The shared wind gray lives in the theme file too, as a token, not a hard-coded hex in painters.

### [x] P1.2 Wind blade projectile visuals as engine data

**Complexity:** Medium

**Done:** Curved projectile path: `Projectile.turnRate` (serialized) with `withCurveToAim` and `game/projectiles/projectileCurve.ts`; blade defs `wind_crescent` and `wind_whirl` in `projectile_defs/windBladeDef.ts`, with the def-level `onExpire` hook spawning `createWindScatter`.

Do not build a Winddancer-only painter. Add a **curved-path property** to projectile defs: a reusable curve (a sideways offset over distance, with a direction and a strength) that any projectile can use, following the "def-based property" pattern in the `game-object-def-pattern` skill. Pair it with a blade sprite (a crescent, drawn from the palette) and a range-end scatter. The Crescent blade and the Whirling edge (a spinning disc of three blades) become presets of that data. Add a headless test that a curved projectile still hits what the curve says it should.

### [x] P1.3 Wind melee cut as a reusable large-blade swing

**Complexity:** Medium

**Done:** `game/effects/windCut.ts` (`WIND_CUT_PRESETS.galeArc / crossCut / cycloneSpin`, painter `effect_defs/windCutEffects.ts`); beside the melee archetype, not replacing it.

Build the cut as a reusable large-blade swing effect that any sword ability can use, with the sweep shape (arc, cross, full spin), the size and the palette as data. Gale arc, Cross cut and Cyclone spin are presets. It should sit beside the existing melee strike archetype (`abilities/archetypes/defineMeleeStrike.ts`), not replace it.

### [x] P1.4 A reusable nudge building block

**Complexity:** Medium

**Done:** The lowest knockback tier was not used. Added the `nudgePrimaryTarget` ability effect over the existing `applyNudgeToUnit` (no CC, no interrupt), in `abilities/events/`.

Knockback already exists: the `knockback` keyword (tooltip text, with the tier logic in `crowdControl/knockbackKeywords.ts`), `landAreaStrike` in `abilities/areaStrike.ts` for knockback and stun from a point that is not the caster, and the melee and lobbed-blast archetypes that set it. What is missing is a **small, gentle nudge**: a short push that moves a unit a little without stunning or interrupting it as hard as knockback does. Check whether the lowest knockback tier is already small enough. If it is, add a named nudge preset to it. If not, add a nudge as a small tier of the same system (direction from the cut or the blade, a short distance, no stun), so the build stays one crowd-control family and not a second push system.

### [x] P1.5 The Eye of the storm layers as layeredCircle layers

**Complexity:** Medium

**Done:** `game/spellCircles/windCircleLayers.ts` (`windWall`, `windMotes`, `windPulse`), registered in `layeredCircle.ts`, stack `eyeOfTheStorm`, style `winddancer`; previews in `fxStages/winddancerStages.ts` at 0, 0.35 and 1.

Build the chosen layers as engine pieces, the way Light's P1.1 did: one pure model per layer in `game/spellCircles/`, registered in `layeredCircle.ts` with `registerCircleLayer`, shared by the battle painter and the Ideas tiles so the art and the game cannot drift. The layers take their colours as data, so another tree can stack the same breeze rings or motes in its own palette later. The layers are the cyclone wall, orbiting motes and pressure pulse. Add the stack as a named preset (`eyeOfTheStorm`) in `CIRCLE_LAYER_STACKS`, add `fxStages/` previews of the real circle at 0, 0.45 and 1, and show it in the Storybook's Effects entry.

### [x] P1.6 A breeze-line emitter

**Complexity:** Medium

**Done:** `game/effects/breezeLines.ts` (`BreezeLine`), attached through projectile trails (`PROJECTILE_PARTICLE_TRAIL_PRESETS.breeze()`) and `BuffParticleAuraDef.breeze`; the Swift look is `swiftBreeze()` via `resolveCastParticleAura`.

Build a breeze-line emitter in the effects system (see `game/effects/AGENTS.md`), attachable to any projectile, melee cut or moving unit: thin green and gray streaks spawn along the motion and slide back as they fade. Take the emitter's input as a track (position over time, with heading and speed derived), as the art does, so the other particle styles in the artbook can be added later as more styles of the same emitter. The Swift look (P0.6) is the same emitter at a low rate, worn by a unit during a Swift windup.

---

## P2: Nice to do

### [ ] P2.1 Intensity from research

**Complexity:** Medium

Let Winddancer research nodes raise an ability's circle intensity (a node that makes a spell stronger makes it look stronger), so a fully upgraded blade shot shows more rings and a wider spiral.

### [ ] P2.2 A card icon set

**Complexity:** Medium

Draw a small icon set for Winddancer cards from the chosen blade and cut shapes (a crescent, a cross, a spin), in the chosen palette, so the cards in the hand read as wind at a glance.

---

## Suggested order

- P0 is decided. The build plan is `docs/plans/done/winddancer-core.md`.
- Then P1.1, which unlocks the rest.
- Then P1.5 and P1.6, since every card uses the circle and the particles.
- Then P1.2, P1.3 and P1.4 as the first cards need them.
- P2 when research calls for it.
