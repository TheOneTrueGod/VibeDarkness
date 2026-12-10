# Gravity Core

Gravity skill cards (group `09`). Design, the ability spine and Push/Pull rules are in `GravityCore.md`.

## Flavour

The Gravity Core player feels the pull between everything on the field, and learns to grip it: drawing enemies in, throwing them aside, and turning their own weight against them. The near-misses of passing blades and arrows feed that grip.

- Talk about the pull between things, weight, the ground's hold, leaning and falling. Keep it low tech: no scientific words (mass, force, orbit, void, space, gravity fields).
- Flavour uses "You". Rules lines are imperative and do not. One line per mode (Pull, Push); do not describe both modes in one rules line.
- Copy rules are in `.claude/skills/narrative/writing-style-abilities/STYLE.md`.

## Spell circle

Every Gravity ability draws the `gravity` vortex over its windup with `gravitySpellCircle(intensity)` (`gravitySpellCircle.ts`). Each ability's intensity is its own constant in `gravityConstants.ts` (`*_SPELL_CIRCLE_INTENSITY`), a design call for how heavy the cast should feel, not a formula. Keep current spells under `GRAVITY_SPELL_CIRCLE_MAX_INTENSITY` (0.5): the top half is for stronger abilities still to come. A new Gravity ability with a windup adds the same entry; one that picks its target mid-charge passes `castSeconds` so the circle lands with the payoff (Ease Burdens).
