# Light: the spell circle

Light already has a spell circle (`light` in `game/spellCircles/spellCircles.ts`: a soft glow, a faint halo and eight mirrored motes), but only Gather Light draws it, and it looks the same for every cast. This artbook offers **ten looks** for a new one. Each is a **layer**, so the final circle can stack two or three of them. Six are plain glowing light, the baseline. Four are more advanced: the **dark sits behind the light**, pressing in, and the light pushes it back. The light stays the focus in all four.

Every layer reads a **0 to 1 intensity**: 0 is the faintest everyday cast, 1 the strongest Light will ever draw. The look slides smoothly between the two (more motes, longer rays, a brighter core, a deeper dark band), with no jumps. Everyday abilities should sit under 0.5 so stronger ones have room above them, as Gravity's do. **Chosen:** Last light (halo, lantern's edge, kindling the dark) in Gold; it is built (see P1.1).

Each item has a complexity estimate:

- **Low**: a few changes to a few files.
- **Medium**: overhauls a small subsystem.
- **Large**: touches many parts of the code and likely needs a data migration.

Baseline: `LIGHT_THEME` in `themes/abilityThemes.ts` is primary-only, gold `#eab308`; the shipped circle hard-codes a pale core `#fff7d6`. Nearby hues: Earth amber `#b45309`, Gravity's Starfall secondary `#fde68a` (the spell circle's star dust), the fallback amber `#f59e0b`. Primary is the **mass** (ring strokes, rays, the outer glow); secondary is the **event** (mote cores, the white-hot centre, flashes). The dark in the advanced layers is not a palette colour: it is the world's darkness, a fixed near-black indigo (`#05040d` to `#1e1b4b`), so it always reads as the dark the light is holding off, whatever gold is chosen. Darkness's own hue is indigo `#6366f1`, so the dark layers nod at it without using it.

The abilities the circle would serve: Light Blast, Light Imbuement, Gather Light and Shield of Light. Lay Hands draws one too (P0.3); Imbued Mace is a quick strike and does not.

---

## P0: Must do

The palette cards show the Dawn combo at intensity 0.1 and 0.8 so the colours can be judged at both ends; the studio below shows every layer and four suggested combos. **Try in studio** loads a palette into it, the colour pickers nudge either colour (edits are not saved), and the **Intensity** slider moves every tile along the 0 to 1 scale. The same drawings are in the Storybook under **Light Circles** (`/campaign/ideas/storybook/light-circles`), which needs no login and adds a **layer mixer** (tick any layers to stack them, with the stack shown at intensity 0, 0.25, 0.5, 0.75 and 1 side by side) and a **Freeze / Time** scrub. Each tile plays the charge (held 2.4 s so the motion reads; 0.4 to 1.5 s in battle), the cast, the linger and a short gap, top-down round a player drawn at its real size.

> [!FX_PALETTE] Gold
> primary: #eab308 Light gold
> secondary: #fff7d6 Pale core
> art: light-combo-dawn@0.1, light-combo-dawn@0.8
>
> The shipped gold and the shipped circle's core. Warm and familiar, and it matches the Light resource and research chrome. Risk: at low intensity the gold is close to Gravity's Starfall star dust, so a faint cast is told apart mostly by motion (Gravity's spiral in, Light's glow out).

> [!FX_PALETTE] Sunlit
> primary: #facc15 Sun yellow
> secondary: #ffffff White
> art: light-combo-dawn@0.1, light-combo-dawn@0.8
>
> Brighter and cleaner: the purest "light", and the dark layers contrast hardest against it. Risk: white cores read as generic (healing, UI flashes), and on lit ground the yellow washes out.

> [!FX_PALETTE] Candle
> primary: #d97706 Candle amber
> secondary: #fef3c7 Warm cream
> art: light-combo-dawn@0.1, light-combo-dawn@0.8
>
> Warmer and more intimate, a lantern in the dark; it suits "Lantern's edge" and "Kindling the dark" best. Risk: the amber sits between Earth `#b45309` and the fallback `#f59e0b`, so it blurs with Earth's dust.

> [!FX_STUDIO] Light circle studio
> styles: none
> palette: Gold
> intensity: 0.3
> stage: light-last-light-faint, light-last-light-imbuement, light-last-light-full
> art: light-halo, light-ring, light-gather, light-sparks, light-rays, light-wisps, light-eclipse, light-lantern, light-kindle, light-twilight, light-combo-dawn, light-combo-radiance, light-combo-last-light, light-combo-corona
> The first six tiles are the plain-light baseline, the next four put the dark behind the light, and the last four are suggested stacks. All are SVG mock-ups painted from one model per layer, so counts and speeds are close to what would ship; the in-game previews come once a layer is built. Try the dark layers on both backgrounds: on Darkness they read as a deeper dark with an indigo edge, on Lit ground as a real shadow.

### [x] P0.1 Choose the layers

**Complexity:** Low

Baseline, plain light (what intensity 0 and 1 look like):

- **Halo**: a soft glow swells round the caster and breathes, with a white-hot core on the body; at the cast it blooms out in a ring and fades. 0: a faint warm glow. 1: a wide, white-hot bloom. The quietest layer and the natural base for any stack.
- **Ring of light**: a bright ring draws in from the top, both ways round, with glints running along it; at the cast it flashes white and widens. 0: a thin ring and one glint. 1: a thick ring with turning notches and a dashed inner ring. The most "spell circle"; it marks the area clearly.
- **Gathering motes**: motes drift in from beyond the rim and sink into the caster; at the cast they burst back out. 0: a few slow motes. 1: a dense stream pours in. Reads as gathering power, which suits Gather Light.
- **Rising sparks**: sparks lift off the rim and float up the screen, twinkling, cooling from white to gold; at the cast they leap up. 0: a sparse few. 1: a fountain. Lively; the only layer with motion that is not round the centre.
- **Sunrays**: soft rays turn slowly round the caster, with thin rays turning the other way between them; at the cast they shoot long and fade. 0: five short rays. 1: a dozen long rays. The boldest silhouette; it may clutter a crowded fight at high intensity.
- **Orbiting wisps**: bright wisps with comet tails circle the rim, joining one by one; at the cast they spiral out. 0: two wisps. 1: six wisps with star glints. Clear at a glance, and the wisp count could show a second number (e.g. charges).

With the dark behind it (push and pull):

- **Eclipse corona**: a band of darkness hugs the outside of a bright ring, and soft tongues of light lick out into it and fall back. The dark band swells when the light exhales and is pushed out when it breathes in; at the cast the ring bursts outward and tears the band away. 0: a thin dark band, small flares. 1: a deep band, long flares. The most "holy light against the night".
- **Lantern's edge**: darkness rings the circle and smoky tendrils creep in toward the light; where one touches the edge it burns away in a spark. The light's edge breathes in and out against them; at the cast the light flares and the shadows snap back. 0: a few tendrils that creep close. 1: many tendrils, held far back. The clearest push and pull, and the darkest layer.
- **Kindling the dark**: dark motes with smoky tails are drawn in from outside; at the rim each catches light in a small flash and falls to the caster as gold. At the cast the gold bursts out and the dark motes are blown away. 0: a few. 1: a swarm. Light converting the dark; it pairs with Gathering motes.
- **Twilight wheel**: light rays turn one way over wider shadow rays turning the other. The stronger the cast, the wider the light and the thinner the shadow; at the cast the light flares wide and the shadow is gone. 0: wide shadow, thin light. 1: the light crowds the shadow out. The intensity reads most directly here.

Suggested stacks (in the studio and the Storybook): **Dawn** (halo, ring, gathering motes), **Radiance** (halo, sunrays, rising sparks), **Last light** (halo, lantern's edge, kindling the dark) and **Corona** (eclipse corona, gathering motes, orbiting wisps).

**Decided:** **Last light** (halo, lantern's edge, kindling the dark) on every cast, in the **Gold** palette (`#eab308` / `#fff7d6`). The dark is there at every intensity, so the push and pull is Light's signature rather than a mark of its strongest casts.

### [x] P0.2 How much dark

**Complexity:** Low

The dark layers are tuned so the light wins: the dark is always outside the circle or behind the light, and it is beaten back at every cast.

**Decided:** always (it comes with Last light). Intensity changes how much dark there is and how far back the light holds it: few tendrils creeping close at 0, many held far back at 1.

### [x] P0.3 Intensity for each ability

**Complexity:** Low (a decision; the build cost is in P1.2)

**Decided:** Gather Light 0.1, Light Blast 0.1, Shield of Light 0.3, Lay Hands 0.3 (it is due to become less of a quick strike), Light Imbuement 0.45. Imbued Mace draws no circle. All under 0.5, so stronger abilities have room above.

---

## P1: Good to do

### [x] P1.1 A layered spell circle style with an intensity

**Complexity:** Medium

Build the chosen layers as engine pieces, not a Light-only painter: one pure model per layer in `game/spellCircles/`, shared by the battle painter and these Ideas tiles so the art and the game cannot drift. A **layered** style takes its layers and colours as data (`data.layers`), so any tree can stack the same halo, ring or motes in its own palette later. The dark colours become theme tokens beside `DARKNESS_THEME`. Replace the `light` style with a preset of it, add `fxStages/` previews of the real circle at 0, 0.45 and 1, and show it in the Storybook's Effects entry.

**Done:**

- `game/spellCircles/layeredCircle.ts` is the model: a registry of layers (`registerCircleLayer`; halo, lantern and kindle so far), each a pure function from a frame and palette to shapes in three buckets (ground, glow, over), and named stacks (`CIRCLE_LAYER_STACKS.lastLight`).
- `effect_defs/layeredSpellCircle.ts` paints it in battle (`SpellCircleLayered`), under units (the new `IEffectDef.drawUnderUnits`), with the light added on top of the dark.
- The `light` style uses it with `data.layers`, in Gold; the old single-look painter is gone.
- The darkness is `WORLD_DARKNESS_TONES` in `themes/abilityThemes.ts`.
- The studio and Storybook tiles for those three layers draw from the same model (`fxArt/circleShapesSvg.tsx`); the other seven stay concept art.
- `fxStages/lightStages.ts` adds the in-game previews (the `stage:` line above), and the Storybook's Effects entry gained an intensity slider.

### [x] P1.2 Use the circle on the Light cards

**Complexity:** Low

Draw it over the windups of Light Blast, Light Imbuement, Gather Light (today only with the Light Imbuement research node), Shield of Light and Lay Hands, each with its own intensity constant.

**Done:** every one uses `lightSpellCircle(intensity)` (`card_defs/08_light_core/lightSpellCircle.ts`), with the intensities from P0.3 kept beside it.

---

## P2: Nice to do

### P2.1 Give Light a secondary

**Complexity:** Low

If Sunlit or Candle is chosen, set `LIGHT_THEME` to it (Light's first secondary: follow "Giving a group its first secondary" in `themes/AGENTS.md`) and point the circle at the theme instead of its own hexes.

### P2.2 Intensity from research

**Complexity:** Medium

Let Light research nodes raise an ability's circle intensity (a node that makes a spell stronger makes it look stronger), so a fully upgraded Light Blast shows the dark being pushed back.

---

## Suggested order

- P0.1, P0.2 and P0.3 together (they are one look decision).
- Then P1.1, then P1.2.
- P2 when the palette or research calls for it.
