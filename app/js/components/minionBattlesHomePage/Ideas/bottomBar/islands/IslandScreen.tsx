/** An island layout on the battle screen, live: click the ground for Terrain, use something and the log answers. */
import React, { useEffect, useRef, useState } from 'react';
import { Battlefield, LOG_START_COUNT, SideTabs, TILE_PX, TimelineSketch, type SideTab } from '../bottomBarFrame';
import { SIDE_W } from '../bottomBarModel';
import type { CardStyleDef } from './abilityCardStyles';
import type { IslandChromeDef } from './islandChrome';
import type { HeroPlace, IslandLayoutDef } from './islandLayouts';
import type { ResourceSpot } from './ResourceStrip';
import { EDGE_PX, ISLAND_GAP, mapWidthFor, type HeroState, type Loadout, type TurnTone } from './islandModel';

/** Which parts of the screen are drawn. The battlefield keeps the width it has with both columns open. */
export type ScreenParts = 'map' | 'right' | 'all';

/** Terrain and the log share the right column. Clicking a tile opens Terrain; the log's tab counts what it missed. */
function useSidePanel() {
    const [tab, setTab] = useState<SideTab>('log');
    const [tile, setTile] = useState<{ col: number; row: number } | null>(null);
    const [added, setAdded] = useState(0);
    const [unread, setUnread] = useState(0);
    return {
        tab,
        tile,
        unread,
        logCount: LOG_START_COUNT + added,
        showTab: (next: SideTab) => {
            setTab(next);
            if (next === 'log') setUnread(0);
        },
        pickTile: (col: number, row: number) => {
            setTile({ col, row });
            setTab('terrain');
        },
        addLogLine: () => {
            setAdded((n) => n + 1);
            if (tab !== 'log') setUnread((n) => n + 1);
        },
    };
}

export interface IslandScreenProps {
    layout: IslandLayoutDef;
    chrome: IslandChromeDef;
    card: CardStyleDef;
    loadout: Loadout;
    hero: HeroState;
    resourceSpot?: ResourceSpot;
    heroPlace?: HeroPlace;
    tone?: TurnTone;
    windowPx?: number;
    parts?: ScreenParts;
    height: number;
    /** Reports the narrowest window the islands fit in, measured from what is drawn. */
    onMinWindow?: (px: number) => void;
}

export function IslandScreen({ layout, chrome, card, loadout, hero, resourceSpot, heroPlace, tone = 'yours', windowPx = 1536, parts = 'map', height, onMinWindow }: IslandScreenProps) {
    const panel = useSidePanel();
    const barRef = useRef<HTMLDivElement | null>(null);
    const mapW = mapWidthFor(windowPx);

    // After every draw: hover and tooltips never change a width, and the callback only stores a number.
    useEffect(() => {
        if (!onMinWindow || !barRef.current) return;
        const islands = [...barRef.current.querySelectorAll<HTMLElement>('[data-island]')];
        const content = islands.reduce((sum, el) => sum + el.offsetWidth, 0) + ISLAND_GAP * (islands.length - 1);
        onMinWindow(Math.ceil(content + 2 * EDGE_PX + 2 * SIDE_W));
    });

    const pick = (e: React.MouseEvent<HTMLDivElement>) => {
        const box = e.currentTarget.getBoundingClientRect();
        // The plan draws this scaled, so go through the box's size on screen.
        const scale = box.width / mapW;
        panel.pickTile(Math.floor((e.clientX - box.left) / scale / TILE_PX), Math.floor((e.clientY - box.top) / scale / TILE_PX));
    };

    return (
        <div className="flex select-none overflow-hidden bg-[#16213e] text-left font-sans text-base text-gray-200" style={{ width: mapW + (parts === 'map' ? 0 : parts === 'right' ? SIDE_W : 2 * SIDE_W), height }}>
            {parts === 'all' && <div className="shrink-0 border-r border-border-custom" style={{ width: SIDE_W }}><TimelineSketch /></div>}
            <div className="relative shrink-0 overflow-hidden" style={{ width: mapW }}>
                <div className="absolute inset-0 cursor-pointer" onClick={pick}>
                    <Battlefield width={mapW} height={height} />
                    {panel.tile && (
                        <span className="absolute border-2 border-yellow-300" style={{ left: panel.tile.col * TILE_PX, top: panel.tile.row * TILE_PX, width: TILE_PX, height: TILE_PX }} />
                    )}
                </div>
                {/* Only the islands take clicks: the ground between them still does. */}
                <div ref={barRef} className="pointer-events-none absolute inset-x-0 bottom-0">
                    <layout.Render loadout={loadout} hero={hero} tone={tone} chrome={chrome} card={card} resourceSpot={resourceSpot} heroPlace={heroPlace} onUse={panel.addLogLine} />
                </div>
            </div>
            {parts !== 'map' && (
                <div className="min-w-0 shrink-0 overflow-hidden border-l border-border-custom" style={{ width: SIDE_W }}>
                    <SideTabs tab={panel.tab} onTab={panel.showTab} unread={panel.unread} logCount={panel.logCount} terrainCase={panel.tile ? panel.tile.col + panel.tile.row * 3 : 0} />
                </div>
            )}
        </div>
    );
}
