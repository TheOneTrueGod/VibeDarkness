# Armory Core

Conjured weapons and the objects they leave on the field. The tree's identity and ability list are in `ArmoryCore.md`.

## Terms

Internal words for the three conjured weapons (sword, mace, shield). Use them in code, comments and docs; players see the card names.

- **Reloaded**: the weapon is held (`Unit.heldConjuredWeapons`). Its Create card's slot shows the basic attack, which toggles to the secondary attack.
- **Out of ammo**: the weapon is not held, and its Create card shows. Casting it reloads the weapon.
- **Basic attack**: the held strike (`ConjuredWeaponDef.heldAbilityId`): Charge Sword, Charge Mace, Throw Shield. Only basic attacks drop weapon tokens.
- **Secondary attack**: the release (`ConjuredWeaponDef.releaseAbilityId`): Throw Sword, Whirl, and Burst (Release Charge, the shield's explosion). It spends one of the basic attack's uses and shows the same pips (`abilities/sharedUses.ts`), drops no token, and spending the last use puts the weapon away.

Recharge Sword and Recharge Mace start reloaded (`startsReloaded`); Create Shield starts out of ammo. Each weapon is independent: reloading one leaves the others alone.

## Charge and Heat

Charge (`resources/Charge.ts`) is the pool the Armory spends. Heat (`resources/Heat.ts`) is its companion, and both are attached by the Armory Core item (`resourcesToAdd: ['charge', 'heat']`).

- **Inverted.** Heat sets `inverted: true` on `Resource`: a cost of N Heat raises it by N (`spend`), and recovering N Heat lowers it by N (`add`, so refunds and grants lower it too). It can be paid while it has room under Charge's max.
- **Takes Charge slots.** Heat sets `reservesSlotsOf: 'charge'`. `linkReservedSlots` (run by `Unit.attachResource`) links the pair, so each point of Heat lowers `charge.capacity` by 1, and Charge above its new capacity is lost when Heat rises. Heat has no row of its own: `useUnitVitals` (`ui/components/resources/unitVitals.ts`) skips it, and Charge's `reservedSlots` getter makes `PipResourceBar` draw Heat as red-rimmed orange flame pips (`pipShape: 'flame'`) from the right end of Charge's bar. Charge's tooltip shows the Heat count and its dissipation.
- **Payment order.** When an ability costs both, `spendAbilityCost` pays inverted costs last and `refundAbilityCost` refunds them first, so Heat takes the slot the Charge left and a refund returns both.
- **Round start.** `HEAT_DISSIPATION_PER_ROUND` (1) dissipates every round from round 2 (like Charge, Heat skips round 1). `roundStartOrder: -1` runs it before Charge recovers (`unitRoundStart` sorts by it), so the freed slot can take Charge's recovery.
- **Costs.** Recharge Sword, Recharge Mace and Create Shield cost `ARMORY_CREATE_RESOURCE_COSTS`: `ARMORY_CREATE_HEAT_COST` (1) Heat and no Charge. On a full bar, Charge drops to its lowered max at once. The echo abilities cost Charge only. Create Shield's block grant (`SHIELD_BLOCK_CHARGE_GRANT`) is capped by the lowered max too.
- **Preview.** Storybook `resources?resource=charge&reserved=2` shows Charge with two Heat.

Recharge Sword and Recharge Mace keep their internal `Create` names (folders `1001_CreateSword/`, `1005_CreateMace/`, `CREATE_SWORD_ABILITY_ID`, "Create card" in the terms above); only the player-facing names changed.

## Flavour

The Armory Core player holds out a hand and a specific tool forms in it out of light and will: nothing is dug up or hammered together. Research node flavour text, and card flavour text, should say it directly, an action and then the item: "You raise your hand, and bucklers of light spin up before you." A weapon that is let go fades from the hand. Avoid earth and stone imagery; that is the Earth Core's. The one exception is reforging: the player's own cast-off weapons may be reforged into something new (the turret, the Repair Post), and those lines may lean mystical. Flavour may use "You". Rules lines are imperative and do not. A sword nudge is not `{Knockback}`; the mace is. Copy rules are in `.claude/skills/narrative/writing-style-abilities/STYLE.md`.

How swords and maces should differ — speed, hit band, lunge, bleed, knockback, stun — is in `../../../../researchTrees/trees/Weapons.md`. Read that before adding or retuning a conjured weapon. The shield's basic attack is Throw Shield, with one use, and Burst (Release Charge) is its secondary attack. A weapon whose basic attack should leave nothing at the caster when it runs out sets `leaveTokenWhenHeldUsesEnd: false` (Throw Shield's projectile is the token). While a weapon is reloaded, its Create card's slot is the basic attack, and the secondary attack never takes a slot of its own. Reloading selects that card's first mode. Equipped weapon abilities stay on the bar. A weapon whose every basic attack should leave a token (sword, mace) sets `dropTokenEachHeldUse` and calls `landHeldWeaponStrike` on the impact frame. Charge Sword follows Swing Sword, and Charge Mace follows Swing Mace: the same damage, hitbox, timings, lunge, windup movement, Bleed, nudge and Knockback, read from the Swing abilities' constants, plus the weapon token each hit drops. The "strike exactly like" test in `armoryCore.test.ts` pins this. Weapon research on the Swing abilities (such as Reinforced Steel) does not carry over.

## Visual style: cascading arcs

The Armory's motion style is a cascade of fading polygons: arc segments laid down one after another, each fading from Armory primary to secondary as the next appears, so the chain reads as a weapon sweeping through the air. Whirl plays it slowly as its strike (`CastBehaviours.ArcSweep`, one segment a tick). Charge Sword and Charge Mace play it very fast on the impact frame as four straight sections along their hitbox bar, left end to right end, kept inside the hitbox (`ARMORY_SWING_CASCADE` in `armoryConstants.ts`, spawned with `spawnBandCascade` and `bandAcrossSwing` from `game/effects/fadeCascade.ts`). The cascade is visual only; the hit is the ability's own. New Armory swings and sweeps should use these, not slash trails or punch effects.

## Token pull

Recharge Sword and Recharge Mace pull the caster's dropped weapons halfway through the cast (`ARMORY_RECHARGE_TOKEN_PULL`, `defineConjure` `tokenPull`): the 5 closest, each up to 50px. A walking caster pulls them toward a point 20px past its edge along its walk, with 20px of random error. A standing caster draws them into the band 10–30px past its edge (outside it they come in to 30px, inside it they go out to 10px, in it they stay), with no random error. Charge Sword and Charge Mace pull on their impact frame (`ARMORY_STRIKE_TOKEN_PULL` on the weapon def's `heldStrikePull`): of the 5 closest, the 2 farthest, toward the centre of the swing's hitbox with 30px of random error, before the swing drops its own token. The engine piece is `game/fieldObjects/pull.ts`.

## Combo

Weapon abilities from this tree inherit the Combo of the player's basic weapon attacks: tag each one `weaponCombo`, and Flurry (the Weapons tree's Combo research) gives it the same `{Combo N}` as Swing Sword or Swing Mace. Its window opens where its last Cooldown starts, so put that right after the first hit. Charge Sword, Charge Mace and Throw Shield carry the tag. The other modes (Throw Sword, Whirl, Burst) deliberately do not. The held strikes get research modifiers because `expandAbilityIdsForResearchModifiers` adds each conjure card's held and release abilities.

A discarded or thrown sword is a real field object on the frame it is created: the slash impact, or the moment a thrown sword hits or reaches max range. Its resting picture stays hidden until the flight effect finishes. Game time and wall time both count, so an order pause does not freeze the picture. That hide-until-arrival check is `ConcealedArrivalClock` in `game/fieldObjects/concealedArrival.ts`. `FieldObjectManager` creates the object and its flight together.

## How it is built

The Armory is content on top of generic engine pieces; the engine never imports this folder (`game/contentLayering.test.ts`).

- **Registration.** `registerArmoryContent()` in `register.ts` registers the three `ConjuredWeaponDef`s (with their `art`) and the turret and Repair Post `DeployableDef`s. Ability files do not import it for side effects. Tests that skip `abilities/AbilityRegistry.ts` call it in a `beforeAll`.
- **Archetypes.** Recharge Sword and Recharge Mace are `defineConjure` configs; Throw Sword and Throw Shield are `defineThrownWeapon` configs. Create Shield is a `defineDirectionalShield` with the conjure hooks, and Release Charge is a `defineConeStrike`. All live in `abilities/archetypes/`.
- **Engine definitions.** Weapons: `game/conjuredWeapons/AGENTS.md`. Deployables, tokens and landing: `game/fieldObjects/AGENTS.md`. The conjure orbit is the Armory's spell circle style (`armory`, `game/spellCircles/`), so it fades out if a Create cast is cut. Orbit, discard arc and whirl effects take their shape and colour from effect data (`game/effect_defs/weaponEffects.ts`), so the Armory passes its numbers in.
- **Colours** come from the `armory` theme, by role (below). Archetype colours default from the theme when a config leaves them out.

## Colour

Quench, the `armory` theme. The values and the role rules (primary, secondary, shade, font) live in `../../themes/` — read `themes/AGENTS.md` before choosing a colour. The `ARMORY_*_COLOR` exports in `armoryConstants.ts` read from that theme.

- **Primary** (blue-steel): tree chip, turret footprint, core disc, and the body of a conjured weapon.
- **Secondary** (bone): Charge, the slash trail, borders, the bright centre of the weapon, the turret barrel, and loaded shot pips.
- **Shade**: the grip and empty pips.
- Armory SVGs use only theme colours plus black and white; `themes/svgPalette.test.ts` enforces it.
- Conjured-weapon fills are fully opaque, with a thin black outline, so a token reads on the ground. The resting token is drawn at full sprite alpha.
- `chargeSword.svg` is the upright picture: Recharge Sword, Charge Sword, the conjure orbit, the throw's flight, and the dropped token. `chargeSwordThrow.svg` is that sword tipped, with a short trail, and only the Throw Sword card uses it.
- `chargeMace.svg` is the upright picture: Recharge Mace, Charge Mace, the conjure orbit, and the dropped token. Whirl's card picture lives in `1007_Whirl/`. It uses this same palette.
- `shield.svg` is the upright buckler (rim, rivets, boss): Create Shield, the conjure orbit, the throw's flight, and the dropped token. `shieldThrow.svg` is that buckler tipped, with a short trail, for the Throw Shield card only. Release Charge's card picture lives in `1009_ReleaseCharge/`.
- The block arc is primary with a secondary edge. Release Charge's preview cone is the same, and its flash is secondary. The thrown buckler's trail is secondary.

| Path | Owns |
|---|---|
| `1001_CreateSword/` | Spend Heat and reload: this card becomes Charge Sword (toggle: Throw Sword). Starts reloaded. Four blades orbit the caster, who can keep walking at a reduced speed |
| `1002_ImprovisedSword/` | Charge Sword, the sword's basic attack. Three uses, shared with Throw Sword. Every slash drops a sword token (`dropTokenEachHeldUse`); the last one discards the sword |
| `chargeSword.svg` | Ghostly blade for Recharge Sword, Charge Sword, the throw's flight, and the dropped token |
| `chargeSwordThrow.svg` | Same blade, tipped and trailed, for the Throw Sword card only |
| `1003_ThrowSword/` | The throw, the sword's secondary attack (`dropsToken: false`). Spends a Charge Sword use and leaves no token |
| `1004_DeployTurret/` | The folded turret that becomes a placed deployable when it lands. Its own research node. Costs 4 dropped weapons in reach, not Charge |
| `1011_RepairPost/` | Repair Post: a `healPulse` deployable that heals allies each quarter round, paid for with 4 dropped weapons in reach; `repairPost.svg` is its card |
| `1005_CreateMace/` | Spend Heat and reload: this card becomes Charge Mace (toggle: Whirl). Starts reloaded. The orbit uses the mace picture |
| `1006_ChargeMace/` | Charge Mace, the mace's basic attack. Same strike as Swing Mace. Three uses, shared with Whirl. Every swing drops a mace token; the last one discards the mace |
| `1007_Whirl/` | The full-circle spin, the mace's secondary attack (no token), and the swung-mace card picture |
| `chargeMace.svg` | Ghostly mace for Recharge Mace, Charge Mace, the orbit, and the dropped token |
| `1008_CreateShield/` | A standard directional shield (`defineDirectionalShield`) that spends Heat and blocks for `CREATE_SHIELD_CAST_DURATION`. Starts out of ammo. A charge that hits the block spends its cooldown, as with every shield (`endUnitCastOnBlock`). The spinning bucklers last `CREATE_SHIELD_CONJURE_DURATION`, and this card becomes Throw Shield (toggle: Burst) then, on Throw. At `CREATE_SHIELD_INTERRUPT_AT` any ability ends the rest of the block, and a pass keeps it up. The first block gains Charge |
| `1009_ReleaseCharge/` | Burst, the shield's secondary attack (internally "the explosion"). Cone of Light's numbers through `defineConeStrike`, costs Charge, and leaves no token |
| `1010_ThrowShield/` | The shield's basic attack, the slot ability after Create Shield. Strikes, bounces to the nearest enemy in `THROW_SHIELD_BOUNCE_RANGE` (`Projectile.bounceRange`), and becomes a token where it stops. Toggles to Burst. Thick tapered trail |
| `shield.svg` | Buckler for Create Shield, the orbit, the throw's flight, and the dropped token |
| `shieldThrow.svg` | Same buckler, tipped and trailed, for the Throw Shield card only |
| `register.ts` | `registerArmoryContent()`: the three conjured weapons (which abilities each swaps in, their art, and which start reloaded) and the turret and Repair Post `DeployableDef`s. Called from `abilities/AbilityRegistry.ts` and `card_defs/index.ts`; idempotent |
| `armoryConstants.ts` | Ids, token kinds, the Create abilities' Heat cost, the echo abilities' Charge cost, held-use counts, the shared conjure orbit, and the palette. One ability's tuning lives in its folder (`NNNNConstants.ts`); Charge pool numbers live in `resources/Charge.ts` and Heat's in `resources/Heat.ts` (max 4, start 3, recover 1 per round; Spare Charge adds 1 to max and start, not to recovery) |
| `armoryCore.test.ts` | Behaviour tests for every Armory ability |
