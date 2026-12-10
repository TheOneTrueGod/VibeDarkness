# Winddancer core (ability group 17)

Winddancer is the wind core. Its cards fire curved wind blades, cut with large wind-blade swings, and nudge enemies around.

**Rules voice:** Imperative, verb first. "You" is flavour only. A nudge is not `{Knockback}`; Gale Spin is the knockback. The shared clear-effects rule is `{Gust}`. Swift Dash is the card that keeps the **Swift** keyword. **Built:** `AbilityGroupId.Winddancer = 17`; five cards, registered in `abilities/AbilityRegistry.ts` and `card_defs/index.ts`; research tree `researchTrees/trees/winddancer.ts` (`winddancer_core`); core item `025`. Design, spine table and mechanics: `WinddancerCore.md` in this folder.

**Light and heavy attacks.** Wind Blade and Wind Slash are light attacks: they combo into each other, with a short startup and a long cooldown when the combo is not taken. Each opens with the Wind Slide, then the caster is stopped from the end of the slide until the combo plane. Whirling Edge and Gale Spin are heavy attacks: a longer windup under a spell circle, and the caster is stopped or at the heavy movement penalty through the cast. Whirling Edge is heavy through the windup and stopped from the throw until the combo plane. Gale Spin stays heavy through the windup and the spin.

| Card | Ability | Folder |
|---|---|---|
| 1701 | Wind Blade | `1701_WindBlade/` |
| 1702 | Swift Dash (its own node; Dodge stays) | `1702_SwiftDash/` |
| 1703 | Wind Slash | `1703_WindSlash/` |
| 1704 | Gale Spin | `1704_GaleSpin/` |
| 1705 | Whirling Edge | `1705_WhirlingEdge/` |

`windSlide.ts` is the shared Wind Slide (the opening slide of Wind Blade and Wind Slash): `windSlideInterval()` as the first timing, `createWindSlideTargetPreview({ abilityId, ... })` as the card's `renderTargetingPreviewSelectedTargets` (given the card's id, once the caster's cast is past the slide, as at the ITS playahead pause for a later pick, it keeps the taken slide drawn from where it started to where the caster stopped, so the movement target stays visible while the attack is aimed) (timing-select cards never get `renderTargetingPreview` called, so a preview there never draws). `winddancerConstants.ts` holds every id and tuning number; import names from it rather than repeating numbers. Engine code (`game/`, `resources/`, `researchTrees/` outside `trees/`) must not import this folder (`contentLayering.test.ts` guards it).

**Training upgrades** live on the Training tree (`researchTrees/trees/training.ts`) at rank 11, drawn in this tree's chrome, and show up in the Core Upgrade's reward pool. More Blades and Stronger Slash need the Winddancer Core. Longer Gale needs Gale Spin. Second Edge needs Whirling Edge, and its extra disc throws only when that cast's combo count is above 2. They modify the existing cards (`repeatCountFlat`, `damageFlat`, `maxTargetsFlat`); they do not add new cards.

**Visual identity:** look artbook `docs/ideas/plans/0014_2026-11-28_winddancer-core-look.md`; art `components/minionBattlesHomePage/Ideas/fxArt/winddancerArt.tsx` (`WIND_CHOSEN`); Storybook `/campaign/ideas/storybook/winddancer`. Highland palette (primary `#16a34a` mass, secondary `#bbf7d0` event) plus the wind gray `#9ca3af` (shared with Weapon on purpose), all read through `WINDDANCER_THEME` / `WIND_GRAY`, never as hex in painters.

**Swift look:** any unit moving during a Swift windup (every tree) sheds breeze lines at low density, in Winddancer green and wind gray (`resolveCastParticleAura`, `swiftBreeze`).

**Closed questions:** the group id is 17; the resource is Momentum (`resources/Momentum.ts`, granted by the core item); pushes are nudges, except Gale Spin which knocks back clockwise around the caster and stuns; the Cross cut preset (`WIND_CUT_PRESETS.crossCut`) is built but no card uses it yet.

**Build the engine, not the feature** (see `../../AGENTS.md`): curved blade path, wind cut, nudge, dash wings, tow, innate Combo and breeze lines are reusable engine pieces. Their docs: `abilities/AGENTS.md` and `game/effects/AGENTS.md`.
