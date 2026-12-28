# Battle Dock

The battle's bottom bar, the same in turn based and real time: one panel floating over the foot of the battlefield, with the hero and weapons on the left, powers in the middle under the turn row and resources, and utility items on the right. The three sections are views of one hand: a hand index always means the place in the whole hand. Real time's keys go by section and place instead (`game/realtimeInput/realtimeKeymap.ts`); the bar and the input controller both split the hand with `handBySection`, so a badge always names the key that works.

| File | Owns |
|------|------|
| `DockShell.tsx` | The panel itself: placement and scaling over the foot of its parent, the frame, the dividers |
| `BattleDock.tsx` | What the battle puts in it: the sections, the reaction banner and the touch description |
| `GearGrid.tsx` | A section of round slots, shrunk and arranged to fit |
| `useAbilityHand.tsx` | Everything about the hand except where its cards go: which cards, why each is disabled, swaps, modes, hover, flight targets, anchors, recovery particles. `BattleDock` asks it to draw a card at a size |
| `dockSections.ts` | Which section each card goes to, the art and name of a weapon or item, and how round slots shrink to fit |
| `battleDockLayout.ts` | Sizes, and the width and scale of the panel. The camera's clear area comes from here too |
| `LanternPanel.tsx`, `coreFrame.ts` | The frame, and its colours for the hero's core |
| `HeroRing.tsx`, `heroTileGeometry.ts` | The hero's portrait in a ring whose lower half is a bar |
| `HeroTile.tsx` | That ring in battle: health, buffs, movement points |
| `ResourceRow.tsx`, `resourceRowLayout.ts` | The resource cells over the powers |

How one ability is drawn (rune, gear slot, large card) is `../abilitySlot/`. Which item gave an ability is `abilities/abilitySources.ts`. The turn row is passed in: the strip variant of `../TurnIndicator.tsx` or of `RealtimeStatusBar`; notices float up from it, over the middle section, so nothing here may clip or cover that column.

The Prepare screen's bar (`ui/pages/characterSelect/prep/PrepDock.tsx`) is built from the same `DockShell`, `GearGrid`, `HeroRing`, `dockSections` and sizes, so what a player prepares is already where it will be in battle. Change a size or a section here and check both: the Storybook entries `battle-dock` and `prep-abilities`.
