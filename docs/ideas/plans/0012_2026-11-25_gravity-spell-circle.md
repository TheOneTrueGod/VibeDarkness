# Gravity: the spell circle

Gravity has no spell circle yet. **Update (round 2):** a new option, **Vortex**, now leads the list. It builds on the event horizon (liked in its light form), with a soft glow filling the circle. Particles spawn round the rim and spiral in, faster and smaller as they near the centre, until the hole swallows them. It is drawn **top-down**, as the battle camera sees it, and the studio also shows it **in game**: painted round a real player on the battle renderers at zoom 2.0 and 0.5. The palette is not chosen yet, so judge the motion first and try it in each palette. The five first-round options stay below it for comparison; they are drawn in a slight perspective, which the game does not use.

This artbook offers particle effects for the circle, each drawn as a **light** cast and a **heavy** cast of the same spell. A light cast is sparse, pale and floaty. A heavy cast is dense, dark, slow and crushing: the ground under it darkens and the whole circle thumps. Pick one effect (and, if wanted, a palette) before anything is built. Nothing here is implemented yet.

Each item has a complexity estimate:

- **Low**: a few changes to a few files.
- **Medium**: overhauls a small subsystem.
- **Large**: touches many parts of the code and likely needs a data migration.

Baseline: `GRAVITY_THEME` in `themes/abilityThemes.ts` is primary-only, violet `#a855f7` (also the Gravity resource colour). `GravityCore.md` names **orbiting orbs** as the tree's hallmark (Force Push's hover carry). Spell circles exist for Storm, Earth, Light, Armory and Command (`game/spellCircles/spellCircles.ts`, painters in `effect_defs/`). Nearby hues: Darkness indigo `#6366f1`, the Court Magician's orchid `#f0abfc`, the Garden Heart's lilac `#e9d5ff`, Light gold `#eab308`. Primary is the **mass** (ring strokes, heavy debris, the darkened ground); secondary is the **event** (dust, runes, the hot inner disk, flashes).

The ability names the circle would serve: Force Push, Gravity Locus, Gravity Inversion, Gravity Shield, Collapse and Ease Burdens. "Light" and "heavy" could map to a short and a long windup, to a Push vs Pull mode, or to Ease Burdens vs Collapse (see P0.3).

---

## P0: Must do

The palette cards show two of the options so the colours can be judged on something; the studio below shows all ten drawings. **Try in studio** loads a palette into it, and the colour pickers nudge either colour (edits are not saved). The same drawings are in the Storybook under **Gravity Circles** (`/campaign/ideas/storybook/gravity-circles`), which needs no login.

> [!FX_PALETTE] Violet
> primary: #a855f7 Gravity violet
> secondary: #ddd6fe Pale violet
> art: grav-vortex-light, grav-vortex-heavy
>
> The shipped violet, plus a pale secondary. Familiar and matches the resource bar. The heavy casts lose some weight because the violet is bright; the darkened ground carries it. Pale violet sits close to the Garden Heart's lilac.

> [!FX_PALETTE] Abyss
> primary: #4c1d95 Deep violet
> secondary: #c4b5fd Periwinkle
> art: grav-vortex-light, grav-vortex-heavy
>
> Darker and heavier: the circle reads as weight before anything moves. Best for the heavy casts. Risk: the deep violet halo vanishes in darkness, and periwinkle drifts toward Darkness's indigo.

> [!FX_PALETTE] Starfall
> primary: #6d28d9 Royal violet
> secondary: #fde68a Starlight
> art: grav-vortex-light, grav-vortex-heavy
>
> Violet space with gold star dust: the most "cosmic", and the Collapsing star and Event horizon options suit it best. Risk: the gold is near Light `#eab308`, so a small light cast can read as the Light tree.

> [!FX_PALETTE] Nebula
> primary: #86198f Deep magenta
> secondary: #f5d0fe Pink mist
> art: grav-vortex-light, grav-vortex-heavy
>
> A warmer, nebula-like violet. Distinct from Darkness. Risk: it sits on top of the Court Magician's orchid, which is an enemy colour players learn to dodge.

> [!FX_STUDIO] Gravity circle studio
> styles: none
> palette: Violet
> art: grav-vortex-light, grav-vortex-heavy, grav-orrery-light, grav-orrery-heavy, grav-lens-light, grav-lens-heavy, grav-spiral-light, grav-spiral-heavy, grav-rune-light, grav-rune-heavy, grav-horizon-light, grav-horizon-heavy
> stage: grav-vortex-light, grav-vortex-locus, grav-vortex-heavy
> The **In game** rows are the real `gravity` spell circle (now built) cast again and again round a player on the battle renderers, top-down, in the studio's colours and background: intensity 0, 0.4 (Gravity Locus, the heaviest today) and 1. The windup is held at 1.6 s there so the motion can be judged; in battle it is 0.25 to 0.4 s. Below them, each pair of tiles is one option: left the light cast, right the heavy cast. Vortex's tiles and in-game rows come from one model, so they always match. The older tiles are SVG mock-ups; counts and speeds there are only roughly right.

### [x] P0.1 Choose the particle effect

**Complexity:** Low

The options, newest first:

- **Vortex** (round 2, from feedback): the event horizon's thin disk round a near-opaque black hole 90% of the caster's body radius (so it sits just inside the body's edge), under a soft glow that breathes slowly (primary at the edge, secondary toward the middle). Particles spawn just outside the rim and spiral in. Each one speeds up and winds tighter as it falls, stretching into a streak, and shrinks to about a third of its size before it fades into the hole. Light: about 26 small pale motes and a dashed rim. Heavy: about 44 particles, two to three times the size, a solid rim and a darker ground. The middle stays quiet in both: the same hole with a thin rim and a faint glow, so the heavy cast's weight comes from the particles.
- **Orrery**: chips of debris orbit the ring and spiral inward to the centre, with the tree's three hallmark orbs on a fixed orbit. Light: a few pale motes. Heavy: dark rock chips that tumble as they are dragged down. The closest fit to `GravityCore.md`'s orbiting-orbs rule.
- **Lensing**: the ground grid inside the circle is pinched toward the centre and breathes, rings contract inward and streaks of light are smeared toward a small lens. Light: the ground bends gently. Heavy: space is pinched hard and thick rings crush in. The most "warped space", and the quietest at small sizes.
- **Collapsing star**: star dust on spiral arms flows into a core that shrinks and then flashes. Light: two thin arms and a twinkling star. Heavy: four dense arms, the core implodes and throws a dark shockwave. Has a built-in beat that could mark the moment the spell lands.
- **Rune press**: rune shards fall from above and are pressed into the ring, leaving glowing runes on the ground. Light: they drift down like leaves and settle. Heavy: they slam in, squash flat, kick up dust, and the ring is cracked. The only option with vertical motion, so it reads well from the top-down camera as "weight".
- **Event horizon**: a black hole in the ground with an accretion disk (inner particles orbit faster than outer ones) and the far side of the disk lensed up over the hole. Light: a pinprick hole and a thin disk. Heavy: a wide hole and a dense, hot disk with a dark rim. The most dramatic, and the most likely to clutter a crowded fight.

**Decided:** Vortex, with two colour mixes added: about a fifth of the particles spawn already in the secondary, and about a fifth stay primary all the way in.

### [x] P0.2 Choose the palette

**Complexity:** Low

Once chosen, the pair becomes `GRAVITY_THEME`'s primary and secondary. That is Gravity's first secondary, so the steps in `themes/AGENTS.md` ("Giving a group its first secondary") apply.

**Decided:** Starfall (`#6d28d9` / `#fde68a`). For now the spell circle carries the pair in its own style data; `GRAVITY_THEME` (and with it the resource bar, research chrome and archetype defaults) is still the shipped violet. Moving the theme to Starfall is P2.2.

### [x] P0.3 What makes a cast light or heavy

**Complexity:** Low (a decision; the build cost is in P1.1)

**Decided:** a continuous **intensity** (0 = light, 1 = heavy), set per ability as a design call (first from cost, then retuned by hand). Today: Gravity Shield 0.04, Collapse 0.05, Force Push 0.12, Gravity Inversion 0.2, Ease Burdens 0.3, Gravity Locus 0.4. Everything stays under 0.5 so stronger abilities have room above.

---

## P1: Good to do

### [x] P1.1 Gravity spell circle style with an intensity

**Complexity:** Medium

Done. `gravity` style in `game/spellCircles/spellCircles.ts`, painted by `SpellCircleGravity` (`effect_defs/gravitySpellCircle.ts`) from the pure model in `game/spellCircles/gravityVortex.ts` (light and heavy presets, `vortexPresetAt(intensity)`). `intensity` is a generic `SpellCircleSpec` field passed to every painter. The circle opens out from the hole over the first part of the charge and falls into the hole over a 0.3 s linger after the cast. It shows in the Storybook's Effects entry (Spell circles card) with the other styles.

### [x] P1.2 Use the circle on the Gravity cards

**Complexity:** Low

Done. All six Gravity abilities draw it over their windup through `gravitySpellCircle(intensity)` (`card_defs/09_gravity_core/gravitySpellCircle.ts`), each with its own intensity constant.

---

## P2: Nice to do

### P2.1 Repaint the Gravity core icon

**Complexity:** Low

Repaint the Gravity core SVG to Starfall and add a small hint of the vortex (a dark hole with motes spiralling in).

### P2.2 Move the Gravity theme to Starfall

**Complexity:** Low

Set `GRAVITY_THEME` to Starfall (Gravity's first secondary: follow "Giving a group its first secondary" in `themes/AGENTS.md`), update the Gravity colour in `resources/resourceDisplayDefs.ts`, and point the `gravity` spell-circle style at the theme instead of its own hexes. Audit Gravity's archetype callers and telegraphs (Collapse's violet cone) for the darker primary.

---

## Suggested order

- P0 and P1 are done.
- P2.2, then P2.1.
