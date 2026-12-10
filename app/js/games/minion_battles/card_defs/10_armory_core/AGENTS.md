# Armory Core

Conjured weapons and the objects they leave on the field. The tree's identity and ability list are in `ArmoryCore.md`.

## Flavour

The Armory Core player draws energy and materials out of the terrain around them and forges weaponry from it. Research node flavour text, and card flavour text, should tell that story: the ground giving up what the player needs, shaped into a blade, a mace, a buckler or a post. Flavour may use "You". Rules lines are imperative and do not. A sword nudge is not `{Knockback}`; the mace is. Copy rules are in `.claude/skills/narrative/writing-style-abilities/STYLE.md`.

How swords and maces should differ — speed, hit band, lunge, bleed, knockback, stun — is in `../../../../researchTrees/trees/Weapons.md`. Read that before adding or retuning a conjured weapon. The shield's slot ability is Throw Shield, with one use, and Burst (Release Charge) is its other mode. A weapon whose held ability should leave nothing sets `leaveTokenWhenHeldUsesEnd: false`. While a weapon is held, its Create card's slot is that held ability, and the other mode (Throw Sword, Whirl, Burst) never takes a slot of its own. Equipping selects that card's first mode. Equipped weapon abilities stay on the bar. A weapon whose every held strike should leave a token (sword, mace) sets `dropTokenEachHeldUse` and calls `landHeldWeaponStrike` on the impact frame. Charge Sword follows Swing Sword, and Charge Mace follows Swing Mace.

## Combo

Weapon abilities from this tree inherit the Combo of the player's basic weapon attacks: tag each one `weaponCombo`, and Flurry (the Weapons tree's Combo research) gives it the same `{Combo N}` as Swing Sword or Swing Mace. Its window opens where its last Cooldown starts, so put that right after the first hit. Charge Sword, Charge Mace and Throw Shield carry the tag. The other modes (Throw Sword, Whirl, Burst) deliberately do not. The held strikes get research modifiers because `expandAbilityIdsForResearchModifiers` adds each conjure card's held and release abilities.

A discarded or thrown sword is a real field object on the frame it is created: the slash impact, or the moment a thrown sword hits or reaches max range. Its resting picture stays hidden until the flight effect finishes. Game time and wall time both count, so an order pause does not freeze the picture. That hide-until-arrival check is `ConcealedArrivalClock` in `game/fieldObjects/concealedArrival.ts`. `FieldObjectManager` creates the object and its flight together.

## How it is built

The Armory is content on top of generic engine pieces; the engine never imports this folder (`game/contentLayering.test.ts`).

- **Registration.** `registerArmoryContent()` in `register.ts` registers the three `ConjuredWeaponDef`s (with their `art`) and the turret and Repair Post `DeployableDef`s. Ability files do not import it for side effects. Tests that skip `abilities/AbilityRegistry.ts` call it in a `beforeAll`.
- **Archetypes.** Create Sword and Create Mace are `defineConjure` configs; Throw Sword and Throw Shield are `defineThrownWeapon` configs. Create Shield is a `defineDirectionalShield` with the conjure hooks, and Release Charge is a `defineConeStrike`. All live in `abilities/archetypes/`.
- **Engine definitions.** Weapons: `game/conjuredWeapons/AGENTS.md`. Deployables, tokens and landing: `game/fieldObjects/AGENTS.md`. The conjure orbit is the Armory's spell circle style (`armory`, `game/spellCircles/`), so it fades out if a Create cast is cut. Orbit, discard arc and whirl effects take their shape and colour from effect data (`game/effect_defs/weaponEffects.ts`), so the Armory passes its numbers in.
- **Colours** come from the `armory` theme, by role (below). Archetype colours default from the theme when a config leaves them out.

## Colour

Quench, the `armory` theme. The values and the role rules (primary, secondary, shade, font) live in `../../themes/` — read `themes/AGENTS.md` before choosing a colour. The `ARMORY_*_COLOR` exports in `armoryConstants.ts` read from that theme.

- **Primary** (blue-steel): tree chip, turret footprint, core disc, and the body of a conjured weapon.
- **Secondary** (bone): Charge, the slash trail, borders, the bright centre of the weapon, the turret barrel, and loaded shot pips.
- **Shade**: the grip and empty pips.
- Armory SVGs use only theme colours plus black and white; `themes/svgPalette.test.ts` enforces it.
- Conjured-weapon fills are fully opaque, with a thin black outline, so a token reads on the ground. The resting token is drawn at full sprite alpha.
- `chargeSword.svg` is the upright picture: Create Sword, Charge Sword, the conjure orbit, the throw's flight, and the dropped token. `chargeSwordThrow.svg` is that sword tipped, with a short trail, and only the Throw Sword card uses it.
- `chargeMace.svg` is the upright picture: Create Mace, Charge Mace, the conjure orbit, and the dropped token. Whirl's card picture lives in `1007_Whirl/`. It uses this same palette.
- `shield.svg` is the upright buckler (rim, rivets, boss): Create Shield, the conjure orbit, the throw's flight, and the dropped token. `shieldThrow.svg` is that buckler tipped, with a short trail, for the Throw Shield card only. Release Charge's card picture lives in `1009_ReleaseCharge/`.
- The block arc is primary with a secondary edge. Release Charge's preview cone is the same, and its flash is secondary. The thrown buckler's trail is secondary.

| Path | Owns |
|---|---|
| `1001_CreateSword/` | Spend Charge and replace this card with Charge Sword (toggle: Throw Sword). Four blades orbit the caster, who can keep walking at a reduced speed |
| `1002_ImprovisedSword/` | Charge Sword, the slash. Every slash drops a sword token (`dropTokenEachHeldUse`); the last one discards the sword |
| `chargeSword.svg` | Ghostly blade for Create Sword, Charge Sword, the throw's flight, and the dropped token |
| `chargeSwordThrow.svg` | Same blade, tipped and trailed, for the Throw Sword card only |
| `1003_ThrowSword/` | The throw. The sword becomes a token when the projectile stops |
| `1004_DeployTurret/` | The folded turret that becomes a placed deployable when it lands. Costs 4 dropped weapons in reach, not Charge |
| `1011_RepairPost/` | Repair Post: a `healPulse` deployable that heals allies each quarter round, paid for with 4 dropped weapons in reach; `repairPost.svg` is its card |
| `1005_CreateMace/` | Spend Charge and replace this card with Charge Mace (toggle: Whirl). The orbit uses the mace picture |
| `1006_ChargeMace/` | Charge Mace, the swing. Same strike as Swing Mace. Every swing drops a mace token; the last one discards the mace |
| `1007_Whirl/` | The full-circle release, and the swung-mace card picture |
| `chargeMace.svg` | Ghostly mace for Create Mace, Charge Mace, the orbit, and the dropped token |
| `1008_CreateShield/` | A standard directional shield (`defineDirectionalShield`) that spends Charge and blocks for `CREATE_SHIELD_CAST_DURATION`. The spinning bucklers last `CREATE_SHIELD_CONJURE_DURATION`, and this card becomes Throw Shield (toggle: Burst) then, on Throw. At `CREATE_SHIELD_INTERRUPT_AT` any ability ends the rest of the block, and a pass keeps it up. The first block gains Charge |
| `1009_ReleaseCharge/` | Burst, Throw Shield's other mode. Cone of Light's numbers through `defineConeStrike`, costs Charge, and leaves no token |
| `1010_ThrowShield/` | The slot ability after Create Shield. Strikes, bounces to the nearest enemy in `THROW_SHIELD_BOUNCE_RANGE` (`Projectile.bounceRange`), and becomes a token where it stops. Toggles to Burst. Thick tapered trail |
| `shield.svg` | Buckler for Create Shield, the orbit, the throw's flight, and the dropped token |
| `shieldThrow.svg` | Same buckler, tipped and trailed, for the Throw Shield card only |
| `register.ts` | `registerArmoryContent()`: the three conjured weapons (which abilities each swaps in, and their art) and the turret and Repair Post `DeployableDef`s. Called from `abilities/AbilityRegistry.ts` and `card_defs/index.ts`; idempotent |
| `armoryConstants.ts` | Ids, token kinds, the shared Charge cost, held-use counts, the shared conjure orbit, and the palette. One ability's tuning lives in its folder (`NNNNConstants.ts`); Charge pool numbers live in `resources/Charge.ts` |
| `armoryCore.test.ts` | Behaviour tests for every Armory ability |
