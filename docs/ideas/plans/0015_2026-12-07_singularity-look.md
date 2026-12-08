# Singularity: the look

**Singularity** (card 0907) is a new Gravity Core ability: "Focus gravitational disturbances to create a micro black hole, then launch it." After a 0.8 s windup under the gravity spell circle, the caster launches a slow orb (about 55 px/s for 3.5 s). Its 40 px hitbox shrinks to 20 px as it flies. It deals 8 damage to each enemy it touches, piercing up to 5. Every 0.25 s it tugs enemies within 40 px of its edge toward its centre: at most four tugs per enemy, each weaker than the last (12, 8, 5, 3 px), so it nudges them but never drags them along behind it. The mechanics are being built now; this artbook picks how the hole **looks**.

Each scene plays the whole cast on a loop at battle scale (units are 20 px radius): the windup with the real gravity vortex round the caster while motes gather into the forming hole, the flight past six enemies (the four in its path get hit, the others are only tugged, and a faint ghost arrow marks each tug), then the hole winking out. The enemy motion is one simulation shared by all four looks, so only the hole differs.

Each item has a complexity estimate:

- **Low**: a few changes to a few files.
- **Medium**: overhauls a small subsystem.
- **Large**: touches many parts of the code and likely needs a data migration.

Baseline: the gravity spell circle uses **Starfall** (`#6d28d9` / `#fde68a`, plan 0012), while `GRAVITY_THEME` is still the shipped violet `#a855f7`. The tree's visual rules (`GravityCore.md`): **orbiting orbs** are the hallmark; nudges use the understated ghost arrow, with no trail. The Gravity Locus Pull field already draws a small black hole at its locus, so the projectile should read as related but not identical (a field sits still, this one moves).

**Chosen (2026-12-07):** the **Lensed orb**, a mix: the Pocket vortex's centre orb (void core, breathing starlight rim, soft halo) with the Lens's bent ground specks, drawn only inside the pull radius (hitbox + 40 px) so nothing bleeds past the reach of its tug. It is the first tile in every row below.

The same scenes are in the Storybook under **Singularity** (`/campaign/ideas/storybook/singularity`), which needs no login.

---

## P0: Must do

> [!FX_PALETTE] Starfall
> primary: #6d28d9 Royal violet
> secondary: #fde68a Starlight
> art: singularity-orb, singularity-vortex, singularity-disk, singularity-lens, singularity-orrery
>
> The spell circle's pair, so the hole looks born from the circle that made it. Gold starlight reads as "hot matter" on the disk and orbs. Risk: gold sits near Light `#eab308`; the dark core keeps it Gravity.

> [!FX_PALETTE] Violet
> primary: #a855f7 Gravity violet
> secondary: #ddd6fe Pale violet
> art: singularity-orb, singularity-vortex, singularity-disk, singularity-lens, singularity-orrery
>
> The shipped theme violet, matching the resource bar and the other Gravity cards' effects today. Softer and cooler; the accretion disk loses its heat.

> [!FX_STUDIO] Singularity studio
> styles: none
> palette: Starfall
> art: singularity-orb, singularity-vortex, singularity-disk, singularity-lens, singularity-orrery

### [x] P0.1 Choose the look

**Complexity:** Low

- **Pocket vortex**: the spell circle's own vortex model, shrunk to a projectile. Motes spawn in the pull zone and spiral into a hole about 40% of the hitbox, under a soft glow, with a faint dashed ring at the edge of the pull. Each tug pulse sends a ring contracting from the pull edge into the hole. It reuses `gravityVortex.ts`, so it is the cheapest to build and is clearly the circle "launched". Risk: busy; it looks a lot like the Gravity Locus Pull field.
- **Accretion disk**: a black core ringed by a bright photon ring and a three-band spinning disk (hot starlight inside, violet outside), brighter on one side as it turns. Each tug flares the disk and pulls a streak of light from the tugged enemy toward the core; a hit throws sparks that spiral in. The most "black hole" and the most readable as a projectile. Risk: the brightest of the four, so it draws the eye in a crowded fight.
- **Lens**: almost invisible. A small black pinhole with a faint Einstein ring; the ground specks it passes over are bent round it (a real lensing formula), and rings sink slowly into it. Tugs send a pale ring in; a hit leaves a dark ripple on the enemy. The quietest and most unusual. Risk: hardest to see on lit ground and at zoom 0.5, and the ground bending needs specks drawn under it in game (new work).
- **Orrery**: the tree's hallmark orbiting orbs (three starlight orbs) and a dozen tumbling debris chips round a dark core. As the hole shrinks it sheds chips that spin off and fade; each tug draws a dashed tether from the enemy; each hit pulls a gray chip from the enemy into the orbit. Ties best to `GravityCore.md`'s orbiting-orbs rule and makes the shrink visible. Risk: the chips read as "rock" (Earth) if overdone.

- **Lensed orb** (chosen, from feedback): the Pocket vortex's centre orb with the Lens's specks. The lens bends every ground speck within `P - E^2/P` of the centre (P = hitbox radius + 40 px pull) into the band between the Einstein ring (0.62 of the hitbox radius) and the pull edge, fading out just before it, so the specks show exactly where the hole tugs and shrink in with it. Each tug pulse sends a pale ring from the pull edge into the orb; a hit leaves a dark ripple on the enemy.

**Decided:** Lensed orb.

### P0.2 Choose the palette

**Complexity:** Low

**Recommendation:** Starfall, the spell circle's pair, so the windup and the hole match.

> [!DECISION] Which palette?
> Starfall or Violet. Default: Starfall.

---

## P1: Good to do

### [x] P1.1 Build the chosen look as the projectile's painter

**Complexity:** Medium

Replace the placeholder painter with the chosen look, driven by the projectile's current radius, its life share, and its tug and hit events. Keep the look's numbers in one style data object, so another gravity projectile can reuse it.

Done. The look is the pure model `game/projectiles/projectile_defs/lensedOrb.ts` (`LENSED_ORB_LOOK` + `lensedOrbFrame`), drawn by `singularityDef.ts` in game and by the artbook tile, so they match. Specks are fixed to the world (one per 19 px grid cell, kept faint: opacity at most 0.55), so the orb swims through them. When the orb vanishes, its `onExpire` leaves the specks where they were to fade out over 0.45 s (`effect_defs/lensedOrbSpecks.ts`). It paints in Starfall (the spell circle's pair) until P0.2 says otherwise.

### [x] P1.2 Show the real projectile in the Storybook

**Complexity:** Low

Add the in-game painter to the Singularity entry (or Effects), next to these mock-ups, at zoom 2.0 and 0.5.

Done: stage `singularity-orb-ingame` (`fxStages/singularityStages.ts`), under the Lensed orb tile.
