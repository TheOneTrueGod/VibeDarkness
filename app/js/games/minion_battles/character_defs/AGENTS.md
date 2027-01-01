# Character Defs

Playable character data, portraits, the item registry, and the loadout resolver that decides which abilities a character brings to a battle.

| Path | Owns |
|------|------|
| `items/` | Item registry (hands, weapons, cores), icons, and the campaign-unlock helper. Items are auto-discovered: add `items/<folder>/NNN_name.ts` exporting an `ItemDef` and `items/assets/<icon>`; `items/index.ts` needs no edit (`itemRegistry.test.ts` checks every item has an icon and a unique id). |
| `portraits/`, `portraits.ts` | Portrait art and registry. Drawing a new one: `portraits/SKILL.md`. |
| `CampaignCharacter.ts`, `campaignCharacterTypes.ts` | Serializable campaign character shape and its class. |
| `characterLoadout.ts` | `resolveCharacterLoadout` and the per-player active-research helpers. |

## Equipment and research

Equipment grants abilities; research only modifies them (adds or replaces cards, modifiers, passives). Research never grants equipment, except core swaps. Weapon research trees are bound to their weapon item(s) and are ignored while none is equipped.

### Always-granted weapon and item abilities

The rule for every weapon: all of its abilities sit in the bar's left section, are always brought, and take none of the `PREP_ABILITY_SLOT_COUNT` (5) picks. Utility items follow the same rule in the right section. Core cards and research cards are the picks, in the middle.

- `ItemDef.cardsToAdd` is the weapon's own abilities (one or several: the Charged Shield has two).
- `ItemDef.secondaryCardsToAdd` is what it grants beside them, which other weapons may grant too. Every weapon today has Punch (`0120`). The hero gets it once, after all the weapons' own cards; Training still replaces it. It never stands for the item: its `AbilitySource` has no `itemId`, so it keeps its own art and the item keeps its art.
- A new weapon lists both. Do not put a weapon's ability on a core.
- A hero with no weapon still has Punch (`UNARMED_ABILITY_IDS`): in Dark Awakening the Prepare screen comes before the weapon choice.
- An ability tagged `weaponSkill` that a core or research grants (the Light Core's Swing Mace, the Weapons Core's Laser Sword) follows the weapon rule too.

`CharacterLoadout.equipmentAbilityIds` holds them all, after research replacements. In prep the player can reorder but not remove them. `withGrantedAbilities` adds the ones a saved loadout lacks, and `spawnPlayerCharacterUnit` does so again at battle start, whatever the stored picks say.

The Torch (`005`, utility) is default equipment for new characters. Dark Awakening alone disables it (`darkAwakeningEquipment`).

### Item tiers and upgrade paths

`ItemDef` has `tier`, `upgradesFrom` (the item it upgrades) and `campaignIds` (which campaign's tier unlocks may sweep it in), plus `roundStartRecoveryCharges` (an item passive, e.g. +1 Light Charge each round; no item uses it today; copied onto the unit in `BaseMissionDef`, applied by `GameEngine`). `ItemDef.carriedLight` (`{ lightAmount, radius, lightType? }`) is an item passive too: a follow-light spawned once per equipped item at mission start by `spawnCarriedLightsFromEquipment` (`game/lightSources/carriedLight.ts`, called from `BaseMissionDef` and the tiny harness's `placePlayerFromLoadout`); it is ownerless (Devour Light cannot eat it) and goes out when the wearer dies. No item uses it today (the Light Core gave off brightness 2 until it was removed). `ItemDef.passiveBonus` is an item passive in the research `passiveBonus` bag shape (e.g. Earth Core's +1 max movement and +1 movement per round); `computeItemPassiveBonuses` (`items/itemPassiveBonuses.ts`) aggregates equipped items and `BaseMissionDef` merges it with research passives at mission start. World of Darkness weapons: tier 1 Rocks `001` / Stick `002` / Shield `003`; tier 2 Charged Rocks `011` and Knives `012` (from Rocks), Sword `013` and Mace `014` (from Stick), Crystal Shield `015` (from Shield); tier 3 Charged Shield `016` (from `015`). `items/itemUpgrades.ts` has the pure helpers `getItemUpgradesFor` and `getItemsForTier`.

Weapon upgrades are **items** delivered by mission rewards: `completionRewards.unlockItemTiers` unlocks every item of a slot and tier for the mission's campaign, and the `{ kind: 'equipmentUpgrade' }` research reward slot offers one `equip_item` row per upgrade of the currently equipped item (the equip replaces the old item).

`resolveCharacterLoadout` in `characterLoadout.ts` is the **only** place that turns equipment and research into abilities. Battle setup (`storylines/BaseMissionDef.ts`), Quest Prep (`storylines/questPrepLoadout.ts`), the Character Editor and the AbilityTest harness all call it; do not rebuild ability lists elsewhere. Details: the **research-trees** and **campaign-characters** skills.
