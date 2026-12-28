/** Close-ups for the island half of plan 0019, at real size in the plan column: the hero tile, ability cards and frames. */
import React from 'react';
import { CompactCard } from '../bottomBarCards';
import { CLOSEUP_W, Labelled, Sheet } from '../bottomBarCloseups';
import { Battlefield } from '../bottomBarFrame';
import { GearSlot } from '../bottomBarGear';
import { HAND, MACE } from '../bottomBarModel';
import { CARD_STYLES, getCardStyle, StyledCard } from './abilityCardStyles';
import { Hand, handBox } from './islandParts';
import { CORE_SKINS, CoreContext, LIGHT_CORE, type CoreSkin } from './coreSkins';
import { IslandScreen } from './IslandScreen';
import { getIslandLayout, HERO_PLACES, PICKED_HERO_PLACE, type HeroPlace } from './islandLayouts';
import { HeroTile, ResourceCounts, ResourcePips } from './HeroTile';
import { getIslandChrome, IslandPanel, ISLAND_CHROMES } from './islandChrome';
import { DEFAULT_HERO, FULL_COUNTS, heroOf, loadoutOf, mapWidthFor, TODAY_COUNTS, type HeroOptions, type LoadoutCounts } from './islandModel';

export const HERO_TILES_H = 196;
const TILE_PX = 106;

const TILE_STATES: readonly { label: string; detail: string; options: Partial<HeroOptions> }[] = [
    { label: 'Full health', detail: 'no buffs, both moves left', options: { buffCount: 0, moves: 2 } },
    { label: 'Hurt', detail: 'same colours as the bar today', options: { hpPercent: 45, buffCount: 2 } },
    { label: 'Shield and injury', detail: 'blue line, black end', options: { hpPercent: 70, shield: 12, injury: 14, buffCount: 3 } },
    { label: 'Many buffs', detail: 'the last seat counts the rest', options: { buffCount: 7, moves: 0 } },
];

/** The hero tile in four states, then the two short ways to show resources. */
export function HeroTileStates() {
    const two = heroOf({ ...DEFAULT_HERO, resourceCount: 2 }).resources;
    return (
        <Sheet className="flex items-end justify-around px-3 pb-4">
            {TILE_STATES.map((s) => (
                <Labelled key={s.label} label={s.label} detail={s.detail}>
                    <HeroTile hero={heroOf({ ...DEFAULT_HERO, ...s.options })} size={TILE_PX} />
                </Labelled>
            ))}
            <Labelled label="Resources" detail="as pips, or as counts">
                <div className="flex flex-col items-center gap-4"><ResourcePips resources={two} /><ResourceCounts resources={two} /></div>
            </Labelled>
        </Sheet>
    );
}

const TODAY_CARD_AREA = 108 * 150;
const CARD_ROW_PAD = 30;
const cardRowH = (style: (typeof CARD_STYLES)[number]) => handBox(style).h + CARD_ROW_PAD;
export const CARD_STYLES_H = CARD_STYLES.reduce((sum, c) => sum + cardRowH(c), 0);

/** The same hand in every card style, then one card as real time would show it: a key and a Combo badge. */
export function CardStyleSheet() {
    return (
        <Sheet>
            {CARD_STYLES.map((c, i) => (
                <div key={c.id} className={`flex items-center px-4 ${i > 0 ? 'border-t border-border-custom' : ''}`} style={{ height: cardRowH(c) }}>
                    <div className="w-[190px] shrink-0 text-[11px] leading-[15px] text-gray-400">
                        <div className="text-[13px] font-semibold leading-[18px] text-gray-100">{i + 1}. {c.name}</div>
                        {c.w} x {c.h}, {Math.round((100 * c.w * c.h) / TODAY_CARD_AREA)}% of today&apos;s card
                    </div>
                    <div className="w-[440px] shrink-0"><Hand card={c} /></div>
                    <div className="flex flex-1 justify-center"><StyledCard style={c} sample={HAND[2]!} hotkey="3" badge="COMBO 1/2" /></div>
                </div>
            ))}
        </Sheet>
    );
}

const FRAME_COLS = 2;
const FRAME_CELL_H = 176;
export const FRAME_SHEET_H = Math.ceil(ISLAND_CHROMES.length / FRAME_COLS) * FRAME_CELL_H;

/** Every frame on the same small panel: the hero, a weapon, a selected card and one you cannot afford. */
export function FrameSheet() {
    const cellW = CLOSEUP_W / FRAME_COLS;
    const hero = heroOf(DEFAULT_HERO);
    return (
        <Sheet className="grid grid-cols-2">
            {ISLAND_CHROMES.map((c, i) => (
                <div key={c.id} className="relative overflow-hidden" style={{ height: FRAME_CELL_H }}>
                    <div className="absolute inset-0"><Battlefield width={cellW} height={FRAME_CELL_H} /></div>
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2">
                        <IslandPanel chrome={c} tone="yours">
                            <div className="flex items-center gap-2.5">
                                <HeroTile hero={hero} size={84} />
                                <GearSlot gear={MACE} size={56} />
                                {[HAND[1]!, HAND[4]!].map((s) => <CompactCard key={s.abilityId} sample={s} />)}
                            </div>
                        </IslandPanel>
                        <span className="rounded bg-black/75 px-2 py-0.5 text-xs font-semibold text-white">{i + 1}. {c.name}</span>
                    </div>
                </div>
            ))}
        </Sheet>
    );
}

// ---- The picked bar: One Dock in Lantern Light, with Hex Runes ----

const DOCK_WINDOW_PX = 1536;
const DOCK_ROW_H = 196;
export const DOCK_W = mapWidthFor(DOCK_WINDOW_PX);
export const DOCK_CORES_H = CORE_SKINS.length * DOCK_ROW_H;
const RESOURCE_LABELS = ['One resource', 'Two resources', 'Three resources'];
export const DOCK_BARS_H = RESOURCE_LABELS.length * DOCK_ROW_H;
export const DOCK_HERO_H = 2 * HERO_PLACES.length * DOCK_ROW_H;

function DockRow({ label, core = LIGHT_CORE, resourceCount = 1, heroPlace = PICKED_HERO_PLACE, counts = TODAY_COUNTS }: {
    label: string;
    core?: CoreSkin;
    resourceCount?: number;
    heroPlace?: HeroPlace;
    counts?: LoadoutCounts;
}) {
    return (
        <CoreContext.Provider value={core}>
            <div className="relative" style={{ height: DOCK_ROW_H }}>
                <IslandScreen
                    layout={getIslandLayout('dock')}
                    chrome={getIslandChrome('lantern')}
                    card={getCardStyle('hex')}
                    loadout={loadoutOf(counts)}
                    hero={heroOf({ ...DEFAULT_HERO, core, resourceCount })}
                    resourceSpot="runes"
                    heroPlace={heroPlace}
                    windowPx={DOCK_WINDOW_PX}
                    height={DOCK_ROW_H - 4}
                />
                <span className="absolute left-2 top-2 rounded bg-black/75 px-2 py-0.5 text-sm font-semibold text-white">{label}</span>
            </div>
        </CoreContext.Provider>
    );
}

/** The picked bar for every core. */
export function DockCores() {
    return <>{CORE_SKINS.map((c) => <DockRow key={c.id} core={c} label={c.name} />)}</>;
}

/** How resources share their row. */
export function DockBars() {
    return <>{RESOURCE_LABELS.map((label, i) => <DockRow key={label} resourceCount={i + 1} label={label} />)}</>;
}

/** The hero beside the panel and inside it, with today's items and with every slot. */
export function DockHeroPlaces() {
    return (
        <>
            {HERO_PLACES.flatMap((p) => [
                <DockRow key={p.id} heroPlace={p.id} label={p.name} />,
                <DockRow key={`${p.id}-all`} heroPlace={p.id} counts={FULL_COUNTS} label={`${p.name}, every slot`} />,
            ])}
        </>
    );
}
