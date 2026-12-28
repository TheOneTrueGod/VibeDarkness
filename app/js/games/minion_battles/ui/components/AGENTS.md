# Minion Battles — UI components

Reusable React widgets for battle and lobby-adjacent Minion Battles UI. Paths below are relative to `app/js/games/minion_battles/ui/components/`.

## Folder map

| Area | Purpose |
|------|---------|
| Root (`*.tsx`) | Shared battle/lobby widgets (ability slots, tooltips, timeline, portraits). **MusicPlayer** is the compact cassette-style transport (campaign header; lobby overlay). |
| `battleDock/` | The battle's bottom bar, `BattleDock`, for both modes: hero, weapons, powers, utility items, resources and the turn row. See `battleDock/AGENTS.md`. |
| `abilitySlot/` | How one ability is drawn, in the three sizes of `AbilitySlot`. |
| `battleRightTabs/` | `BattleInfoTabs`: the Combat Log and Terrain tabs of the battle's right column (real time has the log alone). |
| `battleUiSlots/` | Other fixed regions of the battle HUD (party column, canvas top-right details, dialogue row) and the large card's sizes. |
| `CharacterEditor/` | Campaign character editor tabs and panels. |
| `characters/` | Campaign-home Characters tab: list pull-out, character cards, campaign data. |
| `resources/` | Resource / cost icons and bars. `unitVitals.ts` (`useUnitVitals`) says what a unit's health and resource bars show. |
| `buffs/` | Battle HUD buff and debuff icons (`BuffIcon`, `BuffIconRow`). |
| `boss/` | Boss fight HUD pieces. |
| `objectivesPopover/` | Mission objectives popover (see below). |

## Tooltips (use these — do not hand-roll portals)

| Component | Role |
|-----------|------|
| **AnchoredPortalTooltip** | Base portaled tooltip. Positions from an `anchorRef`, auto-flips sides / clamps to the viewport so tips stay visible, and always applies `PORTAL_TOOLTIP_SURFACE_CLASS`. Placement math lives in `portalTooltipPlacement.ts`. |
| **AbilityTooltip** | Ability title + lines (legacy `{tokens}` or `segmentLines`). Desktop path requires `anchorRef` and renders through **AnchoredPortalTooltip**; mobile uses a bottom overlay. |

For hover help elsewhere, prefer **AnchoredPortalTooltip** (or **AbilityTooltip** for ability copy). See also the **components-for-the-ui** and **editing-and-creating-components** skills.

## Ability card chrome

| Component | Role |
|-----------|------|
| **AbilitySlot** | One ability with its uses, costs, states and hover tooltip (AbilityTooltip). `size` is `card` (large), `rune` (the dock's powers) or `gear` (the dock's round weapons and items). |
| **AbilityModeStrip** | Mode buttons under an ability (see `abilityModes` in `abilities/AGENTS.md`); rendered by AbilitySlot when `onSetAbilityMode` is passed. |
| **AbilitySlotPreview** | Character-select / Quest Prep / research-hover wrapper around AbilitySlot with fake full uses; pass `tooltipContext` for research-aware tooltips. |
| **ResearchAbilityPreview** | Research-node hover body: stat before/after, Unlocks row, and ability upgrade pairs from `buildResearchNodePreview`. |

## HUD anchors and the objectives popover

| File / folder | Role |
|---------------|------|
| `hudAnchors.ts` | Registry of real **DOM** elements (`useHudAnchorRef` to register, `getHudAnchorRect` to read). Use it when something must fly to or from a React-rendered panel. `registerHudFlightTarget` is for the Pixi HUD and is clipped to the canvas, so it cannot reach sidebar DOM; prefer the anchor registry for anything outside the canvas. Add new ids to `HudAnchorId`. |
| `objectivesPopover/` | `ObjectivesPopover` (portaled to `document.body`, FLIP flight between screen centre and the `objectives` anchor, falling back to a canvas-corner rect when the panel is hidden), `objectivePresentation.ts` (pure diff + reducer + tunable timings, no sim state), `objectivesPopoverGeometry.ts` (flight math). State is driven by `ui/pages/battlePhase/useObjectivesPresenter.ts`, which diffs polled `getBattleObjectiveRows()` snapshots and gates the victory hand-off in `BattlePhase`. |

`OBJECTIVES_POPOVER_ENABLED` (in `objectivePresentation.ts`) is a global kill switch: set it `false` and the popover never renders, victory forwards immediately, and the plain sidebar panel is all that remains. A mission can opt out of the start-of-mission intro only with `objectivesIntro: false` (see the **missions** skill).
