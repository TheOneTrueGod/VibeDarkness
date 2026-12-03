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
| **AppTitleBar** | Lobby overlay for **DebugConsoleToggle** + **MusicPlayer**. Campaign home owns those plus logout in **CampaignHomeHeader**. |
| **MusicPlayer** | Compact cassette-style transport (play/pause, skip, readout, volume, mute) in a boxed group. Lives in the campaign-home header; lobby overlay via AppTitleBar. |
| **KnowledgePill** | Account knowledge pill: type icon (`KNOWLEDGE_TYPE_ICONS`) + label; hover tooltip shows type, tier and description from `ACCOUNT_KNOWLEDGE`. Unregistered keys show the raw key. Lives in `app/js/components/`. |
| **ObjectivesPopover** | Portaled (`document.body`) mission-objectives popover: centred intro with Start, fly-to / grow-from the `objectives` HUD anchor, check-off + slide-out rows, Victory text. Driven by `objectivePresentation.ts` state via `useObjectivesPresenter`; kill switch `OBJECTIVES_POPOVER_ENABLED`. Lives in `minion_battles/ui/components/objectivesPopover/`. |
| **CiStatusPill** | Small gray/green/red circle showing local CI health from `/api/admin/ci-status`; admin-only hover tooltip with pass/fail counts. Compact size matches the music player when embedded in CampaignHomeHeader. |
| **DebugConsoleToggle** | 26×26 header **Debug** control (bug icon) that opens the debug drawer. Shown only after tilde ×3 unlocks debug mode. |
| **CornerSlotBattleDetails** | Top-right battle canvas rack for world modifiers, admin ninjutsu pools, and the debug game-tick pill. |
| **CardWithTitle** | Full-size titled card (`title`, optional `subtitle` / `actions`, children in a vertically scrolling body). Fills its parent; white text + `bg-surface`. Max width belongs on the parent wrapper. Lives in `app/js/components/`. |
| **CharactersTabLayerOne** | Campaign-home character chrome: name, portrait, Hunger bar, Change Characters with cycle arrows, left-column switch, URL-owned inner-tab bar. Lives in `CampaignHomeScreen/CharactersTab/`. |
| **CharacterHungerBar** | Hunger under the character portrait: orange Ham icon + orange fill on black, with a tick at the 15% penalty threshold and a tooltip stating the tier rules. Lives in `CharacterEditor/`. |
| **CharactersTabLayerTwo** | Campaign-home character right panel; dispatches to MissionMap / Upgrades / StatBonuses / Equipment. |
| **LocationCardPill** | Location card mountain icon + name in a bordered pill; opens a tooltip on hover showing description, flavour text, and modifications. Accepts `size` (`small` / `medium` / `default`), optional `count`, and instance data. Lives in `minion_battles/ui/components/`. |
| **AbilitySlotPreview** | Read-only ability card (same AbilitySlot chrome as battle and Prepare Carefully). Pass `tooltipContext` so its tooltip uses that research snapshot. Research-node hover uses this for Unlocks and before/after. |
| **ResearchAbilityPreview** | Research-node hover comparison: stat before/after, an Unlocks row, and ability upgrade pairs. |
| **BuffIcon** | Small circular buff or debuff: icon, fill, polarity border (green buff, red debuff), remaining time, and a hover tooltip from the buff def's `description`. `BuffIconRow` lines them up and overlaps them when the row is narrow. The slow uses a clock. |

## When to use

- Picking a component to reuse (e.g. use **CharacterPortrait** anywhere you show a portrait).
- Adding or changing UI that should stay consistent with existing patterns.
- Documenting a new reusable component: add a row to the table above.
