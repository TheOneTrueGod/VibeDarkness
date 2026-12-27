# Character Defs

Playable character data, portraits, the item registry, and the loadout resolver that decides which abilities a character brings to a battle.

| Path | Owns |
|------|------|
| `items/` | Item registry (hands, weapons, cores), icons, and the campaign-unlock helper. Items are auto-discovered: add `items/<folder>/NNN_name.ts` exporting an `ItemDef` and `items/assets/<icon>`; `items/index.ts` needs no edit (`itemRegistry.test.ts` checks every item has an icon and a unique id). |
| `portraits/`, `portraits.ts` | Portrait art and registry. |
| `CampaignCharacter.ts`, `campaignCharacterTypes.ts` | Serializable campaign character shape and its class. |
| `characterLoadout.ts` | `resolveCharacterLoadout` and the per-player active-research helpers. |

## Equipment and research

Equipment grants abilities; research only modifies them (adds or replaces cards, modifiers, passives). Research never grants equipment, except core swaps. Weapon research trees are bound to their weapon item(s) and are ignored while none is equipped.

### Always-granted equipment abilities

Weapon and utility item cards (`CharacterLoadout.equipmentAbilityIds`, after research replacements) are always brought to battle. In prep they show locked: the player can reorder but not remove them, and they don't use up the `PREP_ABILITY_SLOT_COUNT` (5) configurable slots. Core cards and research cards are ordinary picks. `spawnPlayerCharacterUnit` enforces this at battle start, whatever the stored picks say.

The Torch (`005`, utility) is default equipment for new characters. Dark Awakening alone disables it (`darkAwakeningEquipment`).

### Item tiers and upgrade paths

`ItemDef` has `tier`, `upgradesFrom` (the item it upgrades) and `campaignIds` (which campaign's tier unlocks may sweep it in), plus `roundStartRecoveryCharges` (an item passive, e.g. +1 Light Charge each round; no item uses it today; copied onto the unit in `BaseMissionDef`, applied by `GameEngine`). `ItemDef.carriedLight` (`{ lightAmount, radius, lightType? }`) is an item passive too: a follow-light spawned once per equipped item at mission start by `spawnCarriedLightsFromEquipment` (`game/lightSources/carriedLight.ts`, called from `BaseMissionDef` and the tiny harness's `placePlayerFromLoadout`); it is ownerless (Devour Light cannot eat it) and goes out when the wearer dies. No item uses it today (the Light Core gave off brightness 2 until it was removed). `ItemDef.passiveBonus` is an item passive in the research `passiveBonus` bag shape (e.g. Earth Core's +1 max movement and +1 movement per round); `computeItemPassiveBonuses` (`items/itemPassiveBonuses.ts`) aggregates equipped items and `BaseMissionDef` merges it with research passives at mission start. World of Darkness weapons: tier 1 Rocks `001` / Stick `002` / Shield `003`; tier 2 Charged Rocks `011` and Knives `012` (from Rocks), Sword `013` and Mace `014` (from Stick), Crystal Shield `015` (from Shield); tier 3 Charged Shield `016` (from `015`). `items/itemUpgrades.ts` has the pure helpers `getItemUpgradesFor` and `getItemsForTier`.

Weapon upgrades are **items** delivered by mission rewards: `completionRewards.unlockItemTiers` unlocks every item of a slot and tier for the mission's campaign, and the `{ kind: 'equipmentUpgrade' }` research reward slot offers one `equip_item` row per upgrade of the currently equipped item (the equip replaces the old item).

`resolveCharacterLoadout` in `characterLoadout.ts` is the **only** place that turns equipment and research into abilities. Battle setup (`storylines/BaseMissionDef.ts`), Quest Prep (`storylines/questPrepLoadout.ts`), the Character Editor and the AbilityTest harness all call it; do not rebuild ability lists elsewhere. Details: the **research-trees** and **campaign-characters** skills.
