/**
 * Diagrams for plan 0019 (the battle's bottom bar): the six island layouts over the battlefield, the hero tile and the
 * frames, then the first round's proposals as whole battle screens, each with today's slots and with every slot
 * revealed. They are HTML mock-ups (`../bottomBar/`) in a `foreignObject`, so they hover and click like the real thing.
 */
import React from 'react';
import type { PlanDiagramDef } from './types';
import { BOTTOM_BAR_LAYOUTS } from '../bottomBar/bottomBarLayouts';
import { FRAME_H, FRAME_W } from '../bottomBar/bottomBarModel';
import {
    CARD_SIZES_H,
    CardSizes,
    CLOSEUP_W,
    COMPACT_STATES_H,
    CompactStates,
    COMPARE_H,
    CompareTable,
    GEAR_STATES_H,
    GearStates,
} from '../bottomBar/bottomBarCloseups';
import {
    CARD_STYLES_H,
    CardStyleSheet,
    DOCK_BARS_H,
    DOCK_CORES_H,
    DOCK_HERO_H,
    DOCK_W,
    DockBars,
    DockCores,
    DockHeroPlaces,
    FRAME_SHEET_H,
    FrameSheet,
    HERO_TILES_H,
    HeroTileStates,
} from '../bottomBar/islands/islandCloseups';
import { getCardStyle } from '../bottomBar/islands/abilityCardStyles';
import { getIslandChrome } from '../bottomBar/islands/islandChrome';
import { ISLAND_LAYOUTS } from '../bottomBar/islands/islandLayouts';
import { DEFAULT_HERO, FULL_COUNTS, heroOf, loadoutOf, mapWidthFor, TODAY_COUNTS } from '../bottomBar/islands/islandModel';
import { IslandScreen } from '../bottomBar/islands/IslandScreen';

function htmlDiagram(id: string, title: string, size: [number, number], body: () => React.ReactNode): PlanDiagramDef {
    return {
        id,
        title,
        size,
        Render: () => (
            <foreignObject x={0} y={0} width={size[0]} height={size[1]}>
                {body()}
            </foreignObject>
        ),
    };
}

/** The "every slot" pictures are cropped shorter: only the bar changes. */
const ALL_SLOTS_H = 330;

/** The island layouts show the battlefield only, in a window wide enough for every slot of every layout. */
const ISLAND_WINDOW_PX = 1600;
const ISLAND_H = 230;

const ISLAND_DIAGRAMS: PlanDiagramDef[] = ISLAND_LAYOUTS.flatMap((layout) => {
    const draw = (id: string, title: string, counts: typeof TODAY_COUNTS, resourceCount: number) =>
        htmlDiagram(id, title, [mapWidthFor(ISLAND_WINDOW_PX), ISLAND_H], () => (
            <IslandScreen
                layout={layout}
                chrome={getIslandChrome('plain')}
                card={getCardStyle('named')}
                loadout={loadoutOf(counts)}
                hero={heroOf({ ...DEFAULT_HERO, resourceCount })}
                windowPx={ISLAND_WINDOW_PX}
                height={ISLAND_H}
            />
        ));
    return [
        draw(`bb-island-${layout.id}`, `${layout.code}. ${layout.name}, with today's weapon and torch`, TODAY_COUNTS, 1),
        draw(`bb-island-${layout.id}-all`, `${layout.code}. ${layout.name}, with three weapons, two utility items, four consumables and two resources`, FULL_COUNTS, 2),
    ];
});

export const BOTTOM_BAR_DIAGRAMS: PlanDiagramDef[] = [
    htmlDiagram('bb-dock-cores', 'The picked bar for every core', [DOCK_W, DOCK_CORES_H], () => <DockCores />),
    htmlDiagram('bb-dock-bars', 'How resources share the row over the runes', [DOCK_W, DOCK_BARS_H], () => <DockBars />),
    htmlDiagram('bb-dock-hero', 'The hero beside the panel, and inside it', [DOCK_W, DOCK_HERO_H], () => <DockHeroPlaces />),
    ...ISLAND_DIAGRAMS,
    htmlDiagram('bb-hero-tile', 'The hero tile, at real size', [CLOSEUP_W, HERO_TILES_H], () => <HeroTileStates />),
    htmlDiagram('bb-ability-cards', 'Eight ability cards, at real size', [CLOSEUP_W, CARD_STYLES_H], () => <CardStyleSheet />),
    htmlDiagram('bb-frames', 'The eight frames around the same panel', [CLOSEUP_W, FRAME_SHEET_H], () => <FrameSheet />),
    ...BOTTOM_BAR_LAYOUTS.flatMap(({ id, number, name, Render }) => {
        const label = number === 0 ? name : `${number}. ${name}`;
        const now = htmlDiagram(`bb-${id}`, `${label}, with the slots you have today`, [FRAME_W, FRAME_H], () => <Render reveal="now" />);
        if (number === 0) return [now];
        return [
            now,
            htmlDiagram(`bb-${id}-all`, `${label}, with a second utility slot and four consumables`, [FRAME_W, ALL_SLOTS_H], () => <Render reveal="all" height={ALL_SLOTS_H} />),
        ];
    }),
    htmlDiagram('bb-card-sizes', 'The same ability in each kind of card, at real size', [CLOSEUP_W, CARD_SIZES_H], () => <CardSizes />),
    htmlDiagram('bb-compact-states', 'The compact card in every state', [CLOSEUP_W, COMPACT_STATES_H], () => <CompactStates />),
    htmlDiagram('bb-gear-states', 'Item slots, drawn apart from abilities', [CLOSEUP_W, GEAR_STATES_H], () => <GearStates />),
    htmlDiagram('bb-compare', 'Bar height, and the narrowest window that shows every slot', [CLOSEUP_W, COMPARE_H], () => <CompareTable />),
];
