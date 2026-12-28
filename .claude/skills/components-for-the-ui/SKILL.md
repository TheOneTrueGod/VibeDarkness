---
name: components-for-the-ui
description: Reference for reusable UI components in the project. This skill maintains a list of component names and a one-line description of what they do.
---

# Components for the UI

This skill keeps a **list of component names** and a **one-line description** of what each does. Use it when you need to reuse or extend existing UI building blocks.

## Component list

| Component | Description |
|-----------|-------------|
| **CharacterPortrait** | Renders a character/NPC portrait from an SVG string in a fixed aspect-ratio (1:1) box; accepts configurable `size` presets (small / medium / large), scales and centers the SVG. |
| **CharacterEditor** | In-place editor for a campaign character: portrait carousel, name, and Equipment tab with doll and inventory grid (drag-to-equip). |
| **CharacterCreator** | Modal for creating a new campaign character: portrait carousel and Create button. |
| **VNTextBox** | Visual-novel style dialogue/choice box used in the pre-mission story phase. |
| **PlayerPill** | Two-line player pill: color dot, name, HOST badge, (You); optional second line (e.g. selected character). Used in PlayerList and character select. |
| **PlayerTile** | Battle timeline player name chip: `tiny` (coloured border/background + HOST) or `small` (full row with order-status lamp, name, optional WebRTC wifi icon). Used in `BattleTimeline` rail headers. |
| **MissionIdBadge** | Header mono pill for `selectedMissionId`; shown only for admins or when the debug console is open. Lives in `app/js/components/`. |
| **CardWithTitle** | Full-size titled card (`title`, optional `subtitle` / `actions`, children in a vertically scrolling body). Fills its parent; white text + `bg-surface`. Max width belongs on the parent wrapper. Lives in `app/js/components/`. |
| **CharactersTabLayerOne** | Campaign-home character chrome: name, portrait, Hunger bar, Change Characters with cycle arrows, left-column switch, URL-owned inner-tab bar. Lives in `CampaignHomeScreen/CharactersTab/`. |
| **CharacterHungerBar** | Hunger under the character portrait: orange Ham icon + orange fill on black, with a tick at the 15% penalty threshold and a tooltip stating the tier rules. Lives in `CharacterEditor/`. |
| **CharactersTabLayerTwo** | Campaign-home character right panel; dispatches to MissionMap / Upgrades / StatBonuses / Equipment. |

| **CampaignCharacterCard** | 200×200 card for a player character: portrait, name footer, delete button, disallow-reason diagonal, per-player color dots. Lives in `ui/pages/characterSelect/`. |
| **CharacterGrid** | Auto-fill grid of 200px character/option cards for the character-select screen. Lives in `ui/pages/characterSelect/`. |
| **ITSTimelineControls** | Fixed-height ITS Reset / Replay / Done icon row with a live frame-stepper; replaces “Your Turn” text in the turn indicator during playahead. |
| **ITSTimelineFrameStepper** | Compact passed / current / future pip bar for ITS playahead progress. |
| **OptionRow** | Checkbox row (label + description, optional `disabled`) shared by the battle Options card and the lobby settings list. Lives in `ui/components/`. |
| **LobbySettingsList** / **LobbySettingsSection** | Per-lobby settings rows from `LOBBY_SETTING_DEFS` (host edits, others read-only with a hint); the Section adds a divider and heading for the battle Options card. Render nothing without a `LobbySettingsContext`. Live in `ui/components/lobbySettings/`. |
| **LobbySettingsButton** | Small "Settings" button that opens a portalled "Lobby Settings" popover (upward; outside click / Escape closes). `variant="icon"` is the round gear on the Prepare bar. Lives in `ui/components/lobbySettings/`. |
| **BattleNoticeSlot** | Reusable notice container above the "Your Turn" plaque: renders nothing unless a notice exists, then blue starburst badges with a red border (title + optional detail). Fed by `createBattleNoticeStore` / `BATTLE_NOTICE_PRESETS` in `battleNotices.ts`; passed to `TurnIndicator` via `noticeSlot`. Lives in `minion_battles/ui/components/`. |
| **ComboMeter** | Scoreboard-style "COMBO: 012" badge (yellow starburst, black border, monospace) rendered in the `noticeSlot` column under `BattleNoticeSlot`. Self-polls the engine via a `getEngine` callback; shows while the local unit has a combo in progress (`getComboMeterCount` in `comboMeterCount.ts`). Lives in `minion_battles/ui/components/`. |
| **AnchoredPortalTooltip** | Portaled tooltip from an anchor; auto-flips / clamps to stay in the viewport; always includes opaque `bg-black` surface chrome via `PORTAL_TOOLTIP_SURFACE_CLASS`. Lives in `minion_battles/ui/components/`. |
| **AbilityTooltip** | Ability name + description lines; desktop uses **AnchoredPortalTooltip** (`anchorRef` required); mobile bottom overlay. Lives in `minion_battles/ui/components/`. |
| **BattleDock** | The battle's bottom bar, floating over the foot of the battlefield in both modes: hero and weapons left, powers under the turn row and resources, items right. Frame in the core's colours, scales down on a narrow battlefield. Lives in `minion_battles/ui/components/battleDock/` (see its `AGENTS.md`). |
| **BattleInfoTabs** | Combat Log / Terrain tabs of the battle's right column: inspecting a tile opens Terrain, and the log's tab counts unseen lines. Lives in `minion_battles/ui/components/battleRightTabs/`. |
| **AbilitySlot** | One ability with uses/costs and hover tooltip, as a large `card`, a hexagonal `rune` (powers) or a round `gear` slot (weapons and items). Lives in `minion_battles/ui/components/`. |
| **AbilityModeStrip** | Always-visible segmented row of per-cast mode buttons (labels + tooltips from `abilityModes.modeLabels` / `modeDescriptions`) under a hand card; clicks never select the card, dimmed when not the player's turn.  Hidden with fewer than 2 available modes (locked modes omitted); every mode stays selectable and looks the same; a mode that can't be cast now (`unavailableReasons`, e.g. "Needs 3 Water") only adds the reason to its tooltip. The highlighted segment is the mode the card is showing (`resolveSlotMode`: the player's pick, else the default or its fallback). Lives in `minion_battles/ui/components/`. |
| **AbilitySlotPreview** | Character-select / Quest Prep AbilitySlot wrapper with fake full uses + shared portaled tooltips, in any `AbilitySlot` size. Lives in `minion_battles/ui/components/`. |
| **PrepDock** | The Prepare screen's bar, the battle's `BattleDock` panel with the loadout in it: hero with Hunger and core, weapon and utility slots, powers, and Edit / Equipment / Ready where the turn row will be. Drag to reorder or swap; drop items on their slots. Lives in `minion_battles/ui/pages/characterSelect/prep/`. |
| **PrepCenter** / **PrepPanel** | What is over that bar: Known Abilities (`PrepAbilityPicker`) or the equipment list (`PrepEquipmentList`), each in a `PrepPanel`, the bar's frame at its width. Nothing shows when there is nothing to choose. Same folder. |
| **ResearchNodeCard** | Upgrades / reward research node: tree icon, title, description, cost pills, optional requirements strip. Comfortable grid cards use a fixed 3-line description and medium ResourcePills; admin cards add an in-flow id/tier footer. Lives in `minion_battles/ui/components/`. |
| **LiquidResourceBar** | `barStyle: 'liquid'` resource bar (Water): 160x16 SVG fill whose leading edge is a moving two-layer sine surface (masked so the gradient stays still), with a caustic glint, rising bubbles and faint ticks every 4. Colours from the resource's `color` + `barDeepColor`; still under `prefers-reduced-motion`. Picked by `ResourceBarRow`. Lives in `minion_battles/ui/components/resources/`. |
| **StorybookView** | Admin Ideas tab → Storybook: entry list on the left (`StorybookEntryList`), the selected entry's live examples on the right, and a fixed-height `StorybookControlPanel` (select / range / toggle / typeahead `search` controls, per-entry values, Reset) along the bottom. Entries are `{ id, name, controls, render(values) }` in `Ideas/storybook/storybookEntries.ts`; render real game components. Lives in `minionBattlesHomePage/Ideas/storybook/`. |
| **UnitSpriteIcon** | A unit's sprite from its unit def in a square box (blank tile when it has none); optional `title`. Used by the Bestiary and the Mission Overview. Lives in `app/js/components/`. |
| **MissionOverviewPanel** | Manager tab: searchable mission list, the mission's real map at tick 0 (`BattleCanvas` with `followLocalPlayer={false}`, overlays via `GameRenderer.setWorldOverlay`), light-layer and overlay toggles, and the `MissionSpawnPopover` spawn / trigger table. Lives in `minionBattlesHomePage/MissionOverview/`. |
| **ResourcePill** | Campaign resource icon + count in a bordered pill (`small` / `medium` / `default`). Lives in `app/js/components/`. |
| **KnowledgePill** | Account knowledge pill: type icon (`KNOWLEDGE_TYPE_ICONS`) + label; hover tooltip shows type, tier and description from `ACCOUNT_KNOWLEDGE`. Unregistered keys show the raw key. Lives in `app/js/components/`. |
| **LocationCardPill** | Location card mountain icon + name in a bordered pill; opens a tooltip on hover showing description, flavour text, and modifications. Accepts `size` (`small` / `medium` / `default`), optional `count`, and instance data. Lives in `minion_battles/ui/components/`. |
| **MusicPlayer** | Compact cassette-style transport (play/pause, skip, readout, volume, mute) in a boxed group. Lives in the campaign-home header; lobby overlay via AppTitleBar. |
| **ObjectivesPopover** | Portaled (`document.body`) mission-objectives popover: centred intro with Start, fly-to / grow-from the `objectives` HUD anchor, check-off + slide-out rows, Victory text. Driven by `objectivePresentation.ts` state via `useObjectivesPresenter`; kill switch `OBJECTIVES_POPOVER_ENABLED`. Lives in `minion_battles/ui/components/objectivesPopover/`. |
| **CombatLogPanel** | Scrollable combat log filling its parent (the right column's Combat Log tab, unpadded); `getEngine` supplies the live engine. Lives in `minion_battles/ui/components/combatLog/`. |
| **TerrainDetailsPanel** | Fixed 260px panel pinned under the battle right column: canvas preview and details of the `selectedTile` ({col,row}) from `useInteractionManagerBridge`. Lives in `minion_battles/ui/components/terrainDetails/`. |
| **ColumnSlotLobbySidebar** | Battle right-column content: header buttons (Replay / Restart / Ping / Leave), sync card + objectives, scrolls when tall; `inline` sizes it to its content: under the page on mobile, at the foot of the left column on character select. Lives in `app/js/components/battleUILayout/`. |
| **UnitPortraitIcon** | Small square unit face (`sm` / `md`): campaign portrait for players, else the unit def sprite, else a letter tile. Takes a `Unit` or a `characterId` / `portraitId` snapshot. Lives in `minion_battles/ui/components/`. |
| **AbilityIconBox** | Inline ability art (`AbilityStatic.image` SVG/img string) scaled to fill a box sized by `className`. Lives in `minion_battles/ui/components/`. |
| **ReplayScreen** | Full-screen replay player for a recorded battle: takes a stable `load` returning a `LoadReplayResult` (`replay/loadedReplay.ts`), with play / pause, restart, speed, scrub and view controls; `exitAtEnd` leaves by itself when the battle ends. Used by the Lobby Archive and, through `useEndScreenReplay`, the end screens. Lives in `minion_battles/replay/`. |
| **WatchReplayButton** | "Watch Replay" on `VictoryPopover` and `DefeatModal`, shown when they get `onWatchReplay`. Lives in `minion_battles/ui/components/`. |

## When to use

- Picking a component to reuse (e.g. use **CharacterPortrait** anywhere you show a portrait).
- Adding or changing UI that should stay consistent with existing patterns.
- Documenting a new reusable component: add a row to the table above.
