---
name: research-trees
description: Research tree definitions, node structure, evaluator logic, and the Upgrades tab UI in the Character Editor. Use when adding or modifying research trees, nodes, costs/requirements/effects, or the Upgrades tab rendering in Minion Battles.
---

# Research Trees & Upgrades UI

## Concept

The **Upgrades** tab in the Character Editor displays research trees. Each tree is a set of nodes; each node has prerequisites, exclusions, requirements, a cost, and effects that modify a character's abilities or equipment.

Research trees are a **meta-game** system — they belong to campaign characters, not to battles. **Design principle: apply research effects before battle starts, not during.** Round-start passives that used to be read from research in `GameEngine` are now **item passives** (Charged Rocks' old Light Charge is gone; no item uses one today): `ItemDef.roundStartRecoveryCharges`, copied onto the unit by `BaseMissionDef.collectRoundStartRecoveryCharges` before battle and applied by `GameEngine.applyItemRoundStartRecoveryCharges` each round start. The engine no longer looks up research for this.

## Equipment vs research (binding model)

- **Equipment grants abilities; research only modifies them** (`addCard` / `replaceCard` / `removeCard`, modifiers, passives, pets). **Research never grants equipment**, except core swaps: `replaceEquippedItem` is core-only (e.g. BasicCore to an X core). `equipItem`, `addExtraCardsFromItem` and `overrideCurrentEquipment` no longer exist. **Weapon upgrades are items, not research**: the old swap nodes (`charged_rocks`, `throwing_knives`, `craft_sword`, `pipe_bat`, `crystal_embedded_shield`, `throwing_crystal_shield`) are retired. Charged Rocks, Knives, Sword, Mace, Crystal Shield and Charged Shield are items `011`-`016`, equipped through mission rewards (see below) and migrated from old saves by `M0003EquipmentUpgradeRewards`.
- Equipment is unlocked at campaign level and changed outside research; see the **campaign-characters** skill.
- **Earth Core gives no bonus Throw Rock.** Rock throws come only from equipping Rocks; Earth's `replaceCard` still upgrades that throw when no weapon item claims it.

### The Weapons tree, virtual roots, active research

- **One `weapons` tree** (`trees/weapons.ts`; ids and node constants in `trees/weaponTreeIds.ts`) holds every weapon. Each weapon item's basic ability is a **virtual root**: `ResearchNodeDef.virtualRootFor: itemId` (Throw Rock `001`, Swing Stick `002`, Raise Shield `003`, Throw Charged Rock `011`, Throw Knife `012`, Swing Sword `013`, Swing Mace `014`, Crystal Embedded Shield `015`, Charged Shield `016`). Read the ids with `getVirtualRootItemIds(node)`; `hasVirtualRootNodes(tree)` identifies weapon trees. The old per-item and family trees (`crystal_rocks`, `knives_item`, `thrown_weapons`, ...) were merged into it by save v4 (`M0004WeaponsResearchTree`).
- A virtual root is free (no cost, effects, prereqs or exclusivity), counts as researched while one of its items is equipped, and is never persisted. Virtual roots are never offered as rewards.
- **Upgrades hang off roots**: `prereqNodeIds: [root]` for one weapon (More Power, Piercing Knives, Training Regime, Strengthening Light), or a same-tree `anyResearched` over several roots for a shared upgrade (More Rock: Charged Rocks or Knives; Iron Wrists: Sword or Mace; base Rocks / Stick deliberately excluded). Add a new weapon as a `weaponRoot(...)` plus its upgrades; no new tree.
- **Node activity** (`getInactiveResearchNodeIds(tree, equipment)` in `activeResearch.ts`): a root is inactive when none of its items is equipped; any node is inactive when a prereq is inactive or every option of a same-tree `anyResearched` is. Nodes that do not depend on a root (all non-weapon trees) are always active.
- **`'equipment'` tag**: the Weapons tree carries `['weapon', 'equipment']`. `sortResearchTreesByPlayerAbilities` puts equipment-tagged trees **after** all other trees in the Upgrades sidebar (stable within each group, ability-match first). `isPlayerVisibleResearchTree(tree, research, abilities, equipment)` hides a tree with virtual roots while nothing but roots is active (e.g. only base Rocks equipped); admins still see it dimmed.
- Cross-tree requirements on equipment use `characterHasEquippedItem` (e.g. Charging Punch needs Charged Rocks `011`, Imbued Mace needs Mace `014`).
- Switching weapons does not delete research: the stored research is never rewritten, inactive nodes are just ignored and apply again if their weapon is re-equipped.
- **Active research** = stored research minus inactive nodes plus active virtual roots (`researchTrees/activeResearch.ts`; per-player batch helpers in `character_defs/characterLoadout.ts`). The filter is idempotent. Every consumer reads active research: battle setup (`BattleSession.loadBattle` then `BaseMissionDef.initializeGameState`, and the engine's `ResearchManager`), Quest Prep / Prepare Carefully, Upgrades eligibility in `CharacterEditor.tsx`, and random research rewards. Purchase and reset still write **stored** research.

### One loadout resolver

`resolveCharacterLoadout(equipment, researchTrees)` in `character_defs/characterLoadout.ts` is the only place that turns equipment and research into abilities. Phases: active research, core swaps, item cards (`cardsToAdd`, and the weapons' `secondaryCardsToAdd`), then card effects from **weapon trees (with virtual roots) first**, then **all other trees**; each phase applies `addCard`, `removeCard`, then chained `replaceCard` (`applyCardReplacements` follows `from` to `to` chains to a fixed point). Replacement maps are per phase, so a core tree cannot overwrite a weapon tree's swap. The loadout also returns `replacedCardIds` (cards a `replaceCard` replaced while they were in the pool). At spawn `applyLockedAbilityModes` (`BaseMissionDef`, shared with the tiny-battle harness) locks each `abilityModes.ownedCardModes` mode whose card is in neither `abilityIds` nor `replacedCardIds`; saved prep picks go through `mapPrepPicksThroughReplacements` (old 0306 pick becomes 1501, duplicates dropped). The Blood Mage Water nodes use `replaceCard` (0306 to 1501, 0304 to 1502, 0302 to 1503).

## Definitions

All tree and node definitions live in `app/js/researchTrees/`:

- `types.ts` — `ResearchTreeDef`, `ResearchNodeDef`, `Requirement`, `ResearchEffect`
- `researchTreeChrome.ts` — shared tree colours and icons (`assets/tree-*.png`)
- `activeResearch.ts` — node activity and the active-research view (see above)
- `researchTreeLayout.ts` — tree-view node placement (`graph` uses `position`; `rows` gives each virtual root a row)
- `list.ts` — registry of all trees
- `evaluator.ts` — `canResearchNode`, `applyResearchEffects`, `prereqClosure`, `meetsRequirement`, `computeEffectiveResourcesForTree`, `getAvailableResearchNodes`
- `descriptiveValue.ts` — `DescriptiveValue` magnitude labels (Tiny/Small/Medium/Large/Huge)
- `trees/` — one file per tree; each exports its tree ID constants and a `ResearchTreeDef`
- `researchCostPolicy.ts` — core-tree total/floor targets (Light has its own curve)
- `weaponResearchCosts.ts` — standard vs premium metal for Weapons tree upgrades

Each tree has `colour` and `icon`. Cards and the Upgrades sidebar use those fields — do not keep a separate research-type enum.

### Campaign costs
Weapon roots are free virtual roots. Weapons tree upgrades are metal-only (standard vs premium in `weaponResearchCosts.ts`). Core trees except Light follow `researchCostPolicy.ts`: about 20 total at tier 10 and about 30 at tier 15, interpolated between, with variety; tier 10 ≥ 10 attunement and 5 vigor; tier 15 ≥ 15 attunement and 5 vigor. Remaining lean: Earth → metal, Command → vigor, Gravity → attunement, Blood Mage → attunement and vigor. **Do not retune Light.**

### Node relationships
- `prereqNodeIds` — nodes that must be researched before this one is available
- `exclusiveWithNodeIds` — nodes that conflict; only one of the group may be researched
- `draft` — when `true`, the node is WIP: hidden from Upgrades selection UI and excluded from `getAvailableResearchNodes` / filter-style mission reward discovery
- `disabled` — when `true`, hidden from non-admins (Upgrades graph/grid and discovery). Admins still see the node and can grant it.

### Persistence
Research is stored on `CampaignCharacter` as `researchTrees` (node ids), `researchNodeLevels`, and `researchSources` (per-level `Purchased` / `Admin` / `QuestReward`). Missing sources on legacy characters count as Purchased. Effective resources subtract **only Purchased** costs. Mission/quest grants persist `QuestReward`; plain clicks on Upgrades persist `Purchased` (admins included: costs and requirements apply); **Shift+click as admin** persists `Admin` and grants that node even when it would not be available to the player (skips cost, requirements, prereqs, exclusivity, and disabled-node checks; does not auto-grant prereqs). The Upgrades Resources row has **Reset Research** (strips Purchased) and an admin-only **Reset Admin Research** button.

### Ranks and tree levels (core trees)

A node's `tier` is its **rank** in trees tagged `core`:

| Rank | Contents |
|------|----------|
| 10 | The tree's core (mission reward only). Command Core's Loyal Companion also grants Heel and Sic 'Em. |
| 11 | First set of abilities (Storm: Thunderclap, Static Step; Earth: Digging Claws, Stone Tomb; Command: Mimic Thorn, Mimic Brambles; Light: Imbuement, Shield of Light; Gravity: Collapse, Lift, Locus; Blood: Claws, Burst, Pact; Armory: Mace, Shield, Repair Post) |
| 12 | Upgrades to those abilities, and the Earth upgrades chapter 3 campsites offer (Rock Wall, Impact Wall, Hurling Claws, Grinding Debris). Also Forked Lightning, Blood Splinters, Repulse, Radiant Reach, Blinding Flare, Lay Hands, Empower Pet |
| 13 | Remaining nodes (Earth's others, Light's Gather Light / Increased Radiance / Attuned, Ease Burdens) |
| 14 | Upgrades to rank-13 abilities |

Each character has a **tree level** per core tree (`CampaignCharacter.researchTreeLevels`, PHP `Character::researchTreeLevels`). Rank `N` needs tree level `N - 10`; `canResearchNode` returns `tree_level_too_low` otherwise (`researchTrees/treeLevels.ts`). A missing stored level counts as 2 when the tree's core is researched (legacy saves), else 0. Core Awakening's options carry `setTreeLevel: 2`, sent in the `STORY_CHOICE` message and applied by `LobbyManager::grantQuestResearchToCharacter` (chapter skip applies it client-side). Admins see and set the level beside **Reset research** in the tree view. Mission and quest rewards bypass the gate. Chapter 2 campsites use `minTier: 11, maxTier: 11` filter slots. Costs follow `researchCostPolicy.ts` by rank.

### Core Upgrades, stats and core-specific Training nodes
- **Core Upgrade** (`missionType: 'coreUpgrade'`, `CoreUpgradeMission` in `storylines/WorldOfDarkness/questMissions/coreUpgrade.ts`): a battle-less node like a campsite (its Mission Map look is the `coreUpgrade` row of `MISSION_MAP_NODE_THEMES`), with one choice phrase per pick (default 2), each offering random core-research slots (tag `core`, ranks 11–12; the first two set `preferHighestTier`, so they offer rank 12 while any is left) followed by random Training-tree slots at rank 11 (all counts and ranks on `CoreUpgradeConfig`). `preferHighestTier` works on any filter `ResearchRewardSlot`. Chapter 3's first node (`campsite_ch3`, id kept for saves) is one. `PostMissionStoryPhase` overlays grants picked earlier in the story (`overlayPendingResearchGrants`) so a later pick never re-offers an unechoed one.
- **Attack** (`PassiveStatKey.Attack`): each point adds `ATTACK_DAMAGE_MULT_PER_POINT` (10%) to damage dealt. Read damage multipliers only through `getOutgoingDamageMultiplier(passiveBonuses)` (all_damage mult + Attack). Mighty grants +2 Attack per level; Healthy +20 Max Health per level.
- **Stat pills**: `characterStats.ts` (`CHARACTER_STAT_DEFS`, kind `resource` | `stat`) + `components/StatPill.tsx`. In node descriptions, `statPillToken('health', '+20')` renders as a pill on `ResearchNodeCard`. A stat's optional `reminder` (e.g. Attack: `{stat:attack:+1} = {+10%} damage`) shows as a reminder card beside the node's hover tooltip, so the description itself stays just the pill.
- **`chromeTreeId`** on a node draws it in another tree's colour and icon (`getResearchNodeChromeTree`); the node still lives in its own tree. Core-specific Training nodes (Earth Attuned, Empower Pet, Bright Reserves, Spare Charge, Stored Static, Deep Well) use it.
- **Gravity rate passives** (`PassiveStatKey.GravityMinPerRound` / `GravityMaxPerRound`) add Gravity per round to the floor and closest-graze rates (`getGravityRatesPerRound` in `resources/Gravity.ts`); Deep Well uses them.
- **`increaseResourceMax`** effect raises a battle resource's max at mission start (before `grantMissionStartResource`); `applyResearchResourceEffects` in `BaseMissionDef` is the one entry point (battle and tiny harness).
- Empower Pet moved from `command_core` to `training` (character save v7 / campaign v6, `M0007TrainingResearchMoves`). Earth Attuned moved from `earth` to `training` as a one-level node and Earthen Stride was deleted (character save v8 / campaign v7, `M0008EarthAttunedToTraining`).

## Querying available nodes

`getAvailableResearchNodes(researchedTrees, { treeId?, tier? })` in `evaluator.ts` returns nodes the character hasn't researched yet and can structurally unlock:
- all `prereqNodeIds` are satisfied
- no `exclusiveWithNodeIds` entry has been researched
- `anyResearched` / `notResearched` requirements pass

External requirements (accountKnowledge, equipment, costs) are intentionally ignored — the function needs no account or character context. Pass `treeId` to scope to one tree, `tier` to scope to one display tier. Both are optional.

## Mission reward slots (`researchRewardSlots`)

Post-mission choice phrases can set `researchRewardSlots` on a `ChoicePhrase` instead of hard-coding `options`. The resolver (`storylines/researchRewardSlots.ts`) turns each slot into one `StoryChoiceOptionRow`.

Two slot forms (defined in `storyTypes.ts` as `ResearchRewardSlot`):
- **Specific** (`treeId` + `nodeId`): always resolves to that exact node. Prereqs and exclusivity are intentionally bypassed — this is a deliberate designer grant.
- **Filter** (no `nodeId`): picks the first unresearched node matching optional `treeId` and `minTier`/`maxTier`. By default also enforces `prereqNodeIds` and `exclusiveWithNodeIds` so players only see nodes they could structurally unlock. Set `respectRequirements: false` on the slot to revert to bypass behaviour.

Both forms check `node.requirements` (e.g. `characterHasEquippedItem`, `anyResearched`). Neither checks cost — mission rewards bypass cost gating.

**Random (filter) slots depend on what is equipped:** the resolver computes active research first and skips inactive nodes (weapon not equipped) even if they hold stored research; virtual roots satisfy prerequisites and are never offered. Specific slots are unchanged. `grant_research_conditional` / `skipIfResearched` in the story phases also read active research.

**Adding a requirement to a node**: if a node should only appear as a randomized reward when certain conditions are met (e.g. a tier-2 upgrade that prereqs a core node), add an `anyResearched` entry to `node.requirements` mirroring the structural `prereqNodeIds`. Example:
```ts
requirements: [{ type: 'anyResearched', treeId: MY_TREE_ID, nodeIds: [MY_NODE_CORE] }],
```

## Pre-battle application

Research effects are applied to player units in `storylines/BaseMissionDef.ts`, from **active** research (derived at the top of `initializeGameState`; abilities via `resolveCharacterLoadout`):
- Stat bonuses (health, damage, stamina recovery) via research callback helpers
- Ability runtime modifiers via `applyXxxResearchToAbilityRuntime(unit, getResearchNodes)`

- Battle resources: items bring resources (`resourcesToAdd`); items can also bring a resource with their own `max` and `startingAmount` (`ItemDef.resourceGrants`, e.g. the Blood Mage core's Water 6/10), all through `attachResourcesFromEquipment`. Then `grantMissionStartResource` adds to resources the unit has; a grant alone never attaches a resource. The tiny-battle harness (`placePlayerFromLoadout`) mirrors both.

When adding new research effects that affect battle, wire them here — not via in-battle lookups.

`AbilityModifier` fields live in `researchTrees/types.ts`. Flat cost changes use `resourceCostFlat` (added to the ability's primary resource cost at spend/display time via `getAbilityResourceCosts(ability, unit)`).

## Upgrades Tab UI

Components (all under `app/js/games/minion_battles/ui/components/`):

| Component | Role |
|-----------|------|
| `CharacterEditor.tsx` | Hosts the Upgrades tab; passes character + campaign state down |
| `ResearchTreePanel.tsx` | Outer container for the tab content |
| `ResearchTreeList` | Sidebar selector listing eligible trees with node-count badges |
| `ResearchTreeContent` | Admin tree view: nodes placed by `researchTreeLayout.ts` with edges. `layout: 'rows'` (Weapons) gives every weapon root its own row, upgrades stretching right; a shared upgrade sits in the first of its weapons' rows, after that row's own upgrades. Inactive nodes are drawn faded. |
| `ResearchedNodesGrid` | Shared Upgrades right-panel grid: eligible, possessed, and (admins) remaining unowned; sorted by node tier |
| `researchNodeGrid.ts` | Sort-by-tier helpers, missing-prereq line text, eligible / possessed / unowned collections |
| `ResearchNodeCard.tsx` | **ResearchNodeCard** — tree icon + title, 3-line description, medium cost pills, optional requirements strip. Admin comfortable cards add an in-flow id/source/tier footer (taller than player cards). Border colour comes from the owning tree. |

### Node states
`researched` · `enabled` · `blocked` · `default`

### Upgrades grid cards
Comfortable **ResearchNodeCard**s share one height: title, a reserved 3-line description, medium ResourcePill costs, then a fixed-height requirements wrapper (dark 2-line strip while any listed clause is unsatisfied; empty wrapper of the same height when hidden). Eligible cards omit that slot. Admin cards add an in-flow id/source/tier footer and are slightly taller. The strip lists unsatisfied research clauses (`prereqNodeIds` + `anyResearched`) with CSS ellipsis; multi-node `anyResearched` is one `(A or B)` clause, green if any option is owned. Hover lists every clause (unmet red, met green). The grid starts with **Resources** (effective campaign pills), then **Eligible research** (prereqs + non-cost requirements met, cost ignored), then **Possessed research**, then (admins) **Unowned research** excluding eligible. All lists sort by `tier` (then `order`). Cards the player can afford (`canResearchNode`) use a pointer cursor and click to purchase. Admins Shift+click to grant a node even when it is not normally available; unaffordable or locked cards stay non-pointer but remain clickable for that grant.

### Eligibility gating
`eligibleResearchTrees` filters which trees are shown based on account knowledge, campaign resource minimums, equipped items, and character traits. Inactive weapon nodes (weapon not equipped) are dropped from the active research the Upgrades tab reads, so players never see or buy them; the Weapons tree itself is hidden while only roots are active (admins see it dimmed). Players then only see trees they have abilities in (or already researched). Admins always see every tree, with ability-matching trees sorted first; trees the player would not see are dimmed. Tree **cores** (tier-10 nodes with no prereqs) use `{ type: 'missionReward' }` so players cannot buy them — they only come from mission/quest rewards.

### Checking a card visually

Open the Storybook's Research Cards entry with the node in the URL: `/campaign/ideas/storybook/research-cards?node=<title, id or text>&pin=1` shows just the matching cards, each with its hover tooltip (flavour, before/after, stat reminder cards) pinned open beside it; add `&level=2` for a leveled node. No login needed. Do not build a preview page. See "Checking UI visually" in `CLAUDE.md`.

### Text formatting
Node `description` and `flavorText` copy follows **Research nodes [Canon]** in `.claude/skills/narrative/writing-style-abilities/STYLE.md`: the description is a one-sentence, high-level summary, the flavour text tells the tree's fantasy.

Use `{highlighted}` token syntax in node description strings to render magnitude words in yellow. Use `DescriptiveValue` enum values (`DescriptiveValue.Tiny`, etc.) from `researchTrees/descriptiveValue.ts` for consistent magnitude labels.
