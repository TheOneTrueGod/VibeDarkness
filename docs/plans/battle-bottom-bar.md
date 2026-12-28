# The battle's bottom bar: One Dock

**Completed 2026-12-27.** The bottom band is gone from turn based and real time battles. `BattleDock` floats over the battlefield instead, terrain details are a tab beside the combat log, and Punch is a weapon skill (`weaponSkill` tag). Not built, by design: the second utility slot and consumables. The two real time questions were answered afterwards: each section has its own keys (`REALTIME_CARD_KEY_LABELS`, matched by `handBySection`), and real time keeps only the log.

After step 12 the orchestrator also fixed: the options card being cut off beside a narrow battlefield, the canvas not following small height changes (`RESIZE_HEIGHT_JUMP_PX`), and mode names cut short under small weapons.

Replace the battle's 238 px bottom band with one panel that floats over the battlefield: the hero and weapons on the left, powers in the middle under the turn indicator and the resource row, items on the right. Terrain details move to a tab beside the combat log.

**Design source:** browser plan `docs/ideas/plans/0019_2026-12-27_battle-bottom-bar.md` (approved by the user), drawn in the mock-ups under `app/js/components/minionBattlesHomePage/Ideas/bottomBar/islands/`. See it at `/campaign/ideas/storybook/island-bar` (no login). The mock-up is the reference for every size, colour and shape: port it, do not redesign it.

Paths are relative to `app/js/games/minion_battles/` unless they start with `app/`, `docs/` or `.claude/`. `MOCK/` means `app/js/components/minionBattlesHomePage/Ideas/bottomBar/islands/` and `STORIES/` means `app/js/components/minionBattlesHomePage/Ideas/storybook/entries/`.

## What gets built

```
            [teammate chips, notices, reaction banner float here]
+--------------+------------------------------------------+--------+
| hero | wea-  |  round      YOUR TURN        pass  gear   |        |
| tile | pons  |  [resource half ] [resource half        ] | items  |
|      |       |  < hex > < hex > < hex > < hex > < hex >  |        |
+--------------+------------------------------------------+--------+
```

- **Panel:** 660 x 168 px, 8 px above the bottom edge of the battlefield. Every section has 12 px of clear space on its left and right, and a 1 px divider between sections.
- **Left:** 160 px inside: hero tile 96 px, gap 10 px, weapons in the 54 px that are left. **Middle:** 362 px inside. **Right:** 64 px inside (96 px once consumables exist, which is not part of this plan).
- **Contents shrink, sections do not.** Weapons and items are fitted to their space. The middle grows only for more than five powers.
- Only the panel takes the pointer. The ground beside it stays clickable, and the camera keeps the hero above the panel.

**Not in this plan:** the second utility slot and consumables. The right section must simply cope with any number of utility abilities.

## Decisions already made

- **Real time keeps what it has today** until the user answers two open questions: its right column shows only the combat log (no Terrain tab), and each key keeps the card it has now (`REALTIME_CARD_KEY_LABELS[handIndex]`). Neither may change here. The new bar itself is the same in both modes.
- **Hand order and hand index do not change.** Weapons, powers and items are three views of one hand. `onSelectCard(handIndex)`, `selectedCardIndex` and `hotkeyLabels[handIndex]` keep meaning the place in the whole hand.
- **Mode strips** (cards with `abilityModes`) sit on the lower edge of a rune, and in place of the name under a weapon or item. The mock-up has no strip, so this is new.
- **A narrow window scales the whole panel down** instead of cutting it off. Touch devices keep "first tap describes, second tap uses".
- **Items draw the item's own art and name** when the item grants exactly one ability on the bar, and the ability's art when it grants several.
- **Old battle saves** have no ability sources. Their items appear as ordinary powers, and the frame uses its plain colours. No migration.

## Contracts

Step 1 creates these. Every other step codes against them.

```ts
// abilities/abilitySources.ts
export type AbilityBarSection = 'weapon' | 'power' | 'utility';
/** Which equipped item put an ability on the bar. */
export interface AbilitySource {
    abilityId: string;
    slot: 'weapon' | 'utility';
    /** Null when weapon research, not an item card, added the ability. */
    itemId: string | null;
}
type SourcedUnit = Pick<Unit, 'abilitySources' | 'abilityRuntime'>;
/** Follows swaps: a swap-network ability and a nested card's fallback count as the ability they stand in for. */
export function abilitySourceOf(unit: SourcedUnit, abilityId: string): AbilitySource | null;
export function abilityBarSectionOf(unit: SourcedUnit, abilityId: string): AbilityBarSection; // no source = 'power'

// game/units/Unit.ts (new fields, both default [])
abilitySources: AbilitySource[];
/** Item ids equipped at battle start, core included. */
equippedItemIds: string[];

// ui/components/battleDock/battleDockLayout.ts
export const DOCK_PAD_PX = 12;          // panel edge to content, and either side of a divider
export const DOCK_INNER_H_PX = 144;
export const DOCK_HEIGHT_PX = 168;      // inner + 2 * pad
export const DOCK_EDGE_PX = 8;          // panel to the bottom of the battlefield
export const DOCK_INSET_PX = 176;       // what the camera keeps clear
export const DOCK_HERO_SECTION_W_PX = 160;
export const DOCK_HERO_PX = 96;
export const DOCK_SECTION_GAP_PX = 10;
export const DOCK_ITEMS_W_PX = 64;
export const DOCK_GEAR_MAX_PX = 64;
export const DOCK_TURN_ROW_H_PX = 32;
export const DOCK_RESOURCE_ROW_H_PX = 24;
export const DOCK_RESOURCE_MARGIN_PX = 7;
export const RUNE_W_PX = 66;
export const RUNE_H_PX = 74;
export const RUNE_GAP_PX = 8;
export const DOCK_MIN_POWERS = 5;
export interface Box { w: number; h: number }
/** Width of the powers section: 362 for up to five powers, then one rune and gap more each. */
export function dockPowersWidth(powerCount: number): number;
/** Outer width of the panel. 660 for five powers with items. */
export function dockWidth(powerCount: number, hasItems: boolean): number;
/** 1, or less when the panel and DOCK_EDGE_PX on both sides do not fit `availableW`. Never below 0.4. */
export function dockScale(panelW: number, availableW: number): number;
export function fitBoxes(count: number, item: Box, space: Box, gap: number, maxScale?: number): { cols: number; scale: number }; // from MOCK/fitBoxes.tsx
```

Component props other steps rely on:

```ts
// ui/components/AbilitySlot.tsx (Step 5): new optional props, all other props unchanged
size?: 'card' | 'rune' | 'gear';        // default 'card' = exactly today's card
gear?: { diameterPx: number; iconUrl?: string; label?: string }; // for size 'gear'

// ui/components/battleDock/HeroTile.tsx (Step 6)
export function HeroTile(props: { unit: Unit; size: number; gameTime: number; roundNumber: number }): JSX.Element;

// ui/components/battleDock/ResourceRow.tsx (Step 7)
export function ResourceRow(props: { resources: readonly ResourceDisplay[]; width: number; rimColor: string }): JSX.Element;
// ui/components/resources/unitVitals.ts (Step 6)
export function useUnitVitals(unit: Unit | null): UnitVitals | null; // .resources = what ResourceRow draws

// TurnIndicator, RealtimeStatusPlaque, RealtimeStatusBar (Step 8)
variant?: 'plaque' | 'strip';           // default 'plaque' = exactly today

// themes/frameGlow.ts and ui/components/battleDock/coreFrame.ts (Step 9)
export interface FrameGlow { pool: string; fade: string; edge: string; rim: string; line: string; lineGlow: string; strength: number }
export function frameGlowOf(theme: ResolvedAbilityTheme): FrameGlow;
export function dimFrameGlow(glow: FrameGlow, strength: number): FrameGlow;
export function coreFrameGlow(equippedItemIds: readonly string[]): FrameGlow;
// ui/components/battleDock/LanternPanel.tsx (Step 9)
export function LanternPanel(props: { glow: FrameGlow; className?: string; style?: React.CSSProperties; children: React.ReactNode }): JSX.Element;

// ui/components/BattleCanvas.tsx (Step 3)
bottomInsetPx?: number;                 // default 0

// app/js/components/battleUILayout/BattleUISlotLayout.tsx (Step 4)
showBottomBand?: boolean;               // default true

// ui/components/battleRightTabs/BattleInfoTabs.tsx (Step 4)
export default function BattleInfoTabs(props: {
    getEngine: () => GameEngine | null;
    /** Omit in real time: no tabs, just the log as today. */
    terrain?: { selectedTile: { col: number; row: number } | null; inspectSeq: number };
}): JSX.Element;
export const BATTLE_INFO_TABS_MIN_HEIGHT_PX: number;

// ui/components/battleDock/BattleDock.tsx (Step 10)
export default function BattleDock(props: BattleDockProps): JSX.Element; // today's RowSlotAbilitiesProps plus `gameTime: number`
```

## Steps

### Step 1: Contracts
Depends on: none
Model: sonnet
Files: `abilities/abilitySources.ts` (new), `abilities/abilitySources.test.ts` (new), `ui/components/battleDock/battleDockLayout.ts` (new), `ui/components/battleDock/battleDockLayout.test.ts` (new), `game/units/Unit.ts`

- [x] Add `abilities/abilitySources.ts` as in **Contracts**.
  - `abilitySourceOf`: look the ability up directly; else follow `abilityRuntime[id].replacedAbilityId` (see `abilities/abilitySwap.ts`); else find a source whose ability has `keywords.nestedCard.fallbackAbilityId === abilityId` (see `syncNestedCardAbilityState` in `abilities/abilityUses.ts`). Import `Unit` as a type only.
- [x] Add `abilitySources` and `equippedItemIds` to `Unit`, beside `weaponAbilityIds`, with short comments. JSON is Step 2.
- [x] Add `battleDockLayout.ts` as in **Contracts**. Derive the sums from their parts (`DOCK_HEIGHT_PX`, `DOCK_INSET_PX`, `dockWidth`), do not type them twice. Port `fitBoxes` (the pure function, not the component).
- [x] Tests: section lookup for a direct source, a swapped ability, a nested fallback and no source; `dockWidth(5, true) === 660`; `dockWidth` without items drops the section, its divider and its padding; `dockScale` at, above and below the needed width; `fitBoxes` never overflows its space for 1 to 6 boxes.

Verify: `abilities/abilitySources.test.ts`, `ui/components/battleDock/battleDockLayout.test.ts`

**Done.** `dockScale` leaves the 8 px side edges unscaled, so the scale goes on the panel only. No card uses `keywords.nestedCard` today; its test registers its own ability.

### Step 2: Heroes know which item gave which ability
Depends on: Step 1
Model: sonnet
Files: `character_defs/characterLoadout.ts`, `character_defs/characterLoadout.sources.test.ts` (new), `storylines/playerCharacterSpawn.ts`, `game/units/unitToJSON.ts`, `game/units/unitFromJSON.ts`, `game/units/unitAbilitySources.json.test.ts` (new), `testing/harness/buildTinyBattleEngine.ts`

- [x] `resolveCharacterLoadout` also returns `abilitySources: AbilitySource[]`.
  - For each battle equipment item that fits a weapon or utility slot, take its `cardsToAdd` through the same remove and replace passes `equipmentAbilityIds` uses (`addCards: false`), keep what is on the bar, and record the item. An item that fits both slot types counts as a weapon. The first item wins when two grant the same ability.
  - Then add every `weaponAbilityIds` entry that has no source yet, as `slot: 'weapon'`, `itemId: null`.
  - Do not change any existing output.
- [x] `spawnPlayerCharacterUnit` sets `unit.abilitySources` (only abilities the unit has) and `unit.equippedItemIds` (`loadout.battleEquipmentIds`). `buildTinyBattleEngine.ts` does the same beside its `weaponAbilityIds` line.
- [x] Save and load both fields. Write them only when not empty, like `weaponAbilityIds`; on load drop malformed entries, and default to `[]`.
- [x] Tests: one weapon and one torch; a two-card weapon (`016`); research that replaces a weapon's card; JSON round trip; a save without the fields loads as empty.

Verify: `character_defs/characterLoadout.sources.test.ts`, `game/units/unitAbilitySources.json.test.ts`

**Done.** No weapon research adds a card today, so the `itemId: null` path has no loadout test. Units built without a loadout (`spawnTinyPlayerUnit`, `placePlayerAndDummy`) have no sources, so stories must set `abilitySources` and `equippedItemIds` themselves.

### Step 3: The camera keeps a clear area above the panel
Depends on: Step 1
Model: sonnet
Files: `game/Camera.ts`, `game/Camera.insets.test.ts` (new), `game/GameRenderer/GameRenderer.ts`, `ui/components/BattleCanvas.tsx`, `ui/components/ObjectiveMarkerOverlay.tsx`, `.claude/skills/battle-camera/SKILL.md`

- [x] `Camera` gets `setViewportInsets({ bottom })` (default 0), `clearHeight` (viewport height less the inset) and `screenCenterX` / `screenCenterY` (the middle of the clear area). `(x, y)` is the world point drawn at that middle.
  - Use them everywhere the class uses `viewportHeight / 2`: `worldToScreen`, `screenToWorld`, `_applyZoom`, the dead zone and snap in `centerOn`, and `clamp` (the map's usual edge buffer applies to the clear area).
  - With inset 0 every result is exactly what it is today.
  - Changing the inset re-clamps, and must not jump the camera in turn based while it is paused on free look: only clamp, never snap.
- [x] `GameRenderer` positions `gameContainer` from `camera.screenCenterX/Y`, and its visible-tile bounds for tile darkness cover the whole canvas, the part under the panel included. Search the renderer folder for other uses of half the viewport.
- [x] `BattleCanvas` takes `bottomInsetPx` (default 0) and passes it to the camera on mount and on change, for every camera it is given. Its zoom pivots without a player unit use the clear middle.
- [x] `ObjectiveMarkerOverlay` clamps off-screen markers to the clear area, so none sits behind the panel. Leave a marker whose target is on screen beside the panel where it is.
- [x] Update the battle-camera skill for the inset.
- [x] Tests: inset 0 matches the plain formulas; with an inset, `worldToScreen` and `screenToWorld` are inverses, `snapTo` puts the target in the middle of the clear area, zoom keeps its pivot, and the bottom of the map can be brought above the panel.

Verify: `game/Camera.insets.test.ts`, `game/Camera.test.ts`, `game/Camera.follow.test.ts`

**Done.** Overlays that pass no inset (replays, the rewind picture) get 0 and behave as before. Found for Step 11: battle text and flights drawn near the canvas foot, and "is it on screen" checks that count the ground under the panel.

### Step 4: Terrain tab beside the combat log, and a layout without the bottom band
Depends on: Step 1
Model: sonnet
Files: `ui/components/battleRightTabs/BattleInfoTabs.tsx` (new), `ui/components/battleRightTabs/unseenLogCount.ts` (new), `ui/components/battleRightTabs/unseenLogCount.test.ts` (new), `ui/components/combatLog/CombatLogPanel.tsx`, `ui/components/terrainDetails/TerrainDetailsView.tsx`, `ui/components/terrainDetails/TerrainDetailsPanel.tsx`, `game/interaction/InteractionTool.ts`, `game/interaction/PlayerInteractionManager.ts`, `game/interaction/PlayerInteractionManager.inspectSeq.test.ts` (new), `game/realtimeInput/RealtimeInputController.ts`, `ui/pages/battlePhase/useInteractionManagerBridge.ts`, `app/js/components/battleUILayout/BattleUISlotLayout.tsx`, `app/js/components/battleUILayout/battleRightColumn.tsx`, `STORIES/battleLayoutStory.tsx`, `STORIES/combatLogStory.tsx`, `STORIES/terrainDetailsStory.tsx`

- [x] `BattleInfoTabs`: tabs "Combat Log" and "Terrain" over one body, styled like `MOCK/IslandScreen.tsx`'s right column. Without `terrain` it renders only `CombatLogPanel`, exactly as today.
  - A tile click (`inspectSeq` changes and a tile is selected) opens Terrain. It stays until the player presses Combat Log. Nothing on mount opens it.
  - While Terrain is showing, the Combat Log tab has a badge with the number of lines added since the log was last visible ("99+" at most). Opening the log clears it. Count by entry id, not by list length: the store prunes old entries, drops entries after a rewind, and starts over with a new engine. Put that in a pure `unseenLogCount.ts` and test it.
  - The log keeps recording while hidden, so its store must outlive the tab switch: call `useCombatLog` once in `BattleInfoTabs` and draw `CombatLogView`. With tabs shown, the log's and the terrain view's own title rows go (add a prop such as `hideHeader`); the terrain view keeps its light bar and admin coordinates.
- [x] `inspectSeq`: the interaction UI state gets `tileInspectSeq: number`, raised on every click that inspects a tile, **also when it is the tile already selected** (`PlayerInteractionManager` returns early there today). Expose it from `useInteractionManagerBridge`. Real time's UI state keeps it at 0.
- [x] `TerrainDetailsView` no longer depends on `BOTTOM_BAND_HEIGHT_PX`: it owns `TERRAIN_DETAILS_HEIGHT_PX = 237`, its smallest full height, and fills more when given it. `BATTLE_INFO_TABS_MIN_HEIGHT_PX` is the tab row plus that height.
- [x] `BattleUISlotLayout` gets `showBottomBand` (default true). Off: the band is not rendered and the three columns run to the floor. All other screens stay as they are.
- [x] `battleRightColumn` takes an optional node shown under the floating compact sidebar, so a collapsed right column can still show terrain details for a selected tile. Existing callers keep working.
- [x] Stories: the combat log story shows the tabs with a control for the unseen count; the battle layout story gets a "bottom band" toggle; fix the terrain story's height import.

Verify: `ui/components/battleRightTabs/unseenLogCount.test.ts`, `game/interaction/PlayerInteractionManager.inspectSeq.test.ts`, `game/interaction/PlayerInteractionManager.test.ts`

**Done.** For Step 11: pass `terrain={{ selectedTile, inspectSeq: tileInspectSeq }}` (from `useInteractionManagerBridge`) and `BATTLE_INFO_TABS_MIN_HEIGHT_PX` to `battleRightColumn`; real time keeps `COMBAT_LOG_MIN_HEIGHT_PX`. `battleRightColumn`'s new 4th argument `compactExtra` needs a box of a set height (`TERRAIN_DETAILS_HEIGHT_PX`), passed only while a tile is selected. The orchestrator added `tileInspectSeq: 0` to `ghostPlanRenderPolicy.test.ts`.

### Step 5: Hex Rune and gear slot as sizes of the ability card
Depends on: Step 1
Model: opus (every state of the central card component has to survive in two new shapes, and mode strips have no mock-up)
Files: `ui/components/AbilitySlot.tsx`, `ui/components/abilitySlot/` (new folder for the faces and the shared model), `ui/components/abilitySlot/runeEdge.test.ts` (new), `ui/components/AbilityModeStrip.tsx`, `ui/components/ComboLinkBadge.tsx`, `STORIES/abilityCardsStory.tsx`

- [x] Split `AbilitySlot` into what it knows (costs, uses, recovery, rewind uses, modes, tooltip, click and key handling) and how it is drawn. `size: 'card'` must render the same markup as today; the Prepare screen and previews use it.
- [x] `size: 'rune'` (66 x 74): port `HexFace` and `Shell` from `MOCK/abilityCardStyles.tsx`.
  - The edge is the uses, one stretch each: white ready, dark spent, blue filling for the one coming back, with its seconds in the small pill. `rewindUses`: live uses the rewind removes get a red stretch (today's `goneAtRewind`).
  - Tint from `getAbilityTheme(ability.id)`. Cost discs top right, wrapping toward the middle for costs above two. A cost the hero cannot pay has the red ring.
  - Selected yellow (cyan for `actionChannel: 'special'`), hovered white, active green, disabled dimmed and grey. Same lift as the mock-up.
  - Recovery by charges: today's `ChargeIcon` row has to appear in a small form (top left) with its fill and drain animation, and `onPrimaryRecoveryPillRef` on it.
  - Key badge top left; when both are present the charge row moves below it. Combo badge at the top edge, cut to its count ("1/2", "FIN").
  - The name is only in the tooltip, plus `aria-label`.
- [x] `size: 'gear'`: port `GearSlot` and `UseRing` from `../bottomBarGear.tsx` (`MOCK/..`). A round slot of `gear.diameterPx`, `gear.iconUrl` or the ability's art, a ring split into uses, the same states as the rune, cost discs, key badge. `gear.label` goes below, 11 px, at most two lines, no wider than the slot.
- [x] Mode strips: `AbilityModeStrip` gets a compact form (14 px tall, 9 px text). On a rune it lies on the lower edge, over the art's foot, with the recovery seconds above it. On a gear slot it takes the label's place. Every mode must be readable or have its full name in the tooltip; check with `0108`, `1002`, `1010` and `1501`.
- [x] The ability cards story gets a `size` control and shows every state in each size.
- [x] Test the pure edge math (stretches per use, recovery fraction, rewind stretches) for 1 to 6 uses.

Verify: `ui/components/abilitySlot/runeEdge.test.ts`

**Done.** Compared with the old card for 56,700 prop combinations: `size: 'card'` renders the same markup. For Step 10: a gear slot is `diameter + 4` px tall, plus 14 px for a mode strip or 12 px per label line (constants in `abilitySlot/slotSizes.ts`); Charged Rocks (`throw_charged_rock`, item `011`) is a weapon with a strip, and its two mode names need about 52 px. `RowSlotAbilities` puts its Reflex badge at the top centre of a card, where a rune's Combo badge sits: check them together. For Step 11 docs: `ui/components/AGENTS.md` needs the `abilitySlot/` folder and the three sizes; the Storybook file needs the Ability Cards controls `size`, `gear` and `charges`.

### Step 6: The hero tile
Depends on: Step 1
Model: sonnet
Files: `ui/components/battleDock/HeroTile.tsx` (new), `ui/components/battleDock/heroTileGeometry.ts` (new), `ui/components/battleDock/heroTileGeometry.test.ts` (new), `ui/components/resources/unitVitals.ts` (new), `ui/components/resources/UnitResourcePanel.tsx`, `ui/components/resources/HealthSegmentBar.tsx`, `ui/components/buffs/BuffIconRow.tsx`

- [x] `useUnitVitals(unit)` in `resources/unitVitals.ts` holds what `UnitResourcePanel` works out today: shown hp, max hp, effective max, injury, total shield, hunger penalty, movement points, combo count, portrait picture, and the resources to draw (no movement points, no resource that reserves another's slots), with the resource bar debug override. `UnitResourcePanel` uses it and looks the same.
- [x] `HealthSegmentBar` exports its colour thresholds as a function, and the tile uses it.
- [x] `HeroTile`: port `MOCK/HeroTile.tsx` (`HeroTile`, `HealthArc`, `RingBuff`, `buffSeats`) onto a real `Unit`. Health in the lower half ring with shield and injury, buffs on the upper half, movement points top centre, the hp number with a heart at the foot.
  - Buffs come from the same list `UnitBuffIconRow` draws. Export its builder if needed. Keep each buff's tooltip and its live countdown.
  - Keep from the old panel: the Combo count (on the portrait, above the hp number) and the hunger, injury and shield lines in the health tooltip. Hovering the ring opens the tooltip too, not only the number.
  - Seats, arcs and overflow are pure functions in `heroTileGeometry.ts`. Test: no two seats overlap or touch the movement points, health plus injury never exceeds the arc, overflow counts add up.

Verify: `ui/components/battleDock/heroTileGeometry.test.ts`

**Done.** The tile is `size` wide and `size + 14` tall (`heroTileHeight(size)` in `heroTileGeometry.ts`), 110 px at 96. Ring buffs keep the `buffIcon` test id, but the tile has no `buffIconRow` wrapper: Step 11 checks what looks for it. Kept from the old panel: tenths on short buffs, the Injury and hunger lines, and a "Combo N" band on the portrait.

### Step 7: The resource row
Depends on: Step 1
Model: sonnet
Files: `ui/components/battleDock/ResourceRow.tsx` (new), `ui/components/battleDock/resourceRowLayout.ts` (new), `ui/components/battleDock/resourceRowLayout.test.ts` (new), `ui/components/resources/ResourceBarRow.tsx`, `ui/components/resources/LiquidResourceBar.tsx`, `ui/components/resources/ResourceIcon.tsx`, `STORIES/resourcesStory.tsx`

- [x] `ResourceRow`: port `MOCK/ResourceStrip.tsx`. One resource takes the left half, two take half each, three or more share the row evenly. The row keeps its 24 px height with none. `rimColor` tints the cell border.
- [x] Share with `ResourceBarRow` instead of copying: export its bar picker, its tooltip and its anchor hook (`resourceBarHudAnchorId`, `reflexDisplay`). The row's cells must carry the same tooltip, `data-testid="resource-row-<id>"` and anchors, because tutorials point at them.
- [x] `LiquidResourceBar` takes a width (default 160) so it need not be stretched.
- [x] Add `Zap` to `ICON_MAP` in `ResourceIcon.tsx`: Reflex names that icon and shows none today.
- [x] The resources story can show the row for one, two and three resources.
- [x] Test the cell widths: halves of 178 px and thirds of 116 px at 362 px, never wider than the row.

Verify: `ui/components/battleDock/resourceRowLayout.test.ts`

**Done.** Step 10 passes `resources` from `useUnitVitals` and the powers section's width. Tutorial anchors belong to whichever of `ResourceRow` and `ResourceBarRow` mounted last, so never draw the old panel beside the dock. Ammo is scaled into its cell like pips. Step 11 docs: the resources story has new `row` and `rowWidth` controls.

### Step 8: The turn indicator as a strip
Depends on: Step 1
Model: sonnet
Files: `ui/components/TurnIndicator.tsx`, `ui/components/ITSTimelineControls.tsx`, `ui/components/turnPrompt/turnPromptStyles.tsx`, `ui/components/realtime/RealtimeStatusPlaque.tsx`, `ui/pages/realtimeBattle/RealtimeStatusBar.tsx`, `STORIES/turnPlaqueStory.tsx`, `STORIES/realtimeHudStory.tsx`, `STORIES/turnPromptsStory.tsx`

- [x] `TurnIndicator variant="strip"`: port `TurnStrip` from `MOCK/islandParts.tsx`. A 32 px row as wide as its parent (362 px): round pill, text, Pass and gear, with a 2 px line under it in the state's colour. No plaque, no side lines. All state logic is shared with the plaque: fades, freeze, waiting spinner, pause label, round tooltip, options card, test ids.
  - Nothing may change the row's height or width in any state. While previewing, the undo, steps and Done controls share the space between the round pill and Pass: give `ITSTimelineControls` a `compact` prop (icon-only Undo and Done with the same tooltips and shortcuts) and make it fit in 362 px with Pass showing "Pass" or "Move". Long ally names are cut with an ellipsis.
  - One column floats above the strip, clear of the panel's top edge (14 px over the row), from the bottom up: teammate chips, order pipeline, host catch-up, notices. Nothing in it may overlap.
- [x] The turn prompt's glow and chip still sit behind and above the strip.
- [x] `RealtimeStatusPlaque` and `RealtimeStatusBar` get the same `variant="strip"`: round, message (two lines at most), speed, Pause, gear in 362 px, line coloured by tone. The "Continue without" buttons float clear of the panel's top edge.
- [x] The three stories get a `variant` control.

Verify: no new tests (drawing only); type-check and the stories.

**Done.** Callers only pass `variant="strip"`: compact preview controls and the prompt chip follow through React context. The floating column sits above the panel, so the panel and its wrappers must not clip overflow. The options card still opens 8 px above the row and overlaps the panel's top edge (`BattleOptionsCard.tsx`).

### Step 9: The frame in the core's colours
Depends on: Step 1
Model: sonnet
Files: `themes/frameGlow.ts` (new), `themes/frameGlow.test.ts` (new), `themes/AGENTS.md`, `ui/components/battleDock/coreFrame.ts` (new), `ui/components/battleDock/coreFrame.test.ts` (new), `ui/components/battleDock/LanternPanel.tsx` (new), `MOCK/coreSkins.ts`

- [x] Move `FrameGlow`, `glowOf` (as `frameGlowOf`), `dimmed` (as `dimFrameGlow`) and `PANEL_NAVY` from `MOCK/coreSkins.ts` to `themes/frameGlow.ts`, unchanged. The mock-up imports them from there and looks the same.
- [x] `coreFrame.ts`: `coreFrameGlow(equippedItemIds)` finds the core item, its research tree (`nodeGrantsEquippedItem`), that tree's theme, and its glow. A small table holds the exceptions: Light uses the exact amber glow, Basic is `generic` dimmed to 0.2, Weapons is `weapon`. No core (old saves) looks like Basic. Cache by core id.
- [x] `LanternPanel`: port the `LanternLight` paint and `IslandPanel` from `MOCK/islandChrome.tsx`. The paint never takes the pointer.
- [x] Tests: every core item resolves to a glow, two-tone themes put the darker colour in the pool, dimming moves every colour toward the navy, no core falls back to Basic.

Verify: `themes/frameGlow.test.ts`, `ui/components/battleDock/coreFrame.test.ts`

**Done.** The Light core's amber glow also moved into `themes/frameGlow.ts`, so the game and the mock-up share it. `LanternPanel` pads by `DOCK_PAD_PX`; its children sit in a `relative h-full` box, so the caller sets the outer size with `style`.

### Step 10: The dock
Depends on: Step 2, Step 5, Step 6, Step 7, Step 8, Step 9
Model: opus (splits the 660-line hand component without losing any of its behaviour: swaps, rewinds, modes, combos, reactions, particles, anchors)
Files: `ui/components/battleDock/useAbilityHand.tsx` (new), `ui/components/battleDock/BattleDock.tsx` (new), `ui/components/battleDock/dockSections.ts` (new), `ui/components/battleDock/dockSections.test.ts` (new), `ui/components/battleDock/AGENTS.md` (new), `ui/components/battleUiSlots/RowSlotAbilities.tsx`, `STORIES/battleDockStory.tsx` (new), `app/js/components/minionBattlesHomePage/Ideas/storybook/storybookEntries.ts`

- [x] `useAbilityHand` takes over everything in `RowSlotAbilities` except the layout: the hand list, mode resolution, disabled reasons, hover reporting, flight targets, recovery particles, anchors, selection flags, the touch tooltip, turn prompt classes. It returns the cards and a way to draw one card, by hand index, in a given size. Keep `data-testid`, `data-disabled-reason` and `title` on each card. Register flight targets again when the dock is resized or moved.
- [x] `dockSections.ts` (pure): splits the hand into weapon, power and utility with `abilityBarSectionOf`, each entry keeping its hand index, and works out each gear entry's art and label (see **Decisions**).
- [x] `BattleDock` draws the panel as in **What gets built**, from `MOCK/islandLayouts.tsx` (`OneDock`, `TurnOverHand`) and `FitSlots`, using `LanternPanel`, `HeroTile`, `ResourceRow` and `AbilitySlot`.
  - A lone weapon or item shows its name below. Two or more shrink to fit and drop it, unless they have a mode strip.
  - No utility ability: the right section, its divider and its padding are left out.
  - `abilityBar` anchor on the panel. `MovePauseCardsOverlay` covers the powers. The reaction banner floats above the panel with the other notices and must not cover them; each card keeps its Reflex cost badge.
  - Wrapper: `pointer-events-none`, full width of the battlefield, at its bottom; the panel takes the pointer. Measure the available width and scale the panel with `dockScale`, from its bottom centre.
- [x] Delete `RowSlotAbilities.tsx` in Step 11, not here: the battle pages still import it. Move shared code out of it, and leave it working by using the hook.
- [x] The Battle Dock story draws the real `BattleDock` over a battlefield backdrop with a stand-in unit. Controls: core, weapons 1 to 4, utility items 0 to 3, powers 1 to 8, resources 0 to 3, mode (turn based, real time), state (your turn, preview, waiting, reaction, combo pause, final move), hurt, buffs, width. Defaults are what a new hero with the Light core has.
- [x] Test the split: order and hand indexes survive, a swapped weapon stays on the left, one item with two abilities uses ability art, a unit without sources has only powers.

Verify: `ui/components/battleDock/dockSections.test.ts`

**Done.** The hand's markup matched the old one over 8,640 prop combinations. For Step 11: put `<BattleDock â€¦ gameTime={â€¦} />` inside the positioned centre column, over the canvas; it anchors itself to the bottom of its positioned parent and sets no z-index, so wrap it to control stacking. Nothing may clip just above the panel (notices, the reaction banner and the touch description float there). A card that swaps in for a weapon's own card stays on the left with its own art and name. Docs left for Step 11: link `battleDock/AGENTS.md` from `ui/components/AGENTS.md`, and add the `battle-dock` story and its controls to the Storybook file.

### Step 11: Put it in both battles
Depends on: Step 3, Step 4, Step 10
Model: opus (both battle pages, overlay order, and removal of the old bar)
Files: `ui/pages/BattlePhase.tsx`, `ui/pages/battlePhase/BattleAbilityBar.tsx`, `ui/pages/realtimeBattle/RealtimeBattlePhase.tsx`, `ui/components/battleUiSlots/RowSlotAbilities.tsx` (delete), `ui/components/battleUiSlots/CornerSlotPlayerStats.tsx` (delete), `ui/components/resources/UnitResourcePanel.tsx` (delete if nothing uses it), `ui/components/battleUiSlots/battleBottomBarLayout.ts`, `ui/components/battleUiSlots/battleBottomBarLayout.test.ts`, `abilities/abilityBarLayout.ts`, `game/realtimeInput/RealtimeInputController.ts` (comment only), `game/GameRenderer/renderers/HudEffectLayer.ts`, `tutorials/tutorialUnits.ts`, `ui/pages/battlePhase/usePlaytestBridge.ts`, `ui/components/AGENTS.md`, `ui/AGENTS.md`, `card_defs/10_armory_core/AGENTS.md`, `app/js/components/minionBattlesHomePage/Ideas/storybook/AGENTS.md`

- [x] `BattlePhase`: `showBottomBand={false}`; the dock at the bottom of the centre, over the canvas area and its rewind overlay, and under `centerOverlay`, the replay overlay and any dialog; `bottomInsetPx={DOCK_INSET_PX}` on `BattleCanvas`; `BattleInfoTabs` with terrain in the right column with its own min height; terrain details under the compact sidebar while a tile is selected; the strip variant of the turn indicator.
- [x] `useBattleAbilityBarSlots` becomes a hook that returns the dock node. Its rules about Pass, swaps, combos and rewinds do not change.
- [x] `RealtimeBattlePhase`: the same dock, inset and layout, `RealtimeStatusBar variant="strip"`, `hotkeyLabels={REALTIME_CARD_KEY_LABELS}`, and `BattleInfoTabs` without terrain.
- [x] Check what else sits at the bottom of the canvas area (boss bars, world modifiers, banners, sync status, tutorials) and that nothing is hidden behind the panel or steals its clicks.
- [x] Use the camera's clear area where code assumes the whole canvas is visible (search for `viewportHeight` and `* 0.82`): the Teamwork and Rewinding text and source-less resource flights in `HudEffectLayer.ts`, the on-screen test in `tutorials/tutorialUnits.ts`, and `usePlaytestBridge.ts`, which could click a point the panel covers.
- [x] Remove the old bar and whatever only it used (`splitAbilityRows`, unused constants and their tests). Search for imports first. Keep the constants the large card, the Prepare screen and the plaque still need.
- [x] Docs: point the AGENTS files at `ui/components/battleDock/`, and list the new story and controls in the Storybook AGENTS file.

Verify: `ui/components/battleUiSlots/battleBottomBarLayout.test.ts`, plus the existing tests of the files touched

**Done.** `useBattleAbilityBarSlots` is now `useBattleDock`. The guest's "Waiting for host" banner sat under the panel and moved into the turn row's notices. Left for the orchestrator: stale comments naming removed code or the old layout, the unused `ABILITY_BAR_CARD_GAP_PX`, where the resource cost tutorials put their panel, and three things to check on screen: the options card in a short window, canvas size steps against the camera's clear area, and layering. Older bug, not part of this plan: `HudEffectLayer.onUnitEnraged` leaves out the canvas's page offset.

### Step 13: Punch is a weapon skill
Depends on: Step 2
Model: sonnet
Files: `abilities/Ability.ts`, `abilities/abilityTagCatalog.ts`, `abilities/AGENTS.md`, `card_defs/0116_DoublePunch/0116Ability.ts`, `card_defs/0117_StrongPunch/0117Ability.ts`, `card_defs/0118_SneakyPunch/0118Ability.ts`, `card_defs/0119_ChargingPunch/0119Ability.ts`, `card_defs/0120_PunchNEW/0120Ability.ts`, `character_defs/characterLoadout.ts`, `character_defs/characterLoadout.sources.test.ts`, `character_defs/characterLoadout.weaponSkill.test.ts` (new), `character_defs/characterLoadout.test.ts` (only if an existing case no longer holds)

Asked for by the user on 2026-12-27, while Step 10 ran: "make punch a weapon skill, and move it over to the left section of the UI". Punch comes from the core, not from a weapon item, so nothing marks it as a weapon today.

- [x] Add a `'weaponSkill'` ability tag: a weapon ability whatever grants it (a core, research), not only when a weapon item does. Put it on Punch (`0120`) and the Training punches that replace it (`0116` to `0119`). Keep the tags they have.
- [x] `resolveCharacterLoadout` adds every ability on the bar with that tag to `weaponAbilityIds`, after the ones it finds today and without duplicates. `abilitySources` then lists it as `slot: 'weapon'`, `itemId: null` through the existing rule, which is what puts it in the dock's left section, with its own name and art.
  - Read the tag in a way that cannot silently miss: a loadout resolved before the ability registry has loaded must not lose it. Avoid an import cycle.
  - `equipmentAbilityIds` does not change: Punch can still be left out on the Prepare screen.
  - `abilityIds` and its order do not change.
- [x] Effect on play, intended: a weapon skill's hits are weapon hits, so the Command Core's spirit hound (`ownerWeaponHit` in `game/units/petReactions.ts`) now also strikes what Punch hits. Do not change `BASIC_WEAPON_ABILITY_IDS`: Charging Punch must not restore itself.
- [x] Describe the tag in `abilities/AGENTS.md`, beside `weaponCombo`, and fix the comments in `characterLoadout.ts` that say only weapon items and weapon research give weapon abilities.
- [x] Tests: Punch from a core is a weapon ability with a weapon source and no item; a Training punch that replaces it is too; Dodge and core research cards still are not; `equipmentAbilityIds` has no Punch. Update the exact lists in `characterLoadout.sources.test.ts`.

Verify: `character_defs/characterLoadout.weaponSkill.test.ts`, `character_defs/characterLoadout.sources.test.ts`, `character_defs/characterLoadout.test.ts`, `game/units/spiritAnimal.test.ts`

**Done.** The orchestrator added the tag to `abilityTagCatalog.ts`, which the file list had missed; it adds nothing to tooltips. A hero with no weapon item now has Punch on the left, and one with a weapon has two weapons there. The Light core also grants Mace Swing (`0115`) and the Weapons core Laser Sword (`0105`); neither is tagged, so without the item they stay with the powers (raise with the user).

**Changed since.** Swing Mace and Laser Sword are tagged too. Punch now comes with every weapon instead of the cores, and weapon abilities are always brought and take no pick (`character_defs/AGENTS.md`).

### Step 12: Final verification
Depends on: Step 2, Step 3, Step 4, Step 5, Step 6, Step 7, Step 8, Step 9, Step 10, Step 11, Step 13
Model: sonnet
Files: any file above that needs a fix

- [x] Run once, split into a few parallel commands: every test named in a `Verify:` line, every test in `ui/`, `game/interaction/`, `game/units/`, `character_defs/`, `storylines/playerCharacterSpawn.test.ts`, `themes/`, `game/realtime/offModeGuard.test.ts`, `game/realtimeInput/`, and `app/js/components/minionBattlesHomePage/Ideas`. Fix failures this plan caused.
- [x] Run `npm run test:sim` once: units gained saved fields, so battle saves and state checks have to agree.

**Browser checklist (the orchestrator does this):** the Battle Dock story in every state and at narrow widths; then a turn based battle: click ground beside the panel, inspect a tile, use a weapon, a power and the Torch, preview and undo, let the hero walk to the bottom edge of the map; then a real time battle: keys, pause, status text.

**Done.** Nothing failed because of this plan and no file needed a fix. Unit tests: 3 failures in `themes/svgPalette.test.ts` (court_magic icons 1408 to 1410) also fail at ee23a3b0, and one timeout in `segmentGridBackground.test.ts` passes alone. `npm run test:sim`: 224 of 224.

## Parallel layout

| Wave | Steps | Notes |
|------|-------|-------|
| 1 | Step 1 | Contracts |
| 2 | Steps 2, 3, 4, 5 | Disjoint files |
| 3 | Steps 6, 7, 8, 9 | Disjoint files; may start as soon as a wave 2 worker finishes |
| 4 | Steps 10, 13 | The dock; Punch as a weapon skill (disjoint files) |
| 5 | Step 11 | Both battle pages |
| 6 | Step 12 | Tests, once |

## Agent Instructions

This plan is executed by `/jp-implement-plan` (`.claude/skills/jp-implement-plan/SKILL.md`). The invoking agent is the **orchestrator only**: it runs ready steps in parallel workers, owns this file, checks each wave and reports to the user.

- Workers implement exactly one step, edit only its files, do not edit this file, do not spawn agents, and end with a one-line summary per item.
- **Do not run Vitest** in Steps 1 to 11 and 13. Write the step's tests, run ESLint on your files and `npx tsc --noEmit`, and judge only errors in your files.
- **Nothing here is committed.** The mock-ups under `Ideas/bottomBar/` and other uncommitted files belong to this work: do not revert or reformat them.
- Real time must stay in parity through shared components. With real time off, nothing of it may exist in a battle.
- Do not create preview pages. Extend a Storybook entry instead (`app/js/components/minionBattlesHomePage/Ideas/storybook/AGENTS.md`). Vite runs on port 5173 already: do not start or stop servers, and leave the browser to the orchestrator.
- Keep comments short and about why. Test behaviour, not authored content or exact looks.
- Skills: **working-on-minion-battles**, **editing-and-creating-components**, **battle-camera** (Step 3), **game-object-def-pattern** (Step 2), **writing-nested-agents-files** (Steps 10, 11).
